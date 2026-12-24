import { test, expect, type Page, type Locator } from '@playwright/test';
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
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const DESKTOP = { width: 1440, height: 900 };
const VIEWPORTS = [
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'mobile', width: 390, height: 844 },
];

function dbUrl(): string {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  if (!new URL(url).pathname.replace(/^\//, '').endsWith('_test')) throw new Error('Refusing to seed a non-test DB');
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
const one = <T>(sql: string, params: unknown[]) => db(async (c) => (await c.query(sql, params)).rows[0] as T);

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
  pmEmail: string;
  pmId: number;
  projectId: number;
  key: string;
  aId: number;
  aCode: string;
  bId: number;
}

async function seed(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return db(async (c) => {
    const dep = (await c.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`P5B_Dept_${ts}`])).rows[0].dep_id;
    const role = (await c.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
      [`P5B_Staff_${ts}`, dep],
    )).rows[0].role_id;
    const emp = async (name: string, email: string) => {
      const id = (await c.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, `+9192${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
      )).rows[0].emp_id as number;
      await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
      return id;
    };
    const pmEmail = `p5b_pm_${ts}@vernoxy.com`;
    const pmId = await emp(`P5B Lead ${ts}`, pmEmail);
    const devId = await emp(`P5B Dev ${ts}`, `p5b_dev_${ts}@vernoxy.com`);
    const key = `CF${String(ts).slice(-5)}`;
    const projectId = (await c.query(
      `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, $3, 'client', 'Web', 'in_progress', '2026-11-01', '2027-06-30', $4, $4) RETURNING project_id`,
      [`PRJ-CF-${String(ts).slice(-6)}`, `Mobile Banking ${ts}`, key, pmId],
    )).rows[0].project_id as number;
    await c.query(`INSERT INTO project_members (project_id, employee_id, role_in_project, created_by) VALUES ($1, $2, 'developer', $3)`, [projectId, devId, pmId]);
    const typeId = (await c.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    )).rows[0]?.lookup_id ?? null;

    let n = 0;
    const task = async (title: string) => {
      n += 1;
      await c.query('BEGIN');
      await c.query('SET CONSTRAINTS ALL DEFERRED');
      const id = (await c.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, source, task_type_id, allocated_minutes, rank, created_by)
         VALUES ($1, $2, 'assigned', 'medium', $3, 'project', $4, 60, $5, $6) RETURNING task_id`,
        [`${key}-${n}`, title, projectId, typeId, `00001${n}`, pmId],
      )).rows[0].task_id as number;
      await c.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`, [id, devId, pmId]);
      await c.query('COMMIT');
      return id;
    };
    const aId = await task('Card payments screen');
    const bId = await task('Account statement export');
    await c.query(
      `INSERT INTO entity_counters (entity_type, counter_key, last_number) VALUES ('PROJECT_ISSUE', $1, $2)
       ON CONFLICT (entity_type, counter_key) DO UPDATE SET last_number = $2`,
      [String(projectId), n],
    );
    // A required field made before anyone filled it in: it must not block edits to older issues
    await c.query(
      `INSERT INTO project_custom_fields (project_id, name, field_type, is_required, position, created_by)
       VALUES ($1, 'Customer', 'short_text', true, 0, $2)`,
      [projectId, pmId],
    );
    return { pmEmail, pmId, projectId, key, aId, aCode: `${key}-1`, bId };
  });
}

async function openProject(page: Page, s: Seed) {
  await page.goto(`/projects/${s.projectId}`);
  await page.waitForSelector('[data-shortcut-task-id]');
}

async function nav(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).locator('visible=true').first().click();
}

async function openIssue(page: Page, s: Seed, taskId: number) {
  await page.goto(`/projects/${s.projectId}?task=${taskId}`);
  await expect(page.locator('[data-issue-view="true"]')).toBeVisible();
}

function fieldRow(page: Page, name: string): Locator {
  // The label span's parent is the field's own row (label + value button)
  // A required field's label ends with a red "*"
  return page.locator('[data-issue-view="true"]').getByText(new RegExp(`^${name}\\*?$`)).first().locator('xpath=..');
}

test.describe('Jira Phase 5B: custom fields, recurring work, notification settings', () => {
  test.describe.configure({ mode: 'serial', timeout: 300000 });
  test.use({ actionTimeout: 20000 });
  let s: Seed;

  test.beforeAll(async () => {
    s = await seed();
  });

  test('custom fields: create a select field, set a value inline, filter the board', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginViaUi(page, s.pmEmail);
    await openProject(page, s);

    await nav(page, 'Fields');
    await expect(page.getByRole('heading', { name: 'Custom fields' })).toBeVisible();
    await page.getByRole('button', { name: 'Create field' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Create custom field' });
    await dlg.getByPlaceholder('e.g. Environment').fill('Environment');
    await dlg.getByRole('button', { name: 'Field type' }).click();
    await page.getByRole('option', { name: 'Single select' }).click();
    for (const o of ['Production', 'Staging']) {
      await dlg.getByPlaceholder('Add option label…').fill(o);
      await dlg.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await shot(page, '01-create-field-dialog');
    await dlg.getByRole('button', { name: 'Create field' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText('Environment').first()).toBeVisible();
    await shot(page, '02-fields-page');
    const field = await one<{ field_id: number }>(`SELECT field_id FROM project_custom_fields WHERE project_id = $1 AND name = 'Environment' AND deleted_at IS NULL`, [s.projectId]);
    expect(field).toBeTruthy();

    // Inline edit in the issue's Details panel
    await openIssue(page, s, s.aId);
    const row = fieldRow(page, 'Environment');
    await expect(row).toBeVisible();
    await row.getByRole('button').first().click();
    const opt = page.getByRole('option', { name: 'Production' });
    if (!(await opt.isVisible().catch(() => false))) await row.getByRole('button', { name: /Select…|None/ }).first().click();
    await page.getByRole('option', { name: 'Production' }).click();
    await expect(row.getByText('Production')).toBeVisible();
    await shot(page, '03-issue-custom-fields');
    const v = await one<{ label: string }>(
      `SELECT o.label FROM task_custom_field_values v JOIN project_custom_field_options o ON o.option_id = v.option_id
       WHERE v.task_id = $1 AND v.field_id = $2 AND v.deleted_at IS NULL`,
      [s.aId, field.field_id],
    );
    expect(v?.label).toBe('Production');

    // The empty required "Customer" field does not block editing other fields of this older issue
    await expect(fieldRow(page, 'Customer')).toContainText('None');

    // Board: More filters -> Environment = Production shows only that issue
    await openProject(page, s);
    await page.getByRole('button', { name: /More filters/ }).click();
    await shot(page, '04-more-filters');
    await page.getByRole('button', { name: 'Any', exact: true }).click();
    await page.getByRole('option', { name: 'Production' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Custom field filters')).toBeHidden();
    await expect(page.locator(`[data-shortcut-task-id="${s.aId}"]`).first()).toBeVisible();
    await expect(page.locator(`[data-shortcut-task-id="${s.bId}"]`)).toHaveCount(0);
    await shot(page, '05-board-filtered');
  });

  test('create issue: the required custom field is asked for', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginViaUi(page, s.pmEmail);
    await openProject(page, s);
    await page.keyboard.press('c');
    const form = page.getByRole('dialog').last();
    await expect(form.getByText('Customer').first()).toBeVisible();
    await shot(page, '06-create-issue-required-field');
  });

  test('recurring: repeat an issue weekly and see it in Recurring work', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginViaUi(page, s.pmEmail);
    await openIssue(page, s, s.aId);
    await page.locator('[data-issue-view="true"]').getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: /Repeat/ }).click();
    const dlg = page.getByRole('dialog', { name: `Repeat ${s.aCode}` });
    await expect(dlg).toBeVisible();
    await shot(page, '07-repeat-dialog');
    await dlg.getByRole('button', { name: 'Save schedule' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByLabel('Recurring schedule')).toBeVisible();
    await shot(page, '08-issue-recurring-section');
    const rule = await one<{ status: string; next_run_date: Date | null }>(
      `SELECT status, next_run_date FROM task_recurrences WHERE template_task_id = $1 AND deleted_at IS NULL`,
      [s.aId],
    );
    expect(rule?.status).toBe('active');
    expect(rule?.next_run_date).toBeTruthy();

    await openProject(page, s);
    await nav(page, 'Recurring work');
    await expect(page.getByRole('heading', { name: 'Recurring work' })).toBeVisible();
    await expect(page.getByText(s.aCode).first()).toBeVisible();
    await shot(page, '09-recurring-work');
  });

  test('notification settings: a toggle is saved for me', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginViaUi(page, s.pmEmail);
    await page.goto('/settings/notifications');
    await expect(page.getByRole('heading', { name: 'Notification settings' })).toBeVisible();
    const box = page.getByLabel('Assigned to you email');
    await expect(box).toBeVisible();
    await shot(page, '10-notification-settings');
    const before = await box.isChecked();
    await box.click();
    await expect(page.getByText('Saved')).toBeVisible();
    const pref = await one<{ enabled: boolean }>(
      `SELECT enabled FROM notification_preferences WHERE employee_id = $1 AND event_key = 'issue_assigned' AND channel = 'email'`,
      [s.pmId],
    );
    expect(pref?.enabled).toBe(!before);
  });

  for (const vp of VIEWPORTS) {
    test(`responsive ${vp.name}: the new screens fit`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await loginViaUi(page, s.pmEmail);
      const noSideScroll = async () => {
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over).toBeLessThanOrEqual(1);
      };

      await page.goto('/settings/notifications');
      await expect(page.getByRole('heading', { name: 'Notification settings' })).toBeVisible();
      await noSideScroll();
      await shot(page, `${vp.name}-1-notification-settings`);

      await openIssue(page, s, s.aId);
      await page.waitForTimeout(800);
      await noSideScroll();
      await shot(page, `${vp.name}-2-issue`);
      await page.locator('[data-issue-view="true"]').getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: /Repeat/ }).click();
      const dlg = page.getByRole('dialog', { name: `Repeat ${s.aCode}` });
      await expect(dlg).toBeVisible();
      const b = (await dlg.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      await shot(page, `${vp.name}-3-repeat-dialog`);
    });
  }
});
