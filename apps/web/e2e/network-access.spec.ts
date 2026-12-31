import { createServer, type Server } from 'net';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { SLOW, db, seedPeople, type People } from './fixtures/attendance';
import { caption } from './fixtures/caption';

/**
 * Start the API with WEB_PROXY_SECRET set to PROXY_SECRET below, SMTP_HOST=127.0.0.1, SMTP_PORT=2599 and no SMTP_USER
 * (scripts/test-network-access.ps1 does all of it). The headers below play the part of the web app's host.
 */
const PROXY_SECRET = 'browser-test-proxy-secret-0123456789-abcdef';
const OFFICE = '203.0.113.7';
const HOME = '198.51.100.20';
const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../logs/network-access-shots');
const SCREENS = [
  { name: 'small-phone', width: 320, height: 640 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'tablet-wide', width: 1024, height: 768 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
];
let people: People;

const at = (page: Page, ip: string) => page.context().setExtraHTTPHeaders({ 'x-pulse-proxy-secret': PROXY_SECRET, 'x-forwarded-for': ip });
const reset = () =>
  db((c) => c.query(`UPDATE network_access_settings SET mode='off', allowed_networks='[]'::jsonb, admin_otp_outside=false, updated_at=clock_timestamp(), updated_by=NULL`));
const enforce = () =>
  db((c) => c.query(`UPDATE network_access_settings SET mode='enforce', allowed_networks=$1::jsonb, updated_at=clock_timestamp()`, [JSON.stringify([{ network: OFFICE, label: 'Office' }])]));

/** On every screen size: no sideways scrolling, nothing cut off or overlapping the edge, and buttons big enough to tap. */
async function onEveryScreen(page: Page, area: Locator, name: string) {
  for (const screen of SCREENS) {
    await page.setViewportSize(screen);
    await page.waitForTimeout(300 * SLOW);
    await expect(area).toBeVisible();
    const problems = await area.evaluate((root) => {
      const width = document.documentElement.clientWidth;
      const found: string[] = [];
      if (document.documentElement.scrollWidth > width + 1) found.push(`page is ${document.documentElement.scrollWidth}px wide on ${width}px`);
      for (const el of root.querySelectorAll<HTMLElement>('button, a, input, h1, h2, h3, p, label, li, dt, dd')) {
        const r = el.getBoundingClientRect();
        if (r.width < 1) continue;
        const what = el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40) || el.tagName;
        if (r.right > width + 1 || r.left < -1) found.push(`off the screen: ${what}`);
        if (el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'INPUT' && getComputedStyle(el).display !== 'inline') found.push(`text cut off: ${what}`);
        if (el.tagName === 'BUTTON' && width < 768 && r.height < 40) found.push(`too small to tap: ${what}`);
      }
      return found;
    });
    expect(problems, `${name} on ${screen.name}`).toEqual([]);
    await area.screenshot({ path: path.join(SHOTS, `${name}-${screen.name}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** Just enough SMTP to accept an email and keep what was sent */
function mailServer(): Promise<{ inbox: string[]; server: Server }> {
  const inbox: string[] = [];
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      let data = '';
      let inBody = false;
      socket.on('error', () => undefined);
      socket.write('220 test\r\n');
      socket.on('data', (chunk) => {
        data += chunk.toString();
        for (;;) {
          const end = data.indexOf(inBody ? '\r\n.\r\n' : '\r\n');
          if (end < 0) return;
          const part = data.slice(0, end);
          data = data.slice(end + (inBody ? 5 : 2));
          if (inBody) { inbox.push(part); inBody = false; socket.write('250 ok\r\n'); }
          else if (/^DATA/i.test(part)) { inBody = true; socket.write('354 go\r\n'); }
          else if (/^QUIT/i.test(part)) socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    server.once('error', reject);
    server.listen(2599, '127.0.0.1', () => resolve({ inbox, server }));
  });
}

test.describe.configure({ timeout: 90_000 * SLOW });
test.use({ actionTimeout: 15_000 * SLOW });
test.beforeAll(async () => {
  await reset();
  people = await seedPeople('netui', { admin: 'Meera Nair', manager: 'Sanjay Patel', emp: 'Rahul Verma', emp2: 'Pooja Desai' });
});
test.afterAll(reset);

const openSettings = async (page: Page) => {
  await page.goto('/admin/settings/network-access');
  await expect(page.getByRole('heading', { name: 'Network access', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Office IP addresses' })).toBeVisible();
};

test('an Admin adds the office IP address and turns on blocking', async ({ page }) => {
  await at(page, OFFICE);
  await people.login(page, 'admin');
  await openSettings(page);
  const section = page.getByRole('region', { name: 'Network access' });

  await caption(page, 'Wrong and private addresses are refused');
  await page.getByLabel('IP address', { exact: true }).fill('192.168.1.18');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alert')).toContainText('private address');
  await page.getByRole('button', { name: 'Remove 192.168.1.18' }).click();

  await caption(page, 'Blocking needs at least one office address');
  await page.getByRole('radio', { name: /Block outside the office/ }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Yes, block access' }).click();
  await expect(page.getByRole('alert')).toContainText('at least one office IP address');

  await caption(page, 'Add the current address and turn on blocking');
  await page.getByRole('button', { name: 'Add my IP address' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await onEveryScreen(page, section, 'settings-confirm');
  await page.getByRole('button', { name: 'Yes, block access' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Network access activity' })).toContainText('Meera Nair changed the settings');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Block outside the office/ })).toBeChecked();
  await expect(page.getByText('In the list')).toBeVisible();
});

test('an employee at home cannot sign in, and is stopped after leaving the office', async ({ page }) => {
  await enforce();
  await at(page, HOME);
  await page.goto('/login');
  await page.fill('#email', people.email('emp'));
  await page.fill('#password', people.password);
  await page.click('#login-submit-button');
  await expect(page.locator('#login-error-alert')).toContainText('Access is limited to the office network');
  await expect(page).toHaveURL(/\/login$/);
  await onEveryScreen(page, page.locator('main'), 'login-blocked');

  await caption(page, 'In the office the same person signs in');
  await at(page, OFFICE);
  await people.login(page, 'emp');
  await page.goto('/my-tasks');
  await expect(page.locator('main')).toBeVisible();

  await caption(page, 'They go home: the next page is blocked');
  await at(page, HOME);
  await page.reload();
  const screen = page.getByRole('alertdialog', { name: 'You are outside the office network' });
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('button', { name: 'Try again' })).toBeFocused();
  await onEveryScreen(page, screen, 'blocked');
  await screen.getByRole('button', { name: 'Try again' }).click();
  await expect(screen.getByText('Still not on the office network.')).toBeVisible();

  await caption(page, 'Back in the office: no new sign-in needed');
  await at(page, OFFICE);
  await screen.getByRole('button', { name: 'Try again' }).click();
  await expect(screen).toBeHidden();
  await expect(page).toHaveURL(/\/my-tasks/);
  await expect(page.locator('main')).toBeVisible();

  await at(page, HOME);
  await page.reload();
  await screen.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(screen).toBeHidden();
});

test('an Admin at home gives work from home access and ends it while the employee is working', async ({ page, browser }) => {
  await enforce();
  await at(page, HOME);
  await people.login(page, 'admin');
  await page.goto(`/admin/employees/${people.id.emp}`);
  const card = page.getByRole('region', { name: 'Work from home access' });
  await expect(card).toContainText('office network only');
  await card.getByRole('button', { name: 'Give access' }).click();
  await card.getByRole('button', { name: '7 days' }).click();
  await card.getByLabel('Reason (optional)').fill('Family function');
  await onEveryScreen(page, card, 'employee-access-form');
  await card.getByRole('button', { name: 'Save access' }).click();
  await expect(card).toContainText('Can use the app from anywhere until');
  await onEveryScreen(page, card, 'employee-access-active');

  const context = await browser.newContext();
  const staff = await context.newPage();
  await at(staff, HOME);
  await people.login(staff, 'emp');
  await expect(staff.getByRole('alertdialog')).toHaveCount(0);
  // The Admin's tools are not on an employee's screen
  await staff.goto('/admin/settings/network-access');
  await expect(staff.getByRole('heading', { name: 'Office IP addresses' })).toHaveCount(0);

  await openSettings(page);
  await expect(page.getByRole('link', { name: 'Rahul Verma' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Network access activity' })).toContainText('Family function');
  await onEveryScreen(page, page.getByRole('region', { name: 'Network access' }), 'settings-full');
  await page.getByRole('button', { name: 'End access for Rahul Verma' }).click();
  await expect(page.getByText('Nobody has work from home access now.')).toBeVisible();

  // Stopped without touching the page
  await expect(staff.getByRole('alertdialog', { name: 'You are outside the office network' })).toBeVisible({ timeout: 20_000 });
  await context.close();
});

test('a forgotten password: the reset code comes only by email, and the office rule still applies', async ({ page }) => {
  await enforce();
  await at(page, HOME);
  const { inbox, server } = await mailServer();
  const newPassword = 'Fresh-Start-2026!pulse';
  try {
    await page.goto('/forgot-password');
    await onEveryScreen(page, page.locator('main'), 'forgot-password');
    await page.route('**/auth/password/forgot', (route) => route.abort(), { times: 1 });
    await page.fill('#forgot-email', people.email('emp2'));
    await page.click('#forgot-submit-button');
    await expect(page.getByRole('alert')).toContainText('We could not send your request');

    const answer = page.waitForResponse('**/auth/password/forgot');
    await page.click('#forgot-submit-button');
    expect(Object.keys(await (await answer).json())).toEqual(['message']);
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect.poll(() => inbox.length).toBeGreaterThan(0);
    const code = /code to [^:]*: (\d{6})/.exec(inbox[inbox.length - 1]!.replace(/=\r\n/g, ''))?.[1];
    expect(code).toBeTruthy();
    await expect(page.locator('body')).not.toContainText(code!);
    await expect(page.getByText("Didn't get the email? Ask your Admin to reset your password.")).toBeVisible();
    await onEveryScreen(page, page.locator('main'), 'forgot-password-sent');

    await page.click('#proceed-to-reset-button');
    await expect(page.locator('#reset-email')).toHaveValue(people.email('emp2'));
    await expect(page.locator('#reset-code')).toHaveValue('');
    await onEveryScreen(page, page.locator('main'), 'reset-password');
    await page.fill('#new-password', newPassword);
    await page.fill('#confirm-password', newPassword);
    await page.fill('#reset-code', code === '000000' ? '111111' : '000000');
    await page.click('#reset-submit-button');
    await expect(page.locator('#reset-error-alert')).toContainText('Invalid email or reset code');
    await page.fill('#reset-code', code!);
    await page.click('#reset-submit-button');
    await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();

    await page.click('#back-to-login-after-reset-button');
    await page.fill('#email', people.email('emp2'));
    await page.fill('#password', newPassword);
    await page.click('#login-submit-button');
    await expect(page.getByRole('alert')).toContainText('Access is limited to the office network');
    await at(page, OFFICE);
    await page.click('#login-submit-button');
    await expect(page).not.toHaveURL(/\/login/);
  } finally {
    server.close();
  }
});

test('without email, an Admin resets an employee password on the screen', async ({ page, browser }) => {
  await enforce();
  await at(page, OFFICE);
  await people.login(page, 'admin');
  await page.goto(`/admin/employees/${people.id.manager}`);
  await page.getByRole('button', { name: 'Reset password' }).click();
  const ask = page.getByRole('dialog', { name: 'Reset this password?' });
  await onEveryScreen(page, ask, 'admin-reset-confirm');
  await ask.getByRole('button', { name: 'Reset password' }).click();
  const issued = page.getByRole('dialog', { name: 'Give these details to Sanjay Patel' });
  await expect(issued).toContainText(people.email('manager'));
  await onEveryScreen(page, issued, 'admin-reset-issued');
  const temporary = (await issued.locator('dd').nth(1).textContent())!.trim();
  expect(temporary.length).toBeGreaterThanOrEqual(12);
  await issued.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(temporary)).toHaveCount(0);

  const context = await browser.newContext();
  const staff = await context.newPage();
  await at(staff, OFFICE);
  const signIn = async (password: string) => {
    await staff.goto('/login');
    await staff.fill('#email', people.email('manager'));
    await staff.fill('#password', password);
    await staff.click('#login-submit-button');
  };
  await signIn(people.password);
  await expect(staff.locator('#login-error-alert')).toBeVisible();

  await caption(staff, 'The temporary password only opens the page to choose a new one');
  await signIn(temporary);
  await expect(staff.getByRole('heading', { name: 'Password Update Required' })).toBeVisible();
  const chosen = 'My-Own-Choice-2026!pulse';
  await staff.fill('#current-password', temporary);
  await staff.fill('#change-new-password', chosen);
  await staff.fill('#change-confirm-password', chosen);
  await staff.click('#change-password-submit-button');
  await expect(staff.getByRole('heading', { name: 'Password Update Required' })).toBeHidden();
  await expect(staff).not.toHaveURL(/\/login|password/);

  // An employee has no such button, and the server refuses them too
  await staff.goto(`/admin/employees/${people.id.emp}`);
  await expect(staff.locator('main')).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Reset password' })).toHaveCount(0);
  const api = process.env.VITE_API_URL ?? 'http://127.0.0.1:3120';
  const session = await context.request.post(`${api}/api/v1/auth/login`, { data: { email: people.email('manager'), password: chosen } });
  expect(session.status()).toBe(200);
  const refused = await context.request.post(`${api}/api/v1/admin/employee-logins/${people.id.emp}/reset-password`, {
    headers: { Authorization: `Bearer ${(await session.json()).access_token}` },
  });
  expect(refused.status()).toBe(403);
  await context.close();
});

test('an Admin at home needs the code from the email when that is on', async ({ page }) => {
  await enforce();
  const { inbox, server } = await mailServer();
  try {
    await at(page, OFFICE);
    await people.login(page, 'admin');
    await openSettings(page);
    await page.getByRole('checkbox', { name: /Ask Admins for an email code/ }).check();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();

    await page.context().clearCookies();
    await at(page, HOME);
    await page.goto('/login');
    await page.fill('#email', people.email('admin'));
    await page.fill('#password', people.password);
    await page.click('#login-submit-button');
    await expect(page).toHaveURL(/\/login\/verify$/);
    await expect(page.getByText(people.email('admin'))).toHaveCount(0);
    await onEveryScreen(page, page.locator('main'), 'admin-code');
    await expect.poll(() => inbox.length).toBeGreaterThan(0);
    const code = /code to [^:]*: (\d{6})/.exec(inbox[inbox.length - 1]!.replace(/=\r\n/g, ''))?.[1];
    expect(code).toBeTruthy();
    await page.fill('#otp-code-input', code!);
    await page.click('#verify-submit-button');
    await expect(page).not.toHaveURL(/\/login/);
  } finally {
    server.close();
  }
});
