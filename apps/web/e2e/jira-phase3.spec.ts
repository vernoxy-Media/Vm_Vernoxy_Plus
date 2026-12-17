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

const TEST_PASSWORD = 'PlaywrightP@ss234!';

interface SeedData {
  ts: number;
  pmEmail: string;
  pmName: string;
  pmEmpId: number;
  repEmail: string;
  repName: string;
  repEmpId: number;
  devEmail: string;
  devName: string;
  devEmpId: number;
  projectId: number;
  projectNo: string;
  projectName: string;
  doneSprintName: string;
  plannedSprintName: string;
  bl1Id: number;
  bl1Code: string;
  bl1Title: string;
  bl2Id: number;
  bl2Code: string;
  bl2Title: string;
  requestedQuickTitle: string;
  requestedQuickCode: string;
}

function assertSafeTestDbUrl(url: string) {
  let dbName = '';
  try {
    dbName = new URL(url).pathname.replace(/^\//, '');
  } catch {
    throw new Error(`Invalid DATABASE_URL: ${url}`);
  }
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run E2E seed on non-test DB "${dbName}"`);
  }
}

async function seedPhase2Data(): Promise<SeedData> {
  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  assertSafeTestDbUrl(dbUrl);

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const ts = Date.now();
    const passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    let depRes = await client.query(
      `SELECT dep_id FROM departments WHERE name = 'Engineering_E2E' AND deleted_at IS NULL LIMIT 1`,
    );
    if (depRes.rows.length === 0) {
      depRes = await client.query(
        `INSERT INTO departments (name, is_active) VALUES ('Engineering_E2E', true) RETURNING dep_id`,
      );
    }
    const depId: number = depRes.rows[0].dep_id;

    let staffRoleRes = await client.query(
      `SELECT role_id FROM roles WHERE dep_id = $1 AND is_admin = false AND deleted_at IS NULL LIMIT 1`,
      [depId],
    );
    if (staffRoleRes.rows.length === 0) {
      staffRoleRes = await client.query(
        `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
        [`Staff_PW2_${ts}`, depId],
      );
    }
    const staffRoleId: number = staffRoleRes.rows[0].role_id;

    const createUser = async (name: string, email: string) => {
      const mob = `+9193${Math.floor(10000000 + Math.random() * 89999999)}`;
      const res = await client.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, mob, depId, staffRoleId],
      );
      const empId: number = res.rows[0].emp_id;
      await client.query(
        `INSERT INTO employee_credentials (emp_id, password_hash, failed_attempts, must_change_password)
         VALUES ($1, $2, 0, false)`,
        [empId, passwordHash],
      );
      return empId;
    };

    const pmName = `PW2 PM ${ts}`;
    const pmEmail = `pw2_pm_${ts}@vernoxy.com`;
    const repName = `PW2 Reporter ${ts}`;
    const repEmail = `pw2_rep_${ts}@vernoxy.com`;
    const devName = `PW2 Dev ${ts}`;
    const devEmail = `pw2_dev_${ts}@vernoxy.com`;

    const pmEmpId = await createUser(pmName, pmEmail);
    const repEmpId = await createUser(repName, repEmail);
    const devEmpId = await createUser(devName, devEmail);

    let typeRes = await client.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    );
    if (typeRes.rows.length === 0) {
      typeRes = await client.query(
        `INSERT INTO master_lookup (lookup_type, code, label, is_active) VALUES ('task_type', $1, 'Feature', true) RETURNING lookup_id`,
        [`pw2_feat_${ts}`],
      );
    }
    const taskTypeId: number = typeRes.rows[0].lookup_id;

    const projectNo = `PRJ-PW2-${ts.toString().slice(-6)}`;
    const projectName = `Jira Phase 2 PW ${ts}`;
    const projRes = await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, 'Fixed Price', 'Web', 'in_progress', '2026-01-01', '2027-01-01', $3, $3) RETURNING project_id`,
      [projectNo, projectName, pmEmpId],
    );
    const projectId: number = projRes.rows[0].project_id;

    await client.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by)
       VALUES ($1, $2, 'qa', $3), ($1, $4, 'developer', $3)`,
      [projectId, repEmpId, pmEmpId, devEmpId],
    );

    const doneSprintName = `Sprint 1 Done ${ts}`;
    const doneSprintRes = await client.query(
      `INSERT INTO project_sprints (project_id, sprint_name, start_date, end_date, sprint_goal, status, started_at, completed_at, created_by)
       VALUES ($1, $2, '2026-10-01', '2026-10-14', 'Completed sprint goal', 'completed', '2026-10-01T09:00:00Z', '2026-10-14T18:00:00Z', $3) RETURNING sprint_id`,
      [projectId, doneSprintName, pmEmpId],
    );
    const doneSprintId: number = doneSprintRes.rows[0].sprint_id;

    const plannedSprintName = `Sprint 2 Plan ${ts}`;
    await client.query(
      `INSERT INTO project_sprints (project_id, sprint_name, start_date, end_date, sprint_goal, status, created_by)
       VALUES ($1, $2, '2026-11-01', '2026-11-14', 'Planned sprint goal', 'planned', $3) RETURNING sprint_id`,
      [projectId, plannedSprintName, pmEmpId],
    );

    const insertTask = async (opts: {
      code: string;
      title: string;
      pid: number | null;
      sid: number | null;
      stage: string;
      source: 'project' | 'quick';
      assigneeId: number;
      createdBy: number;
      rank: string;
      sp?: number | null;
    }) => {
      const initialStage = opts.stage === 'completed' ? 'requested' : opts.stage;
      await client.query('BEGIN');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      const res = await client.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, sprint_id, source, task_type_id, allocated_minutes, story_points, rank, created_by, requested_at)
         VALUES ($1, $2, $3, 'medium', $4, $5, $6, $7, 60, $8, $9, $10, $11) RETURNING task_id`,
        [
          opts.code,
          opts.title,
          initialStage,
          opts.pid,
          opts.sid,
          opts.source,
          taskTypeId,
          opts.sp ?? null,
          opts.rank,
          opts.createdBy,
          initialStage === 'requested' ? new Date() : null,
        ],
      );
      const tid: number = res.rows[0].task_id;
      await client.query(
        `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
        [tid, opts.assigneeId, opts.createdBy],
      );
      if (opts.stage === 'completed') {
        await client.query(
          `UPDATE tasks SET stage = 'completed', completed_at = clock_timestamp(), completed_by = $2, updated_by = $2 WHERE task_id = $1`,
          [tid, pmEmpId],
        );
      }
      await client.query('COMMIT');
      return tid;
    };

    // Completed story inside doneSprintId for Velocity & Burndown reports
    const doneTaskId = await insertTask({
      code: `PW2D-${ts}`,
      title: 'Done historical sprint story',
      pid: projectId,
      sid: doneSprintId,
      stage: 'completed',
      source: 'project',
      assigneeId: devEmpId,
      createdBy: pmEmpId,
      rank: '000010',
      sp: 5,
    });
    await client.query(
      `INSERT INTO sprint_scope_events (sprint_id, task_id, event_type, new_points, occurred_at, actor_emp_id)
       VALUES ($1, $2, 'added', 5, '2026-10-01T09:05:00Z', $3), ($1, $2, 'completed', 5, '2026-10-10T15:00:00Z', $3)`,
      [doneSprintId, doneTaskId, pmEmpId],
    );

    const bl1Code = `PW2B1-${ts}`;
    const bl1Title = 'Backlog Alpha Feature';
    const bl1Id = await insertTask({
      code: bl1Code,
      title: bl1Title,
      pid: projectId,
      sid: null,
      stage: 'assigned',
      source: 'project',
      assigneeId: devEmpId,
      createdBy: pmEmpId,
      rank: '000010',
      sp: 3,
    });

    const bl2Code = `PW2B2-${ts}`;
    const bl2Title = 'Backlog Beta Feature';
    const bl2Id = await insertTask({
      code: bl2Code,
      title: bl2Title,
      pid: projectId,
      sid: null,
      stage: 'assigned',
      source: 'project',
      assigneeId: devEmpId,
      createdBy: pmEmpId,
      rank: '000020',
      sp: 5,
    });

    const requestedQuickCode = `PW2Q-${ts}`;
    const requestedQuickTitle = `Reporter Quick Review ${ts}`;
    await insertTask({
      code: requestedQuickCode,
      title: requestedQuickTitle,
      pid: projectId,
      sid: null,
      stage: 'requested',
      source: 'quick',
      assigneeId: devEmpId,
      createdBy: repEmpId,
      rank: '000030',
      sp: 2,
    });

    return {
      ts,
      pmEmail,
      pmName,
      pmEmpId,
      repEmail,
      repName,
      repEmpId,
      devEmail,
      devName,
      devEmpId,
      projectId,
      projectNo,
      projectName,
      doneSprintName,
      plannedSprintName,
      bl1Id,
      bl1Code,
      bl1Title,
      bl2Id,
      bl2Code,
      bl2Title,
      requestedQuickTitle,
      requestedQuickCode,
    };
  } finally {
    await client.end();
  }
}

