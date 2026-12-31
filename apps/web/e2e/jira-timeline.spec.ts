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

const TEST_PASSWORD = 'PlaywrightT1me!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/timeline-shots');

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
  pmEmail: string;
  staffEmail: string;
  projectId: number;
  blockerId: number;
  blockedId: number;
  doneId: number;
  epicId: number;
}

async function seed(): Promise<Seed> {
  return db(async (client) => {
    const ts = Date.now();
    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = (await client.query(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`PWT_Dept_${ts}`])).rows[0].dep_id;
    const role = (await client.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
      [`PWT_Staff_${ts}`, dep],
    )).rows[0].role_id;
    const emp = async (name: string, email: string) => {
      const id = (await client.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, `+9194${Math.floor(10000000 + Math.random() * 90000000)}`, dep, role],
      )).rows[0].emp_id as number;
      await client.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
      return id;
    };
    const pmEmail = `pwt_pm_${ts}@vernoxy.com`;
    const staffEmail = `pwt_dev_${ts}@vernoxy.com`;
    const pm = await emp(`PWT Lead ${ts}`, pmEmail);
    const dev = await emp(`PWT Dev ${ts}`, staffEmail);
    const key = `TL${String(ts).slice(-6)}`;
    const projectId = (await client.query(
      `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, $3, 'client', 'Web', 'in_progress', '2027-01-01', '2027-02-28', $4, $4) RETURNING project_id`,
      [`PRJ-PWT-${String(ts).slice(-6)}`, `Roadmap ${ts}`, key, pm],
    )).rows[0].project_id as number;
    await client.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by) VALUES ($1, $2, 'developer', $3)`,
      [projectId, dev, pm],
    );
    const typeId = (await client.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    )).rows[0]?.lookup_id ?? null;

    let n = 0;
    const task = async (title: string, start: string, due: string, done = false) => {
      n += 1;
      await client.query('BEGIN');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      const id = (await client.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, source, task_type_id, allocated_minutes, rank, created_by, start_date, due_date, requested_at)
         VALUES ($1, $2, $3, 'medium', $4, 'project', $5, 60, $6, $7, $8, $9, $10) RETURNING task_id`,
        [`${key}-${n}`, title, done ? 'requested' : 'assigned', projectId, typeId, `00001${n}`, pm, start, due, done ? new Date() : null],
      )).rows[0].task_id as number;
      await client.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`, [id, dev, pm]);
      if (done) {
        await client.query(`UPDATE tasks SET stage = 'completed', completed_at = clock_timestamp(), completed_by = $2, updated_by = $2 WHERE task_id = $1`, [id, pm]);
      }
      await client.query('COMMIT');
      return id;
    };
    const blockerId = await task('Design the API', '2027-01-05', '2027-01-10');
    const blockedId = await task('Build the checkout', '2027-01-15', '2027-01-20');
    const doneId = await task('Kick-off meeting', '2027-01-02', '2027-01-03', true);

    // "Design the API" blocks "Build the checkout"
    await client.query(
      `INSERT INTO task_links (source_task_id, target_task_id, link_type_id, created_by)
       SELECT $1, $2, lookup_id, $3 FROM master_lookup WHERE lookup_type = 'task_link_type' AND code = 'blocks' AND deleted_at IS NULL`,
      [blockerId, blockedId, pm],
    );
    const epicId = (await client.query(
      `INSERT INTO project_epics (project_id, epic_key, name, color, start_date, due_date, created_by)
       VALUES ($1, $2, 'Payments', '#6554C0', '2027-01-04', '2027-01-24', $3) RETURNING epic_id`,
      [projectId, `${key}-E1`, pm],
    )).rows[0].epic_id as number;
    return { pmEmail, staffEmail, projectId, blockerId, blockedId, doneId, epicId };
  });
}

const iso = (v: Date | string) => (typeof v === 'string' ? v.slice(0, 10) : new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10));
const taskDates = (id: number) =>
  db(async (c) => {
    const r = (await c.query(`SELECT start_date, due_date FROM tasks WHERE task_id = $1`, [id])).rows[0];
    return [iso(r.start_date), iso(r.due_date)];
  });
const epicDates = (id: number) =>
  db(async (c) => {
    const r = (await c.query(`SELECT start_date, due_date FROM project_epics WHERE epic_id = $1`, [id])).rows[0];
    return [iso(r.start_date), iso(r.due_date)];
  });

/** Press on a point, drag it sideways in small steps (as a hand would), let go. */
async function dragBy(page: Page, x: number, y: number, dx: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 6 });
  await page.mouse.move(x + dx, y, { steps: 6 });
  await page.mouse.up();
}

/** `days` on the Weeks scale: 12 px a day on a desktop, less on a laptop, where the whole app is drawn smaller. */
const weekDays = (page: Page, days: number) =>
  page.evaluate((n) => n * 12 * (Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1), days);

/** A bar re-renders while data loads: wait for it, then read where it is. */
async function box(l: import('@playwright/test').Locator) {
  await expect(l).toBeVisible();
  await l.page().waitForTimeout(300);
  const b = await l.boundingBox();
  if (!b) throw new Error('bar not on screen');
  return b;
}

async function openTimeline(page: Page, projectId: number) {
  await page.goto(`/projects/${projectId}`);
  await page.getByRole('button', { name: 'Timeline' }).locator('visible=true').first().click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
}

test.describe('Jira timeline (roadmap)', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let s: Seed;

  test.beforeAll(async () => {
    s = await seed();
  });

  test('blocks arrows, drag to move, drag an edge to resize, epics too, Done is locked, Quarters zoom', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.pmEmail);
    await openTimeline(page, s.projectId);

    // Weeks scale: 12 px a day
    await page.getByRole('tab', { name: 'Weeks' }).click();
    const blocker = page.locator(`[data-bar-key="t:${s.blockerId}"]`);
    const blocked = page.locator(`[data-bar-key="t:${s.blockedId}"]`);
    await expect(blocker).toBeVisible();

    // A "blocks" link draws one arrow between the two bars
    await expect(page.locator('[data-testid="timeline-dependencies"] path[data-dependency]')).toHaveCount(1);
    await page.screenshot({ path: path.join(SHOTS, '1-timeline.png') });

    // Drag the whole bar 3 days to the right
    const b1 = (await box(blocker));
    const saved1 = page.waitForResponse((r) => r.url().includes(`/api/v1/admin/tasks/${s.blockerId}`) && r.request().method() === 'PATCH');
    await dragBy(page, b1.x + b1.width / 2, b1.y + b1.height / 2, await weekDays(page, 3));
    expect((await saved1).ok()).toBeTruthy();
    await expect.poll(() => taskDates(s.blockerId)).toEqual(['2027-01-08', '2027-01-13']);
    // The bar did not open the issue: still on the timeline
    await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();

    // Pull the right edge of the blocked issue 2 days out
    const b2 = (await box(blocked.locator('[data-handle="end"]')));
    const saved2 = page.waitForResponse((r) => r.url().includes(`/api/v1/admin/tasks/${s.blockedId}`) && r.request().method() === 'PATCH');
    await dragBy(page, b2.x + b2.width / 2, b2.y + b2.height / 2, await weekDays(page, 2));
    const r2 = await saved2;
    expect(r2.ok()).toBeTruthy();
    await expect.poll(() => taskDates(s.blockedId)).toEqual(['2027-01-15', '2027-01-22']);

    // Pull the left edge in 1 day
    const b3 = (await box(blocked.locator('[data-handle="start"]')));
    const saved3 = page.waitForResponse((r) => r.url().includes(`/api/v1/admin/tasks/${s.blockedId}`) && r.request().method() === 'PATCH');
    await dragBy(page, b3.x + b3.width / 2, b3.y + b3.height / 2, await weekDays(page, 1));
    expect((await saved3).ok()).toBeTruthy();
    await expect.poll(() => taskDates(s.blockedId)).toEqual(['2027-01-16', '2027-01-22']);

    // Epics move the same way
    const epic = page.locator(`[data-bar-key="e:${s.epicId}"]`);
    const e1 = (await box(epic));
    const saved4 = page.waitForResponse((r) => r.url().includes(`/epics/${s.epicId}`) && r.request().method() === 'PATCH');
    await dragBy(page, e1.x + e1.width / 2, e1.y + e1.height / 2, await weekDays(page, 2));
    expect((await saved4).ok()).toBeTruthy();
    await expect.poll(() => epicDates(s.epicId)).toEqual(['2027-01-06', '2027-01-26']);

    // A Done issue is locked: no edges to pull, and a drag changes nothing
    const done = page.locator(`[data-bar-key="t:${s.doneId}"]`);
    await expect(done.locator('[data-handle]')).toHaveCount(0);
    const d1 = (await box(done));
    await page.mouse.move(d1.x + d1.width / 2, d1.y + d1.height / 2);
    await page.mouse.down();
    await page.mouse.move(d1.x + d1.width / 2 + 48, d1.y + d1.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(await taskDates(s.doneId)).toEqual(['2027-01-02', '2027-01-03']);

    // After a reload the new dates and the arrow are still there
    await openTimeline(page, s.projectId);
    await page.getByRole('tab', { name: 'Weeks' }).click();
    await expect(page.locator('[data-testid="timeline-dependencies"] path[data-dependency]')).toHaveCount(1);
    await expect(page.locator(`[data-bar-key="e:${s.epicId}"]`)).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, '2-after-drag.png') });

    // Quarters zoom
    await page.getByRole('tab', { name: 'Quarters' }).click();
    await expect(page.getByRole('tab', { name: 'Quarters' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('Q1 2027')).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, '3-quarters.png') });
  });

  test('a team member sees the timeline but cannot drag bars', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, s.staffEmail);
    await openTimeline(page, s.projectId);
    const bar = page.locator(`[data-bar-key="t:${s.blockerId}"]`);
    await expect(bar).toBeVisible();
    await expect(bar.locator('[data-handle]')).toHaveCount(0);
    await expect(page.getByText('Drag a bar to reschedule an epic')).toHaveCount(0);
  });
});
