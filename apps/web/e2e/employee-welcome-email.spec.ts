import { createServer, type Server } from 'net';
import { test, expect, type Page } from '@playwright/test';
import { SLOW, look, seedPeople, type People } from './fixtures/attendance';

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