async function loginViaUi(page: Page, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/login');

  const loginResPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
  );
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');

  const loginRes = await loginResPromise;
  expect(loginRes.status()).toBe(200);
  const body = await loginRes.json();

  if (body.otp_code) {
    await expect(page).toHaveURL(/\/login\/verify/);
    await page.fill('#otp-code-input', body.otp_code);
    await page.click('#verify-submit-button');
  }
  await expect(page).toHaveURL(/\/(dashboard)?$/);
}

const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/phase3-shots');

test.describe('Jira Parity Phase 3 E2E (Timesheet, Log work, Time tracking report)', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let seed: SeedData;

  test.beforeAll(async () => {
    seed = await seedPhase2Data();
    const client = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL });
    await client.connect();
    await client.query(`UPDATE tasks SET allocated_minutes = 120, remaining_estimate_minutes = 120 WHERE task_id = $1`, [seed.bl1Id]);
    await client.query(`UPDATE tasks SET allocated_minutes = 480, remaining_estimate_minutes = 480 WHERE task_id = $1`, [seed.bl2Id]);
    await client.end();
  });

  test('developer logs time from the timesheet', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, seed.devEmail, TEST_PASSWORD);
    await page.goto('/timesheet');
    await expect(page.getByRole('heading', { name: 'Timesheet' })).toBeVisible();
    await expect(page.getByText('No time logged this week')).toBeVisible();

    await page.getByRole('button', { name: 'Log time', exact: true }).click();
    await page.getByRole('button', { name: 'Issue', exact: true }).click();
    await page.getByText(seed.bl1Title).first().click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.fill('#lw-spent', '3h');
    await page.screenshot({ path: `${SHOTS}/p3-logwork-modal.png` });
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const row = page.locator('tr', { hasText: seed.bl1Code });
    await expect(row).toContainText('3h');
    await page.screenshot({ path: `${SHOTS}/p3-timesheet-desktop.png`, fullPage: true });

    // log on another issue through a cell click
    await page.getByRole('button', { name: 'Log time', exact: true }).click();
    await page.getByRole('button', { name: 'Issue', exact: true }).click();
    await page.getByText(seed.bl2Title).first().click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.fill('#lw-spent', '1h 30m');
    await page.getByRole('radio', { name: 'QA' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('tr', { hasText: seed.bl2Code })).toContainText('1h 30m');
    await expect(page.locator('tfoot')).toContainText('4h 30m');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('section', { hasText: seed.bl1Code })).toContainText('3h');
    await page.screenshot({ path: `${SHOTS}/p3-timesheet-mobile.png`, fullPage: true });
  });

  test('PM sees the project time tracking report and team timesheet', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);
    await page.getByRole('button', { name: /^Reports$/ }).first().click();
    await page.getByRole('button', { name: 'Time Tracking' }).click();
    await expect(page.getByText('Original estimate')).toBeVisible();
    await expect(page.getByText('Most over estimate')).toBeVisible();
    await page.getByRole('tab', { name: 'Issues' }).click();
    await expect(page.locator('tr', { hasText: seed.bl1Code })).toContainText('3h');
    await page.screenshot({ path: `${SHOTS}/p3-time-report.png`, fullPage: true });
    const [reportFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Excel' }).click()]);
    expect(reportFile.suggestedFilename()).toMatch(/\.xlsx$/);
    expect((await fs.promises.stat(await reportFile.path())).size).toBeGreaterThan(1000);

    await page.goto('/timesheet');
    await page.getByRole('button', { name: 'Person' }).click();
    await page.getByText(seed.devName).first().click();
    await expect(page.locator('tr', { hasText: seed.bl1Code })).toContainText('3h');
    await page.screenshot({ path: `${SHOTS}/p3-timesheet-pm.png`, fullPage: true });
    const [sheetFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).click()]);
    expect(sheetFile.suggestedFilename()).toMatch(/^timesheet-.*\.xlsx$/);
  });
});

