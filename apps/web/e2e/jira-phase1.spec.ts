import { test, expect, type Page } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');
const SCREENSHOT_DIR = path.resolve(ROOT_DIR, 'logs/phase-1/screenshots');

dotenv.config({ path: path.resolve(ROOT_DIR, '.env.test'), override: true });

const TEST_PASSWORD = 'PlaywrightP@ss123!';

interface SeedData {
  ts: number;
  pmEmail: string;
  pmName: string;
  pmEmpId: number;
  devEmail: string;
  devName: string;
  devEmpId: number;
  outsiderEmail: string;
  projectId: number;
  projectName: string;
  sprintId: number;
  sprintName: string;
  task1Id: number;
  task1Code: string;
  task1Title: string;
  task2Id: number;
  task2Code: string;
  task2Title: string;
  watchedOnlyTaskId: number;
  watchedOnlyTaskCode: string;
  watchedOnlyTaskTitle: string;
  secretTaskCode: string;
  secretTaskTitle: string;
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

async function seedPhase1Data(): Promise<SeedData> {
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
        [`Staff_PW_${ts}`, depId],
      );
    }
    const staffRoleId: number = staffRoleRes.rows[0].role_id;

    const createUser = async (name: string, email: string) => {
      const mob = `+9192${Math.floor(10000000 + Math.random() * 89999999)}`;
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

    const pmName = `PW PM ${ts}`;
    const pmEmail = `pw_pm_${ts}@vernoxy.com`;
    const devName = `PW Assignee ${ts}`;
    const devEmail = `pw_dev_${ts}@vernoxy.com`;
    const outsiderEmail = `pw_out_${ts}@vernoxy.com`;

    const pmEmpId = await createUser(pmName, pmEmail);
    const devEmpId = await createUser(devName, devEmail);
    const outsiderEmpId = await createUser(`PW Outsider ${ts}`, outsiderEmail);

    let typeRes = await client.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    );
    if (typeRes.rows.length === 0) {
      typeRes = await client.query(
        `INSERT INTO master_lookup (lookup_type, code, label, is_active) VALUES ('task_type', $1, 'Feature', true) RETURNING lookup_id`,
        [`pw_feat_${ts}`],
      );
    }
    const taskTypeId: number = typeRes.rows[0].lookup_id;

    const projectName = `Jira Phase 1 PW ${ts}`;
    const projRes = await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, 'Fixed Price', 'Web', 'in_progress', '2026-01-01', '2027-01-01', $3, $3) RETURNING project_id`,
      [`PRJ-PW-${ts}`, projectName, pmEmpId],
    );
    const projectId: number = projRes.rows[0].project_id;

    const secretProjRes = await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, 'Fixed Price', 'Web', 'in_progress', '2026-01-01', '2027-01-01', $3, $3) RETURNING project_id`,
      [`PRJ-SEC-${ts}`, `Hidden Secret ${ts}`, outsiderEmpId],
    );
    const secretProjectId: number = secretProjRes.rows[0].project_id;

    await client.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by)
       VALUES ($1, $2, 'developer', $3), ($4, $5, 'developer', $5)`,
      [projectId, devEmpId, pmEmpId, secretProjectId, outsiderEmpId],
    );

    const sprintName = `Sprint 1 ${ts}`;
    const sprintRes = await client.query(
      `INSERT INTO project_sprints (project_id, sprint_name, start_date, end_date, sprint_goal, status, created_by)
       VALUES ($1, $2, '2026-06-01', '2026-06-14', 'Phase 1 E2E goal', 'active', $3) RETURNING sprint_id`,
      [projectId, sprintName, pmEmpId],
    );
    const sprintId: number = sprintRes.rows[0].sprint_id;

    const insertTask = async (opts: {
      code: string;
      title: string;
      pid: number;
      sid: number | null;
      stage: string;
      assigneeId: number;
      sp?: number | null;
      parentId?: number | null;
    }) => {
      await client.query('BEGIN');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      const res = await client.query(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, sprint_id, source, task_type_id, allocated_minutes, story_points, parent_task_id, created_by)
         VALUES ($1, $2, $3, 'medium', $4, $5, 'project', $6, 90, $7, $8, $9) RETURNING task_id`,
        [opts.code, opts.title, opts.stage, opts.pid, opts.sid, taskTypeId, opts.sp ?? null, opts.parentId ?? null, pmEmpId],
      );
      const tid: number = res.rows[0].task_id;
      await client.query(
        `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
        [tid, opts.assigneeId, pmEmpId],
      );
      await client.query(
        `INSERT INTO task_watchers (task_id, employee_id, added_by) VALUES ($1, $2, $3), ($1, $3, $3) ON CONFLICT DO NOTHING`,
        [tid, opts.assigneeId, pmEmpId],
      );
      await client.query('COMMIT');
      return tid;
    };

    const task1Code = `PW1-${ts}`;
    const task1Title = 'Implement payment gateway';
    const task1Id = await insertTask({
      code: task1Code,
      title: task1Title,
      pid: projectId,
      sid: sprintId,
      stage: 'assigned',
      assigneeId: devEmpId,
    });

    // Sub-task with points (should NOT be counted in sprint lozenges)
    await insertTask({
      code: `PW1-SUB-${ts}`,
      title: 'Sub-task excluded from totals',
      pid: projectId,
      sid: sprintId,
      stage: 'assigned',
      assigneeId: devEmpId,
      sp: 13,
      parentId: task1Id,
    });

    const task2Code = `PW2-${ts}`;
    const task2Title = 'Setup Stripe webhook blocker';
    const task2Id = await insertTask({
      code: task2Code,
      title: task2Title,
      pid: projectId,
      sid: sprintId,
      stage: 'assigned',
      assigneeId: pmEmpId,
      sp: 3,
    });

    const watchedOnlyTaskCode = `PWW-${ts}`;
    const watchedOnlyTaskTitle = 'Watch-only architecture review';
    const watchedOnlyTaskId = await insertTask({
      code: watchedOnlyTaskCode,
      title: watchedOnlyTaskTitle,
      pid: projectId,
      sid: sprintId,
      stage: 'assigned',
      assigneeId: pmEmpId,
      sp: 2,
    });
    // devEmpId watches watchedOnlyTaskId WITHOUT being assigned to it
    await client.query(
      `INSERT INTO task_watchers (task_id, employee_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [watchedOnlyTaskId, devEmpId, pmEmpId],
    );

    const secretTaskCode = `PWSEC-${ts}`;
    const secretTaskTitle = 'Confidential secret task';
    await insertTask({
      code: secretTaskCode,
      title: secretTaskTitle,
      pid: secretProjectId,
      sid: null,
      stage: 'assigned',
      assigneeId: outsiderEmpId,
    });

    // Backlog parent task so Backlog header displays non-zero story point lozenges
    await insertTask({
      code: `PWBL-${ts}`,
      title: 'Backlog estimated story',
      pid: projectId,
      sid: null,
      stage: 'assigned',
      assigneeId: devEmpId,
      sp: 8,
    });

    return {
      ts,
      pmEmail,
      pmName,
      pmEmpId,
      devEmail,
      devName,
      devEmpId,
      outsiderEmail,
      projectId,
      projectName,
      sprintId,
      sprintName,
      task1Id,
      task1Code,
      task1Title,
      task2Id,
      task2Code,
      task2Title,
      watchedOnlyTaskId,
      watchedOnlyTaskCode,
      watchedOnlyTaskTitle,
      secretTaskCode,
      secretTaskTitle,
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

test.describe('Jira Parity Phase 1 E2E (Comments, Labels, Watchers, Links, Story Points)', () => {
  test.describe.configure({ mode: 'serial', timeout: 120000 });

  let seed: SeedData;

  test.beforeAll(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    seed = await seedPhase1Data();
  });

  test('PM clicks through labels, comments/@mention/All tab, watchers, issue links, blocked board filter, and sprint lozenges', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);

    // Open seeded project directly via /projects/:id
    await page.goto(`/projects/${seed.projectId}`);
    await expect(page.getByRole('heading', { name: seed.projectName })).toBeVisible();

    // Pick the active sprint in the Sprint filter so the sprint header shows its story-point lozenges (no "SP" caption)
    await page.getByRole('button', { name: 'Filter by sprint' }).click();
    await page.getByRole('option', { name: seed.sprintName }).click();
    const summaryPills = page.locator('[data-testid="story-points-summary"]').first();
    await expect(summaryPills).toBeVisible();
    await expect(summaryPills).not.toContainText('SP');

    // Open task1 on board
    await page.getByText(seed.task1Title).first().click();

    // 1. Labels: add label inline
    await page.getByRole('button', { name: /Add label/i }).click();
    const labelSearch = page.getByPlaceholder('Search or select label…');
    await labelSearch.fill(`Urgent${seed.ts}`.slice(0, 20));
    await page.getByRole('button', { name: /Create label/i }).click();
    await expect(page.getByRole('button', { name: /Remove label Urgent/i })).toBeVisible();
    await page.getByRole('button', { name: /^Edit$/ }).click();

    // 2. Comments + @mention + All tab
    await page.getByRole('button', { name: 'Add a comment…' }).click();
    const commentBox = page.locator('textarea').first();
    await commentBox.click();
    await commentBox.pressSequentially('Please review @PW');
    const mentionList = page.getByRole('listbox', { name: 'Mention teammate' });
    await expect(mentionList).toBeVisible();
    await mentionList.getByRole('option', { name: new RegExp(seed.devName) }).click();
    await page.getByRole('button', { name: /^Comment$|^Save$/i }).click();
    await expect(page.getByText(new RegExp(`Please review .*${seed.devName}`))).toBeVisible();

    // Switch to All activity tab
    await page.getByRole('tablist', { name: 'Activity' }).getByRole('tab', { name: /^All/i }).click();
    await expect(page.getByText(new RegExp(`Please review .*${seed.devName}`))).toBeVisible();

    // 3. Watchers popover: check count & stop/start watching
    const watchersBtn = page.getByRole('button', { name: /^Watchers \(\d+\)$/i });
    await expect(watchersBtn).toBeVisible();
    await watchersBtn.click();
    await expect(page.getByRole('dialog', { name: 'Issue watchers' })).toBeVisible();
    await page.getByRole('button', { name: /Stop watching/i }).click();
    await expect(page.getByRole('button', { name: /Start watching/i })).toBeVisible();
    await page.getByRole('button', { name: /Start watching/i }).click();
    await expect(page.getByRole('button', { name: /Stop watching/i })).toBeVisible();
    await watchersBtn.click(); // close popover

    // 4. Issue links: search scoped to visible projects (never shows secretTask), add "is blocked by" link
    const linksSection = page.locator('section[aria-label="Linked issues"]');
    await linksSection.getByRole('button', { name: /Link issue/i }).click();
    await linksSection.getByLabel('Link type').selectOption({ label: 'is blocked by' });
    const searchInput = linksSection.getByLabel('Search issue to link');
    await searchInput.fill(seed.secretTaskCode);
    await expect(linksSection.getByText('No matching issues found')).toBeVisible();

    await searchInput.fill(seed.task2Code);
    await linksSection.getByRole('button', { name: new RegExp(seed.task2Code) }).click();
    await linksSection.getByRole('button', { name: /^Link$/ }).click();
    await expect(linksSection.getByText(seed.task2Title)).toBeVisible();
    await expect(page.getByLabel(new RegExp(`Blocked by.*${seed.task2Code}`)).first()).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'issue-view-phase1.png'),
      fullPage: true,
    });

    // Close issue view and check Board Blocked filter chip + Backlog lozenges
    await page.getByRole('button', { name: 'Close issue' }).click();
    await page.getByRole('button', { name: 'Quick filters' }).click();
    await page.getByRole('button', { name: /^Blocked$/ }).click();
    await expect(page.getByText(seed.task1Title).first()).toBeVisible();
    await expect(page.getByText(seed.task2Title)).toHaveCount(0);
    await page.getByRole('button', { name: /^Blocked$/ }).click(); // turn filter off

    // Backlog view & regression tabs (Bugs, Discussion, Activity, Summary)
    await page.getByRole('button', { name: /^Backlog/i }).first().click();
    await expect(page.getByText(seed.watchedOnlyTaskTitle).first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'backlog-and-lozenges.png'),
      fullPage: true,
    });

    // Section 1 regression smoke on Project tabs
    await page.getByRole('button', { name: /^Bugs/i }).first().click();
    await page.getByRole('button', { name: /^Discussion/i }).first().click();
    await page.getByRole('button', { name: /^Activity/i }).first().click();
    await page.getByRole('button', { name: /^Summary$/i }).first().click();

    // Verify PM My Tasks: default "Assigned to me" shows task2 (not task1); "Watching" shows task1 (not task2)
    await page.goto('/my-tasks');
    await expect(page.getByText(seed.task2Title).first()).toBeVisible();
    await expect(page.getByText(seed.task1Title)).toHaveCount(0);
    await page.getByRole('tab', { name: 'Watching' }).click();
    await expect(page.getByText(seed.task1Title).first()).toBeVisible();
    await expect(page.getByText(seed.task2Title)).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'my-tasks-watching.png'),
      fullPage: true,
    });

    expect(pageErrors).toEqual([]);
  });

  test('Assignee edits "Story point estimate" inline via PATCH /tasks/:id/story-points, Esc cancels, and checks My Tasks Watching tab', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await loginViaUi(page, seed.devEmail, TEST_PASSWORD);

    // 1. My Tasks default Assigned tab vs Watching tab (assigned tasks are NOT shown in Watching)
    await page.goto('/my-tasks');
    await expect(page.getByText(seed.task1Title).first()).toBeVisible();

    await page.getByRole('tab', { name: 'Watching' }).click();
    await expect(page.getByText(seed.task1Title)).toHaveCount(0);

    await page.getByRole('tab', { name: 'Assigned to me' }).click();
    await page.getByText(seed.task1Title).first().click();

    // 2. Assignee verifies Details label is "Story point estimate" and edits optimistically via PATCH /tasks/:id/story-points
    await expect(page.getByText('Story point estimate')).toBeVisible();

    const trigger = page.getByTestId('story-points-trigger');
    await expect(trigger).toBeVisible();
    await trigger.click();

    const spPatchPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/tasks/${seed.task1Id}/story-points`) &&
        res.request().method() === 'PATCH',
    );
    await page.getByRole('group', { name: 'Story point quick picks' }).getByRole('button', { name: '5' }).click();
    const spPatchRes = await spPatchPromise;
    expect(spPatchRes.status()).toBe(200);
    await expect(page.getByTestId('story-points-trigger')).toContainText('5');

    // Verify Escape cancels edit cleanly without firing PATCH
    let extraPatchFired = false;
    page.on('request', (req) => {
      if (req.url().includes('/story-points') && req.method() === 'PATCH') {
        extraPatchFired = true;
      }
    });
    await page.getByTestId('story-points-trigger').click();
    const input = page.getByTestId('story-points-input');
    await input.fill('21');
    await input.press('Escape');
    await expect(page.getByTestId('story-points-trigger')).toContainText('5');
    expect(extraPatchFired).toBe(false);

    // Check History tab records "Story points: None → 5"
    await page.getByRole('tablist', { name: 'Activity' }).getByRole('tab', { name: /^History/i }).click();
    await expect(page.getByText('Story points: None → 5')).toBeVisible();

    // Regression: stage start & timer action inside Task details dialog, plus Hold blocker warning
    const taskPanel = page.getByRole('dialog', { name: 'Task details' });
    const startWorkBtn = taskPanel.getByRole('button', { name: /^Start$/i }).first();
    if (await startWorkBtn.isVisible()) {
      await startWorkBtn.click();
    }
    const holdBtn = taskPanel.getByRole('button', { name: /^On hold$/i });
    if (await holdBtn.isVisible()) {
      await holdBtn.click();
      await expect(page.getByText(`This issue is blocked by ${seed.task2Code}.`)).toBeVisible();
      await page.getByRole('button', { name: /^Cancel$/i }).last().click();
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'assignee-story-points.png'),
      fullPage: true,
    });

    // 3. Reload Project Board and verify badge & ProjectIssueView "Story point estimate" persist for assignee
    await page.goto(`/projects/${seed.projectId}`);
    await expect(page.getByRole('heading', { name: seed.projectName })).toBeVisible();
    await expect(page.getByLabel('5 story points').first()).toBeVisible();

    await page.getByText(seed.task1Title).first().click();
    await expect(page.getByText('Story point estimate')).toBeVisible();
    await expect(page.getByTestId('story-points-trigger')).toContainText('5');

    expect(pageErrors).toEqual([]);
  });
});
