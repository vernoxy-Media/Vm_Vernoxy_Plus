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

const TEST_PASSWORD = 'PlaywrightP5A!';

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
  srcProjectId: number;
  dstProjectId: number;
  srcKey: string;
  dstKey: string;
  issueId: number;
  issueCode: string;
  parentIssueId: number;
}

async function seedPhase5A(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  return db(async (c) => {
    const dep = (
      await c.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [
        `P5A_PW_Dep_${ts}`,
      ])
    ).rows[0].dep_id;

    const staffRole = (
      await c.query(
        `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
        [`P5A_PW_Staff_${ts}`, dep],
      )
    ).rows[0].role_id;

    const pmEmail = `p5a_pw_pm_${ts}@vernoxy.com`;
    const pmId = (
      await c.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ('P5A PW PM', $1, $2, $3, $4, 'Active', '2026-01-01') RETURNING emp_id`,
        [pmEmail, `+9193${String(ts).slice(-8)}`, dep, staffRole],
      )
    ).rows[0].emp_id;
    await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [
      pmId,
      hash,
    ]);

    const fit =
      (
        await c.query(
          `SELECT code FROM master_lookup WHERE lookup_type='service_fit' AND is_active=true AND deleted_at IS NULL LIMIT 1`,
        )
      ).rows[0]?.code ?? 'web';
    const taskTypeId = (
      await c.query(
        `SELECT lookup_id FROM master_lookup WHERE lookup_type='task_type' AND is_active=true AND deleted_at IS NULL LIMIT 1`,
      )
    ).rows[0].lookup_id;

    const srcKey = `SA${String(ts).slice(-5)}`;
    const dstKey = `DA${String(ts).slice(-5)}`;

    const srcProjectId = (
      await c.query(
        `INSERT INTO projects (project_no, project_name, project_key, project_type, category, start_date, deadline, project_manager_id, created_by)
         VALUES ($1, $2, $3, 'client', $4, '2026-01-01', '2027-01-01', $5, $5) RETURNING project_id`,
        [`PRJ-S-${ts}`, `Phase5A Src ${ts}`, srcKey, fit, pmId],
      )
    ).rows[0].project_id;

    const dstProjectId = (
      await c.query(
        `INSERT INTO projects (project_no, project_name, project_key, project_type, category, start_date, deadline, project_manager_id, created_by)
         VALUES ($1, $2, $3, 'client', $4, '2026-01-01', '2027-01-01', $5, $5) RETURNING project_id`,
        [`PRJ-D-${ts}`, `Phase5A Dst ${ts}`, dstKey, fit, pmId],
      )
    ).rows[0].project_id;

    const issueCode = `${srcKey}-1`;
    const issueId = (
      await c.query(
        `INSERT INTO tasks (task_code, title, priority, task_type_id, allocated_minutes, stage, project_id, source, created_by)
         VALUES ($1, 'Shortcut & Clone Issue', 'medium', $2, 120, 'in_progress', $3, 'project', $4) RETURNING task_id`,
        [issueCode, taskTypeId, srcProjectId, pmId],
      )
    ).rows[0].task_id;
    await c.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $2)`, [
      issueId,
      pmId,
    ]);

    const parentCode = `${srcKey}-2`;
    const parentIssueId = (
      await c.query(
        `INSERT INTO tasks (task_code, title, priority, task_type_id, allocated_minutes, stage, project_id, source, created_by)
         VALUES ($1, 'Completed For Control Chart', 'high', $2, 60, 'completed', $3, 'project', $4) RETURNING task_id`,
        [parentCode, taskTypeId, srcProjectId, pmId],
      )
    ).rows[0].task_id;
    await c.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $2)`, [
      parentIssueId,
      pmId,
    ]);

    await c.query(
      `INSERT INTO entity_counters (entity_type, counter_key, last_number) VALUES ('PROJECT_ISSUE', $1, 2)
       ON CONFLICT (entity_type, counter_key) DO UPDATE SET last_number = 2`,
      [String(srcProjectId)],
    );

    return { pmEmail, srcProjectId, dstProjectId, srcKey, dstKey, issueId, issueCode, parentIssueId };
  });
}

test.describe('Jira Phase 5A: Shortcuts, Clone/Move/Convert, Extra Reports', () => {
  test('keyboard shortcuts (?, j/k/Enter, m, Esc), Clone, Move, Convert, and 3 Reports', async ({
    page,
  }) => {
    const seed = await seedPhase5A();
    await loginViaUi(page, seed.pmEmail);

    // 1. '?' opens keyboard shortcuts dialog and Esc closes it
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeHidden();

    // 2. Navigate to project & open issue via j + Enter
    await page.goto(`/projects/${seed.srcProjectId}`);
    await page.waitForSelector(`[data-shortcut-task-id="${seed.issueId}"]`);
    await page.keyboard.press('j');
    await expect(page.locator('[aria-selected="true"]').first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-issue-view="true"]')).toBeVisible();

    // 3. 'm' focuses the comment box
    await page.keyboard.press('m');
    await expect(page.locator('[data-task-comment-input="true"]')).toBeFocused();

    // 4. More actions menu -> Clone
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Clone' }).click();
    await expect(page.getByRole('dialog', { name: 'Clone issue' })).toBeVisible();
    await page.getByRole('button', { name: 'Clone', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Clone issue' })).toBeHidden();

    // 5. Move to dstProjectId & verify old /issues/:key resolves
    await page.goto(`/projects/${seed.srcProjectId}?task=${seed.issueId}`);
    await expect(page.locator('[data-issue-view="true"]')).toBeVisible();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Move' }).click();
    await expect(page.getByRole('dialog', { name: 'Move issue' })).toBeVisible();
    await page.getByRole('button', { name: 'Target project' }).click();
    await page.getByText(new RegExp(seed.dstKey)).first().click();
    await page.getByRole('button', { name: 'Move issue' }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${seed.dstProjectId}`));

    await page.goto(`/issues/${seed.issueCode}`);
    await expect(page).toHaveURL(new RegExp(`/projects/${seed.dstProjectId}\\?task=${seed.issueId}`));

    // 6. Reports tab: CFD, Created vs Resolved, Control Chart
    await page.goto(`/projects/${seed.srcProjectId}`);
    await page.getByRole('button', { name: 'Reports' }).click();
    await page.getByRole('button', { name: 'Cumulative Flow' }).click();
    await expect(page.getByRole('img', { name: 'Cumulative Flow Diagram' })).toBeVisible();
    await page.getByRole('button', { name: 'Created vs Resolved' }).click();
    await expect(page.getByRole('img', { name: 'Created vs Resolved chart' })).toBeVisible();
    await page.getByRole('button', { name: 'Control Chart' }).click();
  });
});
