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

const TEST_PASSWORD = 'PlaywrightP5a!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/phase5a-shots');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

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
  pmEmail: string;
  pmId: number;
  devId: number;
  srcProjectId: number;
  dstProjectId: number;
  srcKey: string;
  dstKey: string;
  payId: number;
  payCode: string;
  subId: number;
  loginId: number;
}

async function seed(): Promise<Seed> {
  const ts = Date.now();
  const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return db(async (c) => {
    const dep = (await c.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`P5A_Dept_${ts}`])).rows[0].dep_id;
    const role = (await c.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
      [`P5A_Staff_${ts}`, dep],
    )).rows[0].role_id;
    const emp = async (name: string, email: string) => {
      const id = (await c.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, `+9193${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
      )).rows[0].emp_id as number;
      await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
      return id;
    };
    const pmEmail = `p5a_pm_${ts}@vernoxy.com`;
    const pmId = await emp(`P5A Lead ${ts}`, pmEmail);
    const devId = await emp(`P5A Dev ${ts}`, `p5a_dev_${ts}@vernoxy.com`);

    const srcKey = `SA${String(ts).slice(-5)}`;
    const dstKey = `DA${String(ts).slice(-5)}`;
    const project = async (no: string, name: string, key: string) =>
      (await c.query(
        `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
         VALUES ($1, $2, $3, 'client', 'Web', 'in_progress', '2026-11-01', '2027-03-01', $4, $4) RETURNING project_id`,
        [no, name, key, pmId],
      )).rows[0].project_id as number;
    const srcProjectId = await project(`PRJ-S5-${String(ts).slice(-6)}`, `Checkout Revamp ${ts}`, srcKey);
    const dstProjectId = await project(`PRJ-D5-${String(ts).slice(-6)}`, `Payments Platform ${ts}`, dstKey);
    // The developer works only on the source project: a move must take them off the issue.
    await c.query(`INSERT INTO project_members (project_id, employee_id, role_in_project, created_by) VALUES ($1, $2, 'developer', $3)`, [srcProjectId, devId, pmId]);

    const typeId = (await c.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    )).rows[0]?.lookup_id ?? null;

    let n = 0;
    const task = async (title: string, opts: { stage?: string; parent?: number; assignee?: number; started?: string; done?: string; created?: string } = {}) => {
      n += 1;
      const stage = opts.stage ?? 'assigned';
      await c.query('BEGIN');
      await c.query('SET CONSTRAINTS ALL DEFERRED');
      const id = (await c.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, source, task_type_id, allocated_minutes, rank, created_by, parent_task_id, started_at, requested_at, created_at)
         VALUES ($1, $2, $3, 'medium', $4, 'project', $5, 60, $6, $7, $8, $9, $10, COALESCE($11::timestamptz, clock_timestamp())) RETURNING task_id`,
        [`${srcKey}-${n}`, title, stage === 'completed' ? 'requested' : stage, srcProjectId, typeId, `00001${n}`, pmId, opts.parent ?? null,
          opts.started ?? null, stage === 'completed' ? new Date() : null, opts.created ?? null],
      )).rows[0].task_id as number;
      await c.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`, [id, opts.assignee ?? devId, pmId]);
      if (stage === 'completed') {
        await c.query(`UPDATE tasks SET stage = 'completed', completed_at = $3::timestamptz, completed_by = $2, updated_by = $2 WHERE task_id = $1`, [id, pmId, opts.done]);
      }
      await c.query('COMMIT');
      return id;
    };
    const payId = await task('Payment API integration', { stage: 'in_progress', started: new Date(Date.now() - 2 * 86400000).toISOString() });
    const subId = await task('Write webhook handler', { parent: payId });
    const loginId = await task('Login page polish');
    // Finished work for the Control chart and Created vs Resolved
    for (const [i, days] of [[1, 6], [2, 3], [3, 9]] as const) {
      await task(`Shipped story ${i}`, {
        stage: 'completed',

        created: new Date(Date.now() - (days + 4) * 86400000).toISOString(),
        started: new Date(Date.now() - (days + 2) * 86400000).toISOString(),
        done: new Date(Date.now() - i * 86400000).toISOString(),
      });
    }
    await c.query(
      `INSERT INTO entity_counters (entity_type, counter_key, last_number) VALUES ('PROJECT_ISSUE', $1, $2)
       ON CONFLICT (entity_type, counter_key) DO UPDATE SET last_number = $2`,
      [String(srcProjectId), n],
    );
    return { ts, pmEmail, pmId, devId, srcProjectId, dstProjectId, srcKey, dstKey, payId, payCode: `${srcKey}-1`, subId, loginId };
  });
}

const one = <T>(sql: string, params: unknown[]) => db(async (c) => (await c.query(sql, params)).rows[0] as T);

async function openIssue(page: Page, projectId: number, taskId: number) {
  await page.goto(`/projects/${projectId}?task=${taskId}`);
  await expect(page.locator('[data-issue-view="true"]')).toBeVisible();
}

async function more(page: Page, item: RegExp) {
  await page.locator('[data-issue-view="true"]').getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.describe('Jira Phase 5A: shortcuts, clone / move / convert, three reports', () => {
  test.describe.configure({ mode: 'serial', timeout: 300000 });
  let s: Seed;

  test.beforeAll(async () => {
    s = await seed();
  });

  test('keyboard shortcuts: ? help, j/k + Enter, m, c', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);

    await page.keyboard.press('?');
    const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(help).toBeVisible();
    await shot(page, '01-shortcuts-help');
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();

    await page.goto(`/projects/${s.srcProjectId}`);
    await page.waitForSelector('[data-shortcut-task-id]');
    await page.keyboard.press('j');
    await page.keyboard.press('j');
    await page.keyboard.press('k');
    const selected = page.locator('[data-shortcut-task-id][aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    await shot(page, '02-j-k-selection');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-issue-view="true"]')).toBeVisible();

    await page.keyboard.press('m');
    await expect(page.locator('[data-task-comment-input="true"]')).toBeFocused();
    await shot(page, '03-m-comment');

    // Typing in the comment box is not a shortcut
    await page.keyboard.type('j?c');
    await expect(help).toBeHidden();
    await expect(page.locator('[data-task-comment-input="true"]')).toHaveValue(/j\?c/);
    await page.locator('[data-task-comment-input="true"]').fill('');
    await page.locator('[data-task-comment-input="true"]').blur();

    await page.goto(`/projects/${s.srcProjectId}`);
    await page.waitForSelector('[data-shortcut-task-id]');
    await page.keyboard.press('c');
    await expect(page.getByRole('dialog').or(page.locator('form')).first()).toBeVisible();
    await shot(page, '04-c-create');
  });

  test('Convert: Task to Story, then to Sub-task of another issue', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);
    await openIssue(page, s.srcProjectId, s.loginId);

    await more(page, /Convert/);
    const dlg = page.getByRole('dialog', { name: 'Convert issue type' });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Convert to issue type' }).click();
    await page.getByRole('option', { name: /^Story/ }).click();
    await shot(page, '05-convert-dialog');
    await dlg.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect.poll(async () => (await one<{ code: string }>(
      `SELECT l.code FROM tasks t JOIN master_lookup l ON l.lookup_id = t.issue_type_id WHERE t.task_id = $1`, [s.loginId],
    ))?.code).toBe('story');

    await openIssue(page, s.srcProjectId, s.loginId);
    await more(page, /Convert/);
    await dlg.getByRole('button', { name: 'Convert to issue type' }).click();
    await page.getByRole('option', { name: 'Sub-task' }).click();
    await dlg.getByRole('button', { name: 'Parent issue' }).click();
    await page.getByRole('option', { name: new RegExp(s.payCode) }).click();
    await shot(page, '06-convert-to-subtask');
    await dlg.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect.poll(async () => (await one<{ parent_task_id: number }>(`SELECT parent_task_id FROM tasks WHERE task_id = $1`, [s.loginId]))?.parent_task_id).toBe(s.payId);
  });

  test('Clone: copy with sub-tasks and a "clones" link', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);
    await openIssue(page, s.srcProjectId, s.payId);

    await more(page, /^Clone/);
    const dlg = page.getByRole('dialog', { name: 'Clone issue' });
    await expect(dlg).toBeVisible();
    await shot(page, '07-clone-dialog');
    await dlg.getByRole('button', { name: 'Clone', exact: true }).click();
    await expect(dlg).toBeHidden();

    const clone = await one<{ task_id: number; task_code: string; stage: string; sprint_id: number | null }>(
      `SELECT task_id, task_code, stage, sprint_id FROM tasks WHERE project_id = $1 AND title = 'CLONE - Payment API integration' AND deleted_at IS NULL`,
      [s.srcProjectId],
    );
    expect(clone).toBeTruthy();
    expect(clone.task_code.startsWith(`${s.srcKey}-`)).toBeTruthy();
    expect(clone.stage).toBe('assigned');
    const subs = await one<{ n: string }>(`SELECT count(*) AS n FROM tasks WHERE parent_task_id = $1 AND deleted_at IS NULL`, [clone.task_id]);
    expect(Number(subs.n)).toBe(2);
    const link = await one<{ n: string }>(
      `SELECT count(*) AS n FROM task_links tl JOIN master_lookup l ON l.lookup_id = tl.link_type_id
       WHERE tl.source_task_id = $1 AND tl.target_task_id = $2 AND l.code = 'clones' AND tl.deleted_at IS NULL`,
      [clone.task_id, s.payId],
    );
    expect(Number(link.n)).toBe(1);
    await page.waitForTimeout(800);
    await shot(page, '08-after-clone');
  });

  test('Move: new key in the target project, old key still opens it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);
    await openIssue(page, s.srcProjectId, s.payId);

    await more(page, /^Move/);
    const dlg = page.getByRole('dialog', { name: 'Move issue' });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Target project' }).click();
    await page.getByRole('option', { name: new RegExp(s.dstKey) }).click();
    await expect(dlg.getByText(new RegExp(`${s.dstKey}-\\d+`)).first()).toBeVisible();
    await shot(page, '09-move-preview');
    await dlg.getByRole('button', { name: 'Move issue' }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${s.dstProjectId}`));

    const moved = await one<{ task_code: string; project_id: number }>(`SELECT task_code, project_id FROM tasks WHERE task_id = $1`, [s.payId]);
    expect(moved.project_id).toBe(s.dstProjectId);
    expect(moved.task_code.startsWith(`${s.dstKey}-`)).toBeTruthy();
    const subMoved = await one<{ task_code: string; project_id: number }>(`SELECT task_code, project_id FROM tasks WHERE task_id = $1`, [s.subId]);
    expect(subMoved.project_id).toBe(s.dstProjectId);
    const hist = await one<{ n: string }>(`SELECT count(*) AS n FROM task_key_history WHERE task_id IN ($1, $2, $3)`, [s.payId, s.subId, s.loginId]);
    expect(Number(hist.n)).toBe(3);
    // The developer is not in the target project: taken off, the target PM steps in
    const who = await db(async (c) => (await c.query(`SELECT employee_id FROM task_assignees WHERE task_id = $1 AND deleted_at IS NULL`, [s.payId])).rows.map((r) => r.employee_id));
    expect(who).toEqual([s.pmId]);
    await expect(page.locator('[data-issue-view="true"]').getByText(moved.task_code).first()).toBeVisible();
    await shot(page, '10-after-move');

    // The old key still finds the issue
    await page.goto(`/issues/${s.payCode}`);
    await expect(page).toHaveURL(new RegExp(`/projects/${s.dstProjectId}\\?task=${s.payId}`));
    await expect(page.locator('[data-issue-view="true"]')).toBeVisible();
    await shot(page, '11-old-key-opens');
  });

  test('Reports: Cumulative Flow, Created vs Resolved, Control chart', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);
    await page.goto(`/projects/${s.srcProjectId}`);
    await page.getByRole('button', { name: 'Reports' }).locator('visible=true').first().click();

    await page.getByRole('button', { name: 'Cumulative Flow' }).click();
    await expect(page.getByRole('img', { name: 'Cumulative Flow Diagram' })).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, '12-report-cfd');

    await page.getByRole('button', { name: 'Created vs Resolved' }).click();
    await expect(page.getByRole('img', { name: 'Created vs Resolved chart' })).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, '13-report-created-resolved');

    await page.getByRole('button', { name: 'Control Chart' }).click();
    await expect(page.getByRole('img', { name: /Control chart/i })).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, '14-report-control');
  });
});
