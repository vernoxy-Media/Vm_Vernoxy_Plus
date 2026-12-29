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

const TEST_PASSWORD = 'PlaywrightP5c!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/phase5c-shots');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

/** Set by scripts/watch-phase5c.ps1: slow, captioned run for a person watching the browser. */
const WATCHING = Number(process.env.PW_SLOW_MO) > 0;

/** Shows the current step at the bottom of the page. Drawn with CSS so text locators never match it. */
async function caption(page: Page, text: string) {
  if (!WATCHING) return;
  await page.evaluate((t) => {
    if (!document.getElementById('e2e-caption')) {
      const style = document.createElement('style');
      style.id = 'e2e-caption';
      style.textContent =
        'html::after{content:attr(data-e2e-caption);position:fixed;left:50%;bottom:16px;transform:translateX(-50%);' +
        'z-index:2147483647;pointer-events:none;width:max-content;max-width:90vw;padding:10px 18px;border-radius:6px;' +
        'background:#172B4D;color:#fff;font:600 16px sans-serif}';
      document.head.appendChild(style);
    }
    document.documentElement.setAttribute('data-e2e-caption', t);
  }, text);
  await page.waitForTimeout(1500);
}

const DESKTOP = { width: 1440, height: 900 };
const VIEWPORTS = [
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'mobile', width: 390, height: 844 },
];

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
  pmEmail: string;
  projectId: number;
  projectName: string;
  taskId: number;
  taskCode: string;
}

