import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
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

const TEST_PASSWORD = 'PlaywrightP@ss234!';
const API = process.env.PLAYWRIGHT_API_URL || 'http://127.0.0.1:3220';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/timer-shots');

interface Seed {
  devEmail: string;
  devEmpId: number;
  qaEmail: string;
  qaEmpId: number;
  t1: { id: number; code: string };
  t2: { id: number; code: string };
  t3: { id: number; code: string };
  t4: { id: number; code: string };
}

function dbUrl(): string {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) throw new Error(`Refusing to run E2E seed on non-test DB "${name}"`);
  return url;
}

async function withDb<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function seed(): Promise<Seed> {
  return withDb(async (client) => {
    const ts = Date.now();
    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    let dep = await client.query(`SELECT dep_id FROM departments WHERE name = 'Engineering_E2E' AND deleted_at IS NULL LIMIT 1`);
    if (!dep.rows.length) dep = await client.query(`INSERT INTO departments (name, is_active) VALUES ('Engineering_E2E', true) RETURNING dep_id`);
    const depId: number = dep.rows[0].dep_id;
    let role = await client.query(`SELECT role_id FROM roles WHERE dep_id = $1 AND is_admin = false AND deleted_at IS NULL LIMIT 1`, [depId]);
    if (!role.rows.length) {
      role = await client.query(`INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`, [`Staff_TMR_${ts}`, depId]);
    }
    const roleId: number = role.rows[0].role_id;
    const user = async (name: string, email: string) => {
      const mob = `+9194${Math.floor(10000000 + Math.random() * 89999999)}`;
      const r = await client.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date) VALUES ($1,$2,$3,$4,$5,'Active','2026-01-01') RETURNING emp_id`,
        [name, email, mob, depId, roleId],
      );
      await client.query(`INSERT INTO employee_credentials (emp_id, password_hash, failed_attempts, must_change_password) VALUES ($1,$2,0,false)`, [r.rows[0].emp_id, hash]);
      return r.rows[0].emp_id as number;
    };
    const devEmail = `tmr_dev_${ts}@vernoxy.com`;
    const qaEmail = `tmr_qa_${ts}@vernoxy.com`;
    const devEmpId = await user(`TMR Dev ${ts}`, devEmail);
    const qaEmpId = await user(`TMR QA ${ts}`, qaEmail);

    const proj = await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1,$2,'Fixed Price','Web','in_progress','2026-01-01','2027-06-01',$3,$3) RETURNING project_id`,
      [`PRJ-TMR-${String(ts).slice(-6)}`, `Timer rules ${ts}`, devEmpId],
    );
    const projectId: number = proj.rows[0].project_id;
    await client.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by) VALUES ($1,$2,'developer',$2), ($1,$3,'qa',$2)`,
      [projectId, devEmpId, qaEmpId],
    );

    const task = async (code: string, title: string, stage: string, qa: number | null = null) => {
      await client.query('BEGIN');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      const r = await client.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, source, allocated_minutes, rank, created_by, qa_assignee_id, started_at)
         VALUES ($1,$2,$3,'medium',$4,'project',480,'000010',$5,$6, now()) RETURNING task_id`,
        [code, title, stage, projectId, devEmpId, qa],
      );
      await client.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1,$2,$2)`, [r.rows[0].task_id, devEmpId]);
      await client.query('COMMIT');
      return { id: r.rows[0].task_id as number, code };
    };
    const sfx = String(ts).slice(-5);
    return {
      devEmail,
      devEmpId,
      qaEmail,
      qaEmpId,
      t1: await task(`TMR1-${sfx}`, 'Build the login page', 'in_progress'),
      t2: await task(`TMR2-${sfx}`, 'Wire the payments API', 'in_progress'),
      t3: await task(`TMR3-${sfx}`, 'Checkout flow (testing)', 'in_qa', qaEmpId),
      t4: await task(`TMR4-${sfx}`, 'Forgotten timer task', 'in_progress'),
    };
  });
}

async function apiToken(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${API}/api/v1/auth/login`, { data: { email, password: TEST_PASSWORD } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  const data = body.data ?? body;
  if (data.access_token) return data.access_token;
  const v = await request.post(`${API}/api/v1/auth/login/verify`, { data: { challenge_id: data.challenge_id, code: data.otp_code } });
  expect(v.status()).toBe(200);
  const vb = await v.json();
  return (vb.data ?? vb).access_token;
}

async function api(request: APIRequestContext, token: string, method: 'GET' | 'POST', url: string, data?: unknown) {
  const res = await request.fetch(`${API}/api/v1${url}`, {
    method,
    data,
    headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'pulse-web' },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status(), body: json && typeof json === 'object' && 'data' in json && !('running' in json) ? json.data : json };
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
  const body = await (await loginRes).json();
  if (body.otp_code) {
    await expect(page).toHaveURL(/\/login\/verify/);
    await page.fill('#otp-code-input', body.otp_code);
    await page.click('#verify-submit-button');
  }
  await expect(page).toHaveURL(/\/(dashboard)?$/);
}