test.describe('Jira Parity Phase 3 extras (Include sub-tasks, Time log work type filter)', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let seed: SeedData;
  let sub1Code = '';

  test.beforeAll(async () => {
    seed = await seedPhase2Data();
    const client = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL });
    await client.connect();
    try {
      // bl2 becomes a parent with two sub-tasks (2h and 3h estimates), the way the API builds them
      const subIds: number[] = [];
      for (const [i, minutes] of [120, 180].entries()) {
        await client.query('BEGIN');
        await client.query('SET CONSTRAINTS ALL DEFERRED');
        const code = `${seed.bl2Code}-0${i + 1}`;
        if (i === 0) sub1Code = code;
        const r = await client.query(
          `INSERT INTO tasks (task_code, title, stage, priority, project_id, sprint_id, source, task_type_id, allocated_minutes, created_by, parent_task_id)
           SELECT $1, $2, 'assigned', priority, project_id, sprint_id, source, task_type_id, $3, $4, task_id FROM tasks WHERE task_id = $5
           RETURNING task_id`,
          [code, `Sub-task ${i + 1} ${seed.ts}`, minutes, seed.pmEmpId, seed.bl2Id],
        );
        subIds.push(r.rows[0].task_id);
        await client.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`, [
          r.rows[0].task_id,
          seed.devEmpId,
          seed.pmEmpId,
        ]);
        await client.query('COMMIT');
      }
      await client.query(`UPDATE tasks SET has_sub_tasks = true, allocated_minutes = 300 WHERE task_id = $1`, [seed.bl2Id]);

      // Work logs: 30m on the parent itself (Development), 2h QA on sub-task 1, 1h Development on sub-task 2
      const log = async (taskId: number, category: string, minutes: number) => {
        await client.query(
          `INSERT INTO task_work_logs (task_id, employee_id, category, started_at, duration_minutes, source, created_by)
           VALUES ($1, $2, $3, now() - interval '1 hour', $4, 'manual', $2)`,
          [taskId, seed.devEmpId, category, minutes],
        );
        await client.query(`UPDATE tasks SET actual_minutes = COALESCE(actual_minutes, 0) + $2 WHERE task_id = $1`, [taskId, minutes]);
      };
      await log(seed.bl2Id, 'development', 30);
      await log(subIds[0], 'qa', 120);
      await log(subIds[1], 'development', 60);
    } finally {
      await client.end();
    }
  });

  test('parent issue: Include sub-tasks switches the time tracking bar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);
    await page.getByRole('button', { name: /^Backlog/ }).first().click();
    await page.getByText(seed.bl2Title).first().click();
    const toggle = page.getByLabel('Include sub-tasks');
    await expect(toggle).toBeVisible();
    if (!(await toggle.isChecked())) await toggle.check();
    const section = page.locator('section, div', { has: toggle }).last();
    await expect(page.getByText('3h 30m logged').first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/p3x-include-on.png`, fullPage: true });

    await toggle.uncheck();
    await expect(page.getByText('30m logged').first()).toBeVisible();
    await expect(page.getByText('3h 30m logged')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/p3x-include-off.png`, fullPage: true });
    await toggle.check(); // leave the default for other tests
    void section;
  });

  test('Time log tab: Work type filter', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);
    await page.getByRole('button', { name: /^Time log$/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Time log' })).toBeVisible();

    await page.getByRole('button', { name: 'Work type' }).click();
    await page.getByRole('option', { name: 'QA' }).click();
    await expect(page.getByText('Logged as QA')).toBeVisible();
    const row = page.locator('tr', { hasText: seed.bl2Code }).first();
    await expect(row).toContainText('2h 00m');
    await expect(page.locator('tr', { hasText: seed.bl1Code })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/p3x-timelog-qa.png`, fullPage: true });
    void sub1Code;
  });
});