async function seed(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return db(async (c) => {
    await c.query('BEGIN');
    await c.query('SET CONSTRAINTS ALL DEFERRED');
    try {
      const dep = (await c.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`P5C_Dept_${ts}`])).rows[0].dep_id;
      const role = (await c.query(
        `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
        [`P5C_Staff_${ts}`, dep],
      )).rows[0].role_id;
      const emp = async (name: string, email: string) => {
        const id = (await c.query(
          `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
           VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
          [name, email, `+9194${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
        )).rows[0].emp_id as number;
        await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
        return id;
      };
      const pmEmail = `p5c_pm_${ts}@vernoxy.com`;
      const pmId = await emp(`P5C Lead ${ts}`, pmEmail);
      const devId = await emp(`P5C Dev ${ts}`, `p5c_dev_${ts}@vernoxy.com`);
      const key = `AU${String(ts).slice(-5)}`;
      const projectName = `Automation E2E ${ts}`;
      const projectId = (await c.query(
        `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
         VALUES ($1, $2, $3, 'client', 'Web', 'in_progress', '2026-11-01', '2027-06-30', $4, $4) RETURNING project_id`,
        [`PRJ-AU-${String(ts).slice(-6)}`, projectName, key, pmId],
      )).rows[0].project_id as number;
      await c.query(
        `INSERT INTO project_members (project_id, employee_id, created_by) VALUES ($1, $2, $2), ($1, $3, $2)`,
        [projectId, pmId, devId],
      );
      const taskCode = `${key}-1`;
      const taskId = (await c.query(
        `INSERT INTO tasks (task_code, title, priority, stage, project_id, allocated_minutes, created_by, source)
         VALUES ($1, 'Verify Automation Rule', 'high', 'assigned', $2, 60, $3, 'project') RETURNING task_id`,
        [taskCode, projectId, pmId],
      )).rows[0].task_id as number;
      await c.query(
        `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
        [taskId, devId, pmId],
      );
      await c.query(
        `INSERT INTO entity_counters (entity_type, counter_key, last_number)
         VALUES ('PROJECT_ISSUE', $1, 1)
         ON CONFLICT (entity_type, counter_key) DO UPDATE SET last_number = GREATEST(entity_counters.last_number, 1)`,
        [String(projectId)],
      );
      await c.query('COMMIT');
      return { pmEmail, projectId, projectName, taskId, taskCode };
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}

test('Phase 5C: Automation rules UI, template, custom rule, audit log, manual run, and responsive', async ({ page }) => {
  test.setTimeout(WATCHING ? 600_000 : 120_000);
  const s = await seed();
  await page.setViewportSize(DESKTOP);
  await loginViaUi(page, s.pmEmail);

  await page.goto(`/projects/${s.projectId}`);
  await page.waitForSelector('[data-shortcut-task-id]');

  // Open Automation in Settings sidebar
  await caption(page, '1. Open Settings > Automation');
  await page.getByRole('button', { name: 'Automation', exact: true }).locator('visible=true').first().click();
  await expect(page.getByText('No automation rules yet')).toBeVisible();
  await shot(page, '01-automation-empty-templates');

  // Create rule from template
  await caption(page, '2. Create a rule from a template');
  await page.getByRole('button', { name: 'Use template' }).first().click();
  await expect(page.getByLabel('Rule name')).toBeVisible();
  await shot(page, '02-rule-builder');
  await page.getByRole('button', { name: 'Save rule' }).click();
  await expect(page.getByRole('button', { name: 'Create rule' }).first()).toBeVisible();

  // Build manual rule by hand
  await caption(page, '3. Build a manual rule by hand');
  await page.getByRole('button', { name: 'Create rule' }).first().click();
  await page.getByLabel('Rule name').fill('Manual Smoke Comment');
  await page.getByLabel('Trigger event').click();
  await page.getByRole('option', { name: 'Manual trigger' }).click();
  await page.getByText('Then').first().click();
  await page.getByLabel('Comment body').fill('Manual automation ran on {{issue.key}}');
  await page.getByRole('button', { name: 'Save rule' }).click();

  await expect(page.getByText('Manual Smoke Comment')).toBeVisible();
  await shot(page, '03-rules-list');

  await caption(page, '4. Turn the rule off and on');
  // Toggle enabled switch (wait for query refetch so React state reflects the new value)
  const toggleSwitch = page.getByRole('switch', { name: 'Toggle Manual Smoke Comment' });
  await toggleSwitch.click();
  await expect(toggleSwitch).toHaveAttribute('aria-checked', 'false');
  await toggleSwitch.click();
  await expect(toggleSwitch).toHaveAttribute('aria-checked', 'true');

  // Run manual rule from issue ... menu
  await page.goto(`/projects/${s.projectId}?task=${s.taskId}`);
  await expect(page.locator('[data-issue-view="true"]')).toBeVisible();
  await caption(page, '5. Run the rule from the issue menu');
  await page.locator('[data-issue-view="true"]').getByRole('button', { name: /more/i }).first().click();
  await page.getByRole('menuitem', { name: 'Run automation' }).click();
  await page.getByRole('button', { name: /Manual Smoke Comment/ }).click();
  await expect(page.getByText(/Manual automation ran on/)).toBeVisible({ timeout: 25_000 });
  await shot(page, '04-issue-automation-comment');
  await caption(page, 'The rule added its Automation comment');

  // View Audit log
  await page.goto(`/projects/${s.projectId}`);
  await page.waitForSelector('[data-shortcut-task-id]');
  await page.getByRole('button', { name: 'Automation', exact: true }).locator('visible=true').first().click();
  await caption(page, '6. Check the audit log');
  await page.getByRole('button', { name: 'Audit log' }).click();
  await expect(page.getByText('SUCCESS').first()).toBeVisible();
  await shot(page, '05-audit-log');

  // Responsive checks (tablet & mobile)
  await caption(page, '7. Check tablet and mobile layouts');
  const noPageScroll = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    ).toBe(true);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await noPageScroll();
    await shot(page, `06-responsive-${vp.name}`);
  }

  // Rules list and rule builder on tablet and mobile
  await page.getByRole('button', { name: /Back to rules/ }).click();
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await expect(page.getByText('Manual Smoke Comment').first()).toBeVisible();
    await noPageScroll();
    await shot(page, `07-rules-list-${vp.name}`);
    await page.getByRole('button', { name: 'Create rule' }).first().click();
    await expect(page.getByLabel('Rule name')).toBeVisible();
    await noPageScroll();
    await shot(page, `08-rule-builder-${vp.name}`);
    await page.getByRole('button', { name: '← Rules', exact: true }).click();
  }
  await caption(page, 'All steps passed');
});
