import { test, expect, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';
import { caption, WATCHING } from './fixtures/caption';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.resolve(ROOT_DIR, '.env.test'), override: true });

const TEST_PASSWORD = 'PlaywrightMsg1!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/messenger-quick-task-shots');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

function dbUrl(): string {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  if (!new URL(url).pathname.replace(/^\//, '').endsWith('_test')) {
    throw new Error('Refusing to seed a non-test DB');
  }
  return url;
}

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function loginViaUi(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/login');
  const loginRes = page.waitForResponse((r) => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.fill('#email', email);
  await page.fill('#password', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  expect((await loginRes).status()).toBe(200);
  await expect(page).toHaveURL(/\/(dashboard)?$/);
}

interface Seed {
  devEmail: string;
  devId: number;
  pmEmail: string;
  pmId: number;
  pmName: string;
  projectKey: string;
  projectName: string;
}

async function seed(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return db(async (c) => {
    const one = async (sql: string, args: unknown[]) => Object.values((await c.query(sql, args)).rows[0])[0] as number;
    await c.query('BEGIN');
    try {
      const dep = await one('INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id', [`MQT_${ts}`]);
      const role = await one('INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id', [`MQT_Staff_${ts}`, dep]);
      const emp = async (name: string, email: string) => {
        const id = await one(
          `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
           VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
          [name, email, `+9194${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
        );
        await c.query('INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)', [id, hash]);
        return id;
      };
      const pmName = 'Asha Patel';
      const pmEmail = `mqt_pm_${ts}@vernoxy.com`;
      const devEmail = `mqt_dev_${ts}@vernoxy.com`;
      const pmId = await emp(pmName, pmEmail);
      const devId = await emp('Ravi Shah', devEmail);
      const projectKey = `MQ${String(ts).slice(-5)}`;
      const projectName = `Website ${ts}`;
      const projectId = await one(
        `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
         VALUES ($1, $2, $3, 'client', 'Web', 'in_progress', '2026-11-01', '2027-06-30', $4, $4) RETURNING project_id`,
        [`PRJ-MQ-${String(ts).slice(-6)}`, projectName, projectKey, pmId],
      );
      await c.query('INSERT INTO project_members (project_id, employee_id, created_by) VALUES ($1, $2, $2), ($1, $3, $2)', [projectId, pmId, devId]);
      await c.query('COMMIT');
      return { devEmail, devId, pmEmail, pmId, pmName, projectKey, projectName };
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}

test('Messenger: long text, any file, download and readable address', async ({ page }) => {
  test.setTimeout(WATCHING ? 600_000 : 150_000);
  const s = await seed();
  await page.setViewportSize({ width: 1440, height: 900 });
  const login = await page.request.post('/api/v1/auth/login', { data: { email: s.devEmail, password: TEST_PASSWORD } });
  const token = (await login.json()).access_token as string;
  const conv = await (
    await page.request.post('/api/v1/messenger/conversations/direct', { data: { peer_id: s.pmId }, headers: { Authorization: `Bearer ${token}` } })
  ).json();
  await loginViaUi(page, s.devEmail);

  // An address without the name (as in a notification) is replaced by the readable one
  await page.goto(`/messenger/${conv.public_id}`);
  await expect(page).toHaveURL(new RegExp(`/messenger/asha-patel-${conv.public_id}$`));
  await caption(page, '1. The address shows the name of the person');

  await caption(page, '2. Send a very long Hindi message');
  const box = page.getByLabel('Type a message');
  await box.fill(`लंबा संदेश ${'यह एक परीक्षण संदेश है। '.repeat(300)} END-OF-TEXT`);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Read more' })).toBeVisible();
  await expect(page.getByLabel('Sending')).toHaveCount(0, { timeout: 25_000 });
  await expect(page.getByText('Not sent')).toHaveCount(0);
  await shot(page, '01-long-text');
  await page.getByRole('button', { name: 'Read more' }).click();
  await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible();

  await caption(page, '3. Send a picture, an Excel file, an APK and a CAD drawing');
  const xlsx = Buffer.from('PK-test-sheet-bytes');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'test-avatar.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(__dirname, 'fixtures/test-avatar.png')) },
    { name: 'मासिक रिपोर्ट.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx },
    { name: 'pulse-app.apk', mimeType: '', buffer: Buffer.from('apk') },
    { name: 'site-plan.dwg', mimeType: '', buffer: Buffer.from('dwg') },
  ]);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByLabel('Sending')).toHaveCount(0, { timeout: 40_000 });
  await expect(page.getByText('Not sent')).toHaveCount(0);
  await expect(page.locator('[data-mid] img[alt="test-avatar.png"]')).toBeVisible({ timeout: 20_000 });
  await shot(page, '02-files');

  await caption(page, '4. Download the Excel file');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download मासिक रिपोर्ट.xlsx' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('मासिक रिपोर्ट.xlsx');
  expect(fs.readFileSync(await file.path())).toEqual(xlsx);

  await caption(page, '5. Links are short and easy to read');
  await box.fill('Details: https://www.example.com/projects/website/designs/home-page-version-2/final/review-notes.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const link = page.locator('[data-mid] a[href="https://www.example.com/projects/website/designs/home-page-version-2/final/review-notes"]');
  await expect(link).toBeVisible();
  expect((await link.innerText()).startsWith('example.com/')).toBe(true);
  await shot(page, '03-link');

  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, '04-mobile');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await caption(page, 'All messenger steps passed');
});

test('Quick task: link to a project, approved by the project manager', async ({ page }) => {
  test.setTimeout(WATCHING ? 600_000 : 150_000);
  const s = await seed();
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginViaUi(page, s.devEmail);
  await page.goto('/my-tasks');

  await caption(page, '1. The employee creates a quick task');
  await page.getByRole('button', { name: 'Create quick task' }).click();
  await page.getByPlaceholder('e.g. Website Update').fill('Fix the contact form');
  await expect(page.getByText('this is your own task and you close it yourself')).toBeVisible();
  await page.getByRole('button', { name: 'Create', exact: true }).last().click();
  await page.getByText('Fix the contact form').first().click();

  const panel = page.locator('[data-issue-view="true"]');
  await expect(panel).toBeVisible();
  const taskId = await db(async (c) => (await c.query('SELECT task_id FROM tasks WHERE created_by = $1', [s.devId])).rows[0].task_id as number);
  // 80 minutes of work done before the task had a project
  const login = await page.request.post('/api/v1/auth/login', { data: { email: s.devEmail, password: TEST_PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).access_token}` };
  expect((await page.request.post(`/api/v1/tasks/${taskId}/work-logs`, { headers, data: { duration_minutes: 80 } })).status()).toBe(201);
  await page.goto(`/my-tasks?task=${taskId}`);

  await caption(page, '2. Link it to a project');
  await panel.getByRole('button', { name: 'Link to project' }).click();
  await page.getByLabel('Target project').click();
  await page.getByRole('option', { name: new RegExp(s.projectName) }).click();
  await expect(page.getByText(`${s.pmName} (Project Manager) or an Admin approves this task`, { exact: false })).toBeVisible();
  await expect(page.getByText('1h 20m already logged', { exact: false })).toBeVisible();
  await caption(page, 'It says who approves, and that the logged time moves too');
  await shot(page, '05-link-to-project');
  await page.getByRole('button', { name: 'Link to project' }).last().click();
  await expect(panel.getByText(`${s.projectKey}-1`).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, '06-linked-task');

  await caption(page, '3. The employee submits it but cannot approve it');
  const move = (target_stage: string, h: Record<string, string>) => page.request.post(`/api/v1/my-tasks/${taskId}/move`, { headers: h, data: { target_stage } });
  expect((await move('in_progress', headers)).status()).toBe(200);
  expect((await move('requested', headers)).status()).toBe(200);
  expect((await move('completed', headers)).status()).toBe(403);

  await caption(page, '4. The project manager approves it');
  await loginViaUi(page, s.pmEmail);
  await page.goto(`/my-tasks?task=${taskId}`);
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: /^Approve/ }).first().click();
  const confirm = page.getByRole('dialog').last().getByRole('button', { name: /^Approve/ });
  await confirm.click({ timeout: 4000 }).catch(() => undefined);
  await expect
    .poll(() => db(async (c) => (await c.query('SELECT stage, completed_by, actual_minutes FROM tasks WHERE task_id = $1', [taskId])).rows[0]), { timeout: 20_000 })
    .toMatchObject({ stage: 'completed', completed_by: s.pmId });
  const minutes = await db(async (c) => (await c.query('SELECT actual_minutes FROM tasks WHERE task_id = $1', [taskId])).rows[0].actual_minutes as number);
  expect(minutes).toBeGreaterThanOrEqual(80);
  await shot(page, '07-approved');
  await caption(page, 'Approved by the manager, with the time kept in the project');
});
