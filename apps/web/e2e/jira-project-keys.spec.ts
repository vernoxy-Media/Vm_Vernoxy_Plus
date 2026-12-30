import { test, expect, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.resolve(ROOT_DIR, '.env.test'), override: true });

const TEST_PASSWORD = 'PlaywrightK3ys!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/project-keys-shots');

function dbUrl(): string {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  if (!new URL(url).pathname.replace(/^\//, '').endsWith('_test')) throw new Error('Refusing to seed a non-test DB');
  return url;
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
  ts: number;
  adminEmail: string;
  pmEmpId: number;
  takenKey: string;
  taskTypeId: number | null;
}

async function seed(): Promise<Seed> {
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  try {
    const ts = Date.now();
    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = (await client.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`PWK_Dept_${ts}`])).rows[0].dep_id;
    const adminRole = (await client.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, true, true) RETURNING role_id`,
      [`PWK_Admin_${ts}`, dep],
    )).rows[0].role_id;
    const staffRole = (await client.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
      [`PWK_Staff_${ts}`, dep],
    )).rows[0].role_id;
    const emp = async (name: string, email: string, role: number) => {
      const id = (await client.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, `+9195${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
      )).rows[0].emp_id as number;
      await client.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
      return id;
    };
    const adminEmail = `pwk_admin_${ts}@vernoxy.com`;
    await emp(`PWK Admin ${ts}`, adminEmail, adminRole);
    const pmEmpId = await emp(`PWK Lead ${ts}`, `pwk_pm_${ts}@vernoxy.com`, staffRole);

    // A project inserted without a key gets one from the database; its key is then taken.
    const taken = (await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, 'client', 'Web', 'in_progress', '2026-01-01', '2027-01-01', $3, $3) RETURNING project_key`,
      [`PRJ-PWK-${String(ts).slice(-6)}`, `Taken Key ${ts}`, pmEmpId],
    )).rows[0].project_key as string;
    const taskTypeId = (await client.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    )).rows[0]?.lookup_id ?? null;
    return { ts, adminEmail, pmEmpId, takenKey: taken, taskTypeId };
  } finally {
    await client.end();
  }
}

test.describe('Jira project keys', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let s: Seed;

  test.beforeAll(async () => {
    fs.mkdirSync(SHOTS, { recursive: true });
    s = await seed();
  });

  test('Create project suggests a key, refuses a taken one, and new issues are keyed KEY-1, KEY-2', async ({ page, request }) => {
    expect(s.takenKey).toMatch(/^[A-Z][A-Z0-9]{1,9}$/);
    await page.setViewportSize({ width: 1280, height: 860 });
    await loginViaUi(page, s.adminEmail);
    await page.goto('/projects');
    await page.getByRole('button', { name: /^Create project$/ }).first().click();

    const keyBox = page.locator('#project-key');
    await page.locator('#project-name').fill('Pulse Web App');
    await expect(keyBox).toHaveValue(/^PWA\d*$/);
    await expect(page.getByText(/Issues will be keyed PWA\d*-1, PWA\d*-2/)).toBeVisible();

    // A key typed by hand is cleaned (capitals and digits only) and checked against existing projects.
    await keyBox.fill(s.takenKey.toLowerCase());
    await expect(keyBox).toHaveValue(s.takenKey);
    await expect(page.getByText(new RegExp(`Project key ${s.takenKey} is already used`))).toBeVisible({ timeout: 10000 });

    const myKey = `Q${String(s.ts).slice(-6)}`;
    await keyBox.fill(myKey);
    await expect(page.getByText(`Issues will be keyed ${myKey}-1, ${myKey}-2, ...`)).toBeVisible();
    await expect(page.getByText(/is already used/)).toHaveCount(0, { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOTS, 'create-project-key.png') });

    await page.locator('#project-name').fill(`Key Flow ${s.ts}`);
    await expect(keyBox).toHaveValue(myKey); // a typed key no longer follows the name
    await page.locator('#project-manager').selectOption(String(s.pmEmpId));
    await page.locator('#project-start').fill('2026-01-01');
    await page.locator('#project-end').fill('2027-01-01');
    const createRes = page.waitForResponse((r) => /\/api\/v1\/projects$/.test(r.url()) && r.request().method() === 'POST');
    await page.locator('form').getByRole('button', { name: /^Create$/ }).click();
    const created = await createRes;
    expect(created.status()).toBe(201);
    const project = await created.json();
    expect(project.project_key).toBe(myKey);

    // New issues of the project take the project key, in order.
    await page.goto(`/projects/${project.project_id}`);
    await expect(page.getByText(myKey).first()).toBeVisible({ timeout: 15000 });
    const apiBase = process.env.PW_API_URL ?? 'http://127.0.0.1:3210';
    const login = await request.post(`${apiBase}/api/v1/auth/login`, { data: { email: s.adminEmail, password: TEST_PASSWORD } });
    expect(login.status()).toBe(200);
    const headers = { Authorization: `Bearer ${(await login.json()).access_token}` };
    const newIssue = async (title: string) => {
      const res = await request.post(`${apiBase}/api/v1/projects/${project.project_id}/tasks`, {
        headers,
        data: { title, task_type_id: s.taskTypeId, allocated_minutes: 60, assignee_ids: [s.pmEmpId] },
      });
      expect(res.status(), await res.text()).toBe(201);
      return (await res.json()).task_code as string;
    };
    expect(await newIssue(`First ${s.ts}`)).toBe(`${myKey}-1`);
    expect(await newIssue(`Second ${s.ts}`)).toBe(`${myKey}-2`);

    await page.goto(`/issues?q=${encodeURIComponent(`${myKey}-`)}`);
    await expect(page.getByText(`${myKey}-1`, { exact: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(`${myKey}-2`, { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, 'issues-with-project-keys.png') });
  });
});