test.describe('Task timer rules (one timer, break pause, forgotten timer)', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let s: Seed;
  let devToken: string;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    s = await seed();
    devToken = await apiToken(request, s.devEmail);
  });

  test('only one timer runs per person: starting a task pauses the other', async ({ page, request }) => {
    const a = await api(request, devToken, 'POST', `/my-tasks/${s.t1.id}/work-session`, { action: 'start' });
    expect(a.status).toBeLessThan(300);
    // backdate so the switch logs a real session (sessions under 30s are not logged)
    await withDb((c) => c.query(`UPDATE tasks SET timer_started_at = now() - interval '25 minutes' WHERE task_id = $1`, [s.t1.id]));

    const b = await api(request, devToken, 'POST', `/my-tasks/${s.t2.id}/work-session`, { action: 'start' });
    expect(b.status).toBeLessThan(300);
    expect(b.body.paused_other_tasks?.map((p: any) => p.task_id)).toEqual([s.t1.id]);
    expect(b.body.paused_other_tasks[0].logged_minutes).toBeGreaterThanOrEqual(24);

    const mine = await api(request, devToken, 'GET', '/my-timer');
    expect(mine.body.running.map((r: any) => r.task_id)).toEqual([s.t2.id]);

    await withDb(async (c) => {
      const r = await c.query(`SELECT is_timer_running, timer_paused_reason FROM tasks WHERE task_id = $1`, [s.t1.id]);
      expect(r.rows[0].is_timer_running).toBe(false);
      expect(r.rows[0].timer_paused_reason).toBe('switched');
    });

    await loginViaUi(page, s.devEmail);
    const chip = page.getByTestId('timer-chip').last();
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(s.t2.code);
    await expect(page.getByTestId('current-timer-card')).toContainText(s.t2.code);
    await page.screenshot({ path: path.join(SHOTS, '01-running-timer.png') });
  });

  test('a break pauses the timer and offers a one-click resume', async ({ page, request }) => {
    const pin = await api(request, devToken, 'POST', '/attendance/me/punch-in', {});
    // Signing in through the UI may already have punched the person in
    expect([200, 201, 409], JSON.stringify(pin.body)).toContain(pin.status);
    const brk = await api(request, devToken, 'POST', '/attendance/me/break', { break_type: 'tea' });
    expect(brk.status, JSON.stringify(brk.body)).toBeLessThan(300);

    const mine = await api(request, devToken, 'GET', '/my-timer');
    expect(mine.body.running).toEqual([]);
    expect(mine.body.resumable?.task_id).toBe(s.t2.id);
    expect(mine.body.resumable?.reason).toBe('break');

    await api(request, devToken, 'POST', '/attendance/me/resume', {});

    await loginViaUi(page, s.devEmail);
    const resume = page.getByTestId('timer-chip-resume').last();
    await expect(resume).toBeVisible();
    await expect(page.getByTestId('current-timer-card')).toContainText('paused for your break');
    await page.screenshot({ path: path.join(SHOTS, '02-resume-after-break.png') });

    await resume.getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(page.getByTestId('timer-chip').last()).toContainText(s.t2.code);

    // Pause from the top bar
    await page.getByTestId('timer-chip').last().getByRole('button', { name: `Pause ${s.t2.code}` }).click();
    await expect(page.getByTestId('timer-chip')).toHaveCount(0);
    await expect(page.getByTestId('current-timer-card')).toHaveCount(0);
  });

  test('the QA tester starts and pauses testing from the issue view', async ({ page, request }) => {
    const qaToken = await apiToken(request, s.qaEmail);
    await loginViaUi(page, s.qaEmail);
    await page.goto(`/my-tasks?task=${s.t3.id}`);
    const box = page.getByRole('dialog', { name: 'Task details' });
    await expect(box.getByRole('button', { name: 'Start testing' }).first()).toBeVisible({ timeout: 20000 });
    await box.getByRole('button', { name: 'Start testing' }).first().click();
    await expect(box.getByRole('button', { name: 'Pause testing' }).first()).toBeVisible();
    const mine = await api(request, qaToken, 'GET', '/my-timer');
    expect(mine.body.running[0]?.task_id).toBe(s.t3.id);
    expect(mine.body.running[0]?.as_tester).toBe(true);
    await expect(page.getByTestId('timer-chip').last()).toContainText('QA');
    await page.screenshot({ path: path.join(SHOTS, '03-qa-testing.png') });
    await box.getByRole('button', { name: 'Pause testing' }).first().click();
    await expect(box.getByRole('button', { name: 'Start testing' }).first()).toBeVisible();
    await expect(page.getByTestId('timer-chip')).toHaveCount(0);
  });

  test('a forgotten timer is capped at the working day and the owner is told', async ({ request }) => {
    // Running since 26 hours ago, no clock-out: capped at working hours per day (8h by default)
    await withDb((c) =>
      c.query(
        `UPDATE tasks SET is_timer_running = true, timer_started_at = now() - interval '26 hours', timer_started_by = $2 WHERE task_id = $1`,
        [s.t4.id, s.devEmpId],
      ),
    );
    const mine = await api(request, devToken, 'GET', '/my-timer');
    expect(mine.body.running.map((r: any) => r.task_id)).not.toContain(s.t4.id);
    await withDb(async (c) => {
      const t = await c.query(`SELECT is_timer_running, timer_paused_reason FROM tasks WHERE task_id = $1`, [s.t4.id]);
      expect(t.rows[0].is_timer_running).toBe(false);
      expect(['max_session', 'day_end']).toContain(t.rows[0].timer_paused_reason);
      const w = await c.query(`SELECT COALESCE(SUM(duration_minutes),0)::int AS m FROM task_work_logs WHERE task_id = $1 AND deleted_at IS NULL`, [s.t4.id]);
      expect(w.rows[0].m).toBeGreaterThan(0);
      expect(w.rows[0].m).toBeLessThanOrEqual(8 * 60);
      const n = await c.query(`SELECT title FROM notifications WHERE recipient_id = $1 AND kind = 'task_timer_auto_stopped'`, [s.devEmpId]);
      expect(n.rows.length).toBeGreaterThan(0);
      expect(n.rows[0].title).toContain(s.t4.code);
    });
  });
});
