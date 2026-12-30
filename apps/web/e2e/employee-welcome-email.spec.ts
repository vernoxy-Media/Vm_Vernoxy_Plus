import { createServer, type Server } from 'net';
import { test, expect, type Page } from '@playwright/test';
import { SLOW, db, look, seedPeople, type People } from './fixtures/attendance';

/**
 * Start the API with SMTP_HOST=127.0.0.1 SMTP_PORT=2599 and no SMTP_USER: this test is the mail server.
 */
const MAIL_PORT = 2599;
const ts = Date.now();
let people: People;

/** Just enough SMTP to accept an email and keep what was sent */
function mailServer(): Promise<{ inbox: string[]; close: () => Promise<void> }> {
  const inbox: string[] = [];
  return new Promise((resolve, reject) => {
    const server: Server = createServer((socket) => {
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
    server.listen(MAIL_PORT, '127.0.0.1', () => resolve({ inbox, close: () => new Promise((done) => server.close(() => done())) }));
  });
}

test.describe.configure({ mode: 'serial', timeout: 90_000 * SLOW });
test.use({ actionTimeout: 15_000 * SLOW });

test.beforeAll(async () => {
  people = await seedPeople('welui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
});

async function addEmployee(page: Page, name: string, email: string) {
  await page.goto('/admin/employees/new');
  await page.locator('input[name="name"]').fill(name);
  await page.locator('select[name="gender_id"]').selectOption({ index: 1 });
  await page.getByPlaceholder('9876543210').first().fill(`9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`);
  await page.locator('input[name="personal_email"]').fill(email.replace('@', '.home@'));
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="birth_date"]').fill('1998-04-10');
  await page.getByRole('button', { name: /Next: Organization Details/ }).click();
  await page.getByText('Select Department(s)...').click();
  await page.getByText('Engineering_E2E', { exact: true }).last().click();
  await page.getByRole('heading', { name: 'Role & Placement' }).click();
  await page.getByText('Select Designation(s)...').click();
  await page.getByText(/^Staff_\d+$/).last().click();
  await page.getByRole('heading', { name: 'Role & Placement' }).click();
  await page.locator('select[name="employment_type_id"]').selectOption({ index: 1 });
  await page.locator('input[name="joining_date"]').fill('2026-12-01');
  await page.locator('form button[type="submit"], button[type="submit"]').last().click();
}

test('a new employee gets the set-password email, and the admin is told when it could not be sent', async ({ page }) => {
  await people.login(page, 'admin');
  const mail = await mailServer();
  const first = `welui_new_${ts}@vernoxy.com`;
  try {
    await addEmployee(page, 'Meera Nair', first);
    await expect(page.getByText(`Set-password email sent to ${first}`)).toBeVisible({ timeout: 30_000 });
  } finally {
    await mail.close();
  }
  const welcome = mail.inbox.find((m) => m.includes('Set Up Your Account Password'))!;
  expect(welcome).toContain(`To: ${first}`);
  expect(welcome.replace(/=\r\n/g, '').replace(/=3D/g, '=')).toContain(`/forgot-password?email=${encodeURIComponent(first)}`);

  // The mail server is gone now
  const second = `welui_new2_${ts}@vernoxy.com`;
  await addEmployee(page, 'Kabir Sethi', second);
  await expect(page.getByText('The set-password email could not be sent.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`/forgot-password?email=${encodeURIComponent(second)}`)).toBeVisible();
  await look(page, 'welcome-failed');
});

test('"Resend login" gives a new temporary password that signs the employee in', async ({ page, browser, baseURL }) => {
  await people.login(page, 'admin');
  await page.goto(`/admin/employees/${people.id.emp}`);
  const mail = await mailServer();
  let password = '';
  let email = '';
  try {
    const answer = page.waitForResponse((r) => r.url().includes('/resend-login'));
    await page.getByRole('button', { name: 'Resend login' }).click();
    const res = await answer;
    expect(res.status()).toBeLessThan(300);
    ({ temporary_password: password, office_email: email } = (await res.json()) as { temporary_password: string; office_email: string });
    await expect(page.getByText('Login Credentials Resent!')).toBeVisible();
  } finally {
    await mail.close();
  }
  expect(mail.inbox.length).toBeGreaterThan(0);

  const ctx = await browser.newContext({ baseURL });
  const signIn = await ctx.request.post(`${process.env.PW_API_URL ?? 'http://127.0.0.1:3190'}/api/v1/auth/login`, { data: { email, password } });
  expect(signIn.status()).toBe(200);
  await ctx.close();
});

test('after the office email changes, the code comes to the new address and sets the password', async ({ page, browser, baseURL }) => {
  const api = process.env.PW_API_URL ?? 'http://127.0.0.1:3190';
  const code = async (to: string) => {
    const mail = await mailServer();
    try {
      const ctx = await browser.newContext({ baseURL });
      const visitor = await ctx.newPage();
      await visitor.goto(`/forgot-password?email=${encodeURIComponent(to)}`);
      await visitor.getByRole('button', { name: 'Send Reset Code' }).click();
      await expect(visitor.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
      await ctx.close();
    } finally {
      await mail.close();
    }
    const sent = mail.inbox.find((m) => m.includes('Password Reset Code'));
    expect(sent, `a code was mailed to ${to}`).toContain(`To: ${to}`);
    return sent!.replace(/=\r\n/g, '').match(/is: (\d{6})/)![1]!;
  };
  await people.login(page, 'admin');

  // Changed in the edit window
  await page.goto(`/admin/employees/${people.id.emp2}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const edited = `welui_edited_${ts}@vernoxy.com`;
  await page.locator('input[name="office_email"]').fill(edited);
  await page.getByRole('button', { name: 'Next: Organization Details' }).click();
  const saved = page.waitForResponse((r) => ['PATCH', 'PUT'].includes(r.request().method()) && r.url().includes(`/employees/${people.id.emp2}`));
  await page.getByRole('button', { name: /Save/ }).last().click();
  expect((await saved).status()).toBe(200);
  const first = await code(edited);
  const reset = await page.request.post(`${api}/api/v1/auth/password/reset`, { data: { email: edited, code: first, new_password: 'Fresh-Start-2027!' } });
  expect(reset.status()).toBe(204);
  expect((await page.request.post(`${api}/api/v1/auth/login`, { data: { email: edited, password: 'Fresh-Start-2027!' } })).status()).toBe(200);

  // Left behind by an older version: Resend login brings the login email in line
  const older = `welui_older_${ts}@vernoxy.com`;
  await db((c) => c.query(`UPDATE employees SET office_email = $2 WHERE emp_id = $1`, [people.id.emp, older]));
  await people.login(page, 'admin');
  await page.goto(`/admin/employees/${people.id.emp}`);
  await page.getByRole('button', { name: 'Resend login' }).click();
  await expect(page.getByText('Login Credentials Resent!')).toBeVisible({ timeout: 30_000 });
  await code(older);
});
