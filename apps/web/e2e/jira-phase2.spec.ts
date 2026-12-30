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

test.describe('Jira Parity Phase 2 E2E (Epics, Ranking, Reports, Bulk Edit, Quick Create & Reopen)', () => {
  test.describe.configure({ mode: 'serial', timeout: 120000 });

  let seed: SeedData;

  test.beforeAll(async () => {
    seed = await seedPhase2Data();
  });

  test('PM manages Epics, Backlog ranking persistence, Start Sprint dialog, Sprint/Velocity Reports, and Bulk Edit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);
    await expect(page.getByRole('heading', { name: seed.projectName })).toBeVisible();

    // Switch to Backlog view
    await page.getByRole('navigation', { name: 'Planning' }).getByRole('button', { name: /^Backlog\b/i }).click();
    await expect(page.getByLabel('Epics panel')).toBeVisible();

    // 1. Create an Epic in Epics panel
    await page.getByLabel('Epics panel').getByRole('button', { name: /^Create$/ }).click();
    const epicModal = page.getByRole('dialog', { name: 'Create Epic' });
    await epicModal.locator('#epic-name').fill('Checkout Revamp Epic');
    await epicModal.getByRole('button', { name: /Create epic/i }).click();
    await expect(page.getByLabel('Epics panel').getByText('Checkout Revamp Epic')).toBeVisible();

    // 2. Backlog ranking nudge up (BL2 above BL1), reload and verify order persisted
    await page.getByRole('button', { name: `More actions for ${seed.bl2Code}` }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(page.getByText('Order saved')).toBeVisible().catch(() => {});
    await page.reload();
    await expect(page.getByRole('heading', { name: seed.projectName })).toBeVisible();
    await page.getByRole('navigation', { name: 'Planning' }).getByRole('button', { name: /^Backlog\b/i }).click();

    const bodyText = await page.locator('main, [role="main"], body').first().innerText();
    expect(bodyText.indexOf(seed.bl2Title)).toBeLessThan(bodyText.indexOf(seed.bl1Title));

    // 3. Bulk Edit: select bl1 and bl2, preview + apply high priority
    await page.getByLabel(`Select ${seed.bl1Code}`).check();
    await page.getByLabel(`Select ${seed.bl2Code}`).check();
    await expect(page.getByRole('region', { name: 'Bulk selection actions' })).toContainText('2 selected');
    await page.getByRole('button', { name: /Bulk edit/i }).click();

    const bulkDialog = page.getByRole('dialog', { name: /Bulk edit/i });
    await bulkDialog.getByLabel('Bulk priority').click();
    await page.getByRole('option', { name: 'High' }).click();
    await bulkDialog.getByRole('button', { name: /Preview changes/i }).click();
    await expect(bulkDialog.getByText(/Ready/i).first()).toBeVisible();
    await bulkDialog.getByRole('button', { name: /Apply to 2 issues/i }).click();
    await expect(bulkDialog.getByRole('button', { name: /^Done$/ })).toBeVisible({ timeout: 25000 });
    await expect(bulkDialog.getByText(/^Updated$/i).first()).toBeVisible();
    await bulkDialog.getByRole('button', { name: /^Done$/ }).click();

    // 4. Start Sprint modal on planned sprint
    await page.getByRole('button', { name: /Start sprint/i }).first().click();
    const startDialog = page.getByRole('dialog', { name: 'Start sprint' });
    await startDialog.getByRole('button', { name: /^Start$/ }).click();
    await expect(page.getByText('ACTIVE').first()).toBeVisible();

    // 5. Open Reports tab and verify Burndown & Velocity SVGs render cleanly
    await page.getByRole('navigation', { name: 'Planning' }).getByRole('button', { name: /^Reports$/i }).click();
    await expect(page.locator('svg').first()).toBeVisible();
    await page.getByRole('button', { name: /Velocity/i }).click();
    await expect(page.locator('svg').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Reporter uses inline + Create with Create another, approves Quick Task, Reopens with reason, and checks responsive viewports', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.repEmail, TEST_PASSWORD);
    await page.goto('/my-tasks');

    // 1. Inline "+ Create quick task" with "Create another" (no time/category needed)
    await page.getByRole('main').getByRole('button', { name: /^Create$/ }).click();
    await page.getByLabel('Create another').check();
    const inlineInput = page.getByPlaceholder('What needs to be done?');
    await inlineInput.fill(`Inline Task A ${seed.ts}`);
    await page.locator('form').filter({ has: inlineInput }).getByRole('button', { name: /^Create$/ }).click();
    await expect(page.getByText(`Created "Inline Task A ${seed.ts}"`)).toBeVisible();
    await page.locator('form').filter({ has: inlineInput }).getByRole('button', { name: /Cancel/i }).click();
    await expect(page.getByText(`Inline Task A ${seed.ts}`).first()).toBeVisible();

    // 2. Open project quick task in In Review -> Reporter approves -> Reopen with reason
    await page.getByText(seed.requestedQuickTitle).first().click();
    const issueDialog = page.getByRole('dialog', { name: 'Task details' });
    await issueDialog.getByRole('button', { name: /^Approve$/ }).click();
    await expect(issueDialog.locator('#issue-reopen-btn')).toBeVisible();

    await issueDialog.locator('#issue-reopen-btn').click();
    await page.locator('#reopen-reason-input').fill('Verification missed edge case');
    await page.getByRole('button', { name: /Reopen issue/i }).click();
    await expect(issueDialog.getByText('Sent back:').or(issueDialog.getByText('Verification missed edge case'))).toBeVisible();
    await expect(issueDialog.locator('#issue-reopen-btn')).toBeHidden();

    // 3. Responsive checks across Tablet (768px) and Mobile (375px)
    await page.getByRole('button', { name: 'Close issue' }).click();
    for (const vp of [
      { width: 768, height: 1024 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp);
      await expect(page.getByRole('heading', { name: /My tasks/i })).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });
});
