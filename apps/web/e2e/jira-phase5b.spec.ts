import { test, expect, type Page } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.resolve(ROOT_DIR, '.env.test'), override: true });

const TEST_PASSWORD = 'PlaywrightP5b!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/phase5b-shots');
const shot = (page: Page, name: string) =>
  page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });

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
  const loginRes = page.waitForResponse(
    (r) => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST',
  );
  await page.fill('#email', email);
  await page.fill('#password', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  expect((await loginRes).status()).toBe(200);
  await expect(page).toHaveURL(/\/(dashboard)?$/);
}

interface Seed {
  pmEmail: string;
  projectId: number;
  projectKey: string;
  taskId: number;
  taskCode: string;
}

async function seed(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  return db(async (c) => {
    const dep = (
      await c.query(
        `INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`,
        [`P5B_Dept_${ts}`],
      )
    ).rows[0].dep_id;

    const role = (
      await c.query(
        `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
        [`P5B_Staff_${ts}`, dep],
      )
    ).rows[0].role_id;

    const pmEmail = `pm_pw5b_${ts}@test.local`;
    const pmId = (
      await c.query(
        `INSERT INTO employees (name, email, office_email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        ['PM Playwright5B', pmEmail, `+9196${String(ts).slice(-8)}`, dep, role],
      )
    ).rows[0].emp_id as number;
    await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [
      pmId,
      hash,
    ]);

    const catCode = (
      await c.query(
        `SELECT code FROM master_lookup WHERE lookup_type='service_fit' AND is_active=true AND deleted_at IS NULL LIMIT 1`,
      )
    ).rows[0].code;
    const taskTypeId = (
      await c.query(
        `SELECT lookup_id FROM master_lookup WHERE lookup_type='task_type' AND is_active=true AND deleted_at IS NULL LIMIT 1`,
      )
    ).rows[0].lookup_id;
    const issueTypeId = (
      await c.query(
        `SELECT lookup_id FROM master_lookup WHERE lookup_type='issue_type' AND code='task' AND is_active=true AND deleted_at IS NULL LIMIT 1`,
      )
    ).rows[0].lookup_id;

    const projectKey = `PW5B${String(ts).slice(-3)}`;
    const projectId = (
      await c.query(
        `INSERT INTO projects (project_no, project_key, project_name, project_type, category, project_manager_id, start_date, deadline, created_by)
         VALUES ($1, $2, $3, 'internal', $4, $5, '2026-01-01', '2028-12-31', $5) RETURNING project_id`,
        [`PRJ-PW5B-${ts}`, projectKey, `PW5B Project ${ts}`, catCode, pmId],
      )
    ).rows[0].project_id as number;

    await c.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by)
       VALUES ($1, $2, 'PM', $2)`,
      [projectId, pmId],
    );

    const taskCode = `${projectKey}-1`;
    await c.query('BEGIN');
    let taskId = 0;
    try {
      await c.query('SET CONSTRAINTS ALL DEFERRED');
      taskId = (
        await c.query(
          `INSERT INTO tasks (task_code, title, priority, task_type_id, issue_type_id, allocated_minutes, stage, project_id, source, rank, created_by)
           VALUES ($1, $2, 'medium', $3, $4, 60, 'assigned', $5, 'project', '0|hzzzzz:', $6) RETURNING task_id`,
          [taskCode, 'Phase 5B seeded issue', taskTypeId, issueTypeId, projectId, pmId],
        )
      ).rows[0].task_id as number;
      await c.query(
        `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $2)`,
        [taskId, pmId],
      );
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }

    return { pmEmail, projectId, projectKey, taskId, taskCode };
  });
}

test('Phase 5B: Custom fields, Recurring tasks, and Notification preferences', async ({
  page,
}) => {
  const s = await seed();
  await loginViaUi(page, s.pmEmail);

  // 1. Project drawer -> Settings -> Fields
  await page.goto(`/projects/${s.projectId}`);
  await expect(page.getByRole('button', { name: 'Fields' })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Fields' }).click();
  await expect(page.getByRole('heading', { name: 'Custom fields' })).toBeVisible();

  await page.getByRole('button', { name: 'Create field' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create custom field' });
  await dialog.getByPlaceholder('e.g. Environment').fill('Component Owner');
  await dialog.getByRole('button', { name: 'Create field' }).click();
  await expect(page.getByText('Component Owner')).toBeVisible();
  await shot(page, '01-custom-fields-settings');

  // 2. Open issue -> inline-edit Custom field -> Repeat...
  await page.goto(`/issues/${s.taskCode}`);
  await expect(page.getByText(s.taskCode).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Component Owner')).toBeVisible();
  await shot(page, '02-issue-custom-fields');

  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Repeat…' }).click();
  const repeatDialog = page.getByRole('dialog', { name: `Repeat ${s.taskCode}` });
  await expect(repeatDialog).toBeVisible();
  await shot(page, '03-repeat-modal');

  await repeatDialog.getByRole('button', { name: 'Save schedule' }).click();
  await expect(page.getByLabel('Recurring schedule')).toBeVisible();

  // Verify Recurring work in Project Settings
  await page.goto(`/projects/${s.projectId}`);
  await page.getByRole('button', { name: 'Recurring work' }).click();
  await expect(page.getByRole('heading', { name: 'Recurring work' })).toBeVisible();
  await expect(page.getByText(s.taskCode).first()).toBeVisible();
  await shot(page, '04-recurring-work');

  // 3. Notification settings via User menu
  await page.goto('/dashboard');
  await page.locator('#top-nav-user-menu-button:visible').click();
  await page.locator('#user-menu-notifications-option:visible').click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole('heading', { name: 'Notification settings' })).toBeVisible();
  await expect(page.getByText('Assigned to you')).toBeVisible();
  await shot(page, '05-notification-settings');
});
