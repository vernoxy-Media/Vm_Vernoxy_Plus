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

const TEST_PASSWORD = 'PlaywrightP4ss!';
const SHOTS = path.join(ROOT_DIR, 'apps/web/test-results/phase4-shots');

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

interface Phase4Seed {
  ts: number;
  pmEmail: string;
  memberEmail: string;
  memberEmpId: number;
  pmEmpId: number;
  laneDragTitle: string;
  projectId: number;
  projectNo: string;
  projectName: string;
  visibleTaskTitle: string;
  visibleTaskCode: string;
  secretTaskTitle: string;
}

async function seedPhase4Data(): Promise<Phase4Seed> {
  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DIRECT_URL / DATABASE_URL missing in .env.test');
  assertSafeTestDbUrl(dbUrl);

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const ts = Date.now();
    const passHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const depRes = await client.query(
      `INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`,
      [`PW4_Dept_${ts}`],
    );
    const depId: number = depRes.rows[0].dep_id;

    const staffRoleRes = await client.query(
      `INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`,
      [`PW4_Staff_${ts}`, depId],
    );
    const staffRoleId: number = staffRoleRes.rows[0].role_id;

    const createEmp = async (name: string, email: string) => {
      const mob = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;
      const res = await client.query(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date)
         VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [name, email, mob, depId, staffRoleId],
      );
      const empId: number = res.rows[0].emp_id;
      await client.query(
        `INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`,
        [empId, passHash],
      );
      return empId;
    };

    const pmEmail = `pw4_pm_${ts}@vernoxy.com`;
    const memberEmail = `pw4_mem_${ts}@vernoxy.com`;
    const otherEmail = `pw4_other_${ts}@vernoxy.com`;

    const pmEmpId = await createEmp(`PW4 PM ${ts}`, pmEmail);
    const memberEmpId = await createEmp(`PW4 Member ${ts}`, memberEmail);
    const otherEmpId = await createEmp(`PW4 Other ${ts}`, otherEmail);

    const projectNo = `PRJ-PW4-${ts.toString().slice(-6)}`;
    const projectName = `Phase4 Search Project ${ts}`;
    const projRes = await client.query(
      `INSERT INTO projects (project_no, project_name, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, 'Fixed Price', 'Web', 'in_progress', '2026-01-01', '2027-01-01', $3, $3) RETURNING project_id`,
      [projectNo, projectName, pmEmpId],
    );
    const projectId: number = projRes.rows[0].project_id;

    await client.query(
      `INSERT INTO project_members (project_id, employee_id, role_in_project, created_by)
       VALUES ($1, $2, 'developer', $3), ($1, $4, 'developer', $3)`,
      [projectId, memberEmpId, pmEmpId, otherEmpId],
    );

    const ttRes = await client.query(
      `SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`,
    );
    const taskTypeId: number | null = ttRes.rows[0]?.lookup_id ?? null;

    const visibleTaskCode = `PW4-${ts.toString().slice(-5)}-1`;
    const visibleTaskTitle = `Searchable Checkout Alert ${ts}`;

    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    const t1Res = await client.query(
      `INSERT INTO tasks (task_code, title, priority, stage, project_id, source, task_type_id, created_by)
       VALUES ($1, $2, 'high', 'in_progress', $3, 'project', $4, $5) RETURNING task_id`,
      [visibleTaskCode, visibleTaskTitle, projectId, taskTypeId, pmEmpId],
    );
    await client.query(
      `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
      [t1Res.rows[0].task_id, memberEmpId, pmEmpId],
    );

    const secretTaskTitle = `Hidden Teammate Issue ${ts}`;
    const t2Res = await client.query(
      `INSERT INTO tasks (task_code, title, priority, stage, project_id, source, task_type_id, created_by)
       VALUES ($1, $2, 'low', 'assigned', $3, 'project', $4, $5) RETURNING task_id`,
      [`PW4-${ts.toString().slice(-5)}-2`, secretTaskTitle, projectId, taskTypeId, pmEmpId],
    );
    await client.query(
      `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
      [t2Res.rows[0].task_id, otherEmpId, pmEmpId],
    );
    // A To Do card owned by the PM: the PM can drag it, which the cross-swimlane drag test needs.
    const laneDragTitle = `Lane Drag Card ${ts}`;
    const t3Res = await client.query(
      `INSERT INTO tasks (task_code, title, priority, stage, project_id, source, task_type_id, created_by)
       VALUES ($1, $2, 'medium', 'assigned', $3, 'project', $4, $5) RETURNING task_id`,
      [`PW4-${ts.toString().slice(-5)}-3`, laneDragTitle, projectId, taskTypeId, pmEmpId],
    );
    await client.query(
      `INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`,
      [t3Res.rows[0].task_id, pmEmpId, pmEmpId],
    );
    await client.query('COMMIT');

    return {
      ts,
      pmEmail,
      memberEmail,
      memberEmpId,
      pmEmpId,
      laneDragTitle,
      projectId,
      projectNo,
      projectName,
      visibleTaskTitle,
      visibleTaskCode,
      secretTaskTitle,
    };
  } finally {
    await client.end();
  }
}

test.describe('Jira Parity Phase 4 E2E', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let seed: Phase4Seed;

  test.beforeAll(async () => {
    fs.mkdirSync(SHOTS, { recursive: true });
    seed = await seedPhase4Data();
  });

  test('2.1 Issues search, "/" shortcut, save & star shared filter, shared link & mobile view', async ({ page }) => {
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);

    // Wait for dashboard shell to settle, then press '/' to navigate to /issues and focus search box
    await expect(page.getByRole('link', { name: 'Issues' })).toBeVisible();
    await page.keyboard.press('/');
    await expect(page).toHaveURL(/\/issues/);
    await expect(page.locator('#issues-search-input')).toBeFocused();

    // Search for the seeded visible task and save a project-shared filter
    await page.fill('#issues-search-input', `Checkout Alert ${seed.ts}`);
    await expect(page.getByRole('table').getByText(seed.visibleTaskTitle)).toBeVisible({ timeout: 15000 });

    const savedName = `Checkout Bugs ${seed.ts}`;
    await page.getByRole('button', { name: /Save filter/i }).click();
    await page.fill('#saved-filter-name', savedName);
    await page.getByRole('button', { name: /^Project$/i }).click();
    await page.getByRole('button', { name: /Select a project/i }).click();
    await page.getByText(`${seed.projectNo} — ${seed.projectName}`).click();
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByRole('heading', { name: savedName })).toBeVisible();
    await page.getByRole('button', { name: `Star ${savedName}` }).click();
    const sharedUrl = page.url();

    await page.screenshot({ path: path.join(SHOTS, '2.1-issues-search-desktop.png'), fullPage: false });

    // Open shared link as project member: sees visibleTaskTitle, never secretTaskTitle
    await loginViaUi(page, seed.memberEmail, TEST_PASSWORD);
    await page.goto(sharedUrl);
    await expect(page.getByRole('table').getByText(seed.visibleTaskTitle)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(seed.secretTaskTitle)).toHaveCount(0);

    // Check 375px mobile viewport with zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByRole('button', { name: /Filters/i })).toBeVisible();
    await expect(page.locator('p').filter({ hasText: seed.visibleTaskTitle })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: path.join(SHOTS, '2.1-issues-search-mobile.png'), fullPage: false });
  });

  test('2.2 Releases: create versions, set fix version, release with move, and view release notes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);

    // Navigate to Releases section
    await page.getByRole('button', { name: 'Releases' }).click();
    await expect(page.getByRole('heading', { name: 'Releases' })).toBeVisible();

    // Create overdue unreleased v1.0 and future v1.1
    await page.getByRole('button', { name: /Create version/i }).click();
    await page.fill('#version-name-input', 'v1.0.0');
    await page.fill('#version-release-date', '2026-11-01');
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('table').getByText('v1.0.0')).toBeVisible();
    await expect(page.locator('table').getByText('OVERDUE')).toBeVisible();

    await page.getByRole('button', { name: /Create version/i }).click();
    await page.fill('#version-name-input', 'v1.1.0');
    await page.fill('#version-release-date', '2027-02-01');
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('table').getByText('v1.1.0')).toBeVisible();

    // Go to Backlog, open task, set Fix version = v1.0.0
    await page.getByRole('button', { name: /Backlog/i }).first().click();
    await page.getByText(seed.visibleTaskTitle).click();
    const fixRow = page.locator('dt', { hasText: /^Fix version$/ }).locator('..');
    await fixRow.waitFor({ state: 'visible' });
    await fixRow.locator('dd button').first().click();
    await fixRow.getByRole('button', { name: /v1\.0\.0/ }).click();
    await expect(fixRow.getByText('v1.0.0')).toBeVisible();

    // Switch back to Releases
    await page.getByRole('button', { name: 'Releases' }).click();
    await expect(page.locator('table').getByText('0/1 done')).toBeVisible();

    // Release v1.0.0 moving unresolved issue to v1.1.0
    const v1Row = page.locator('tr', { hasText: 'v1.0.0' });
    await v1Row.getByRole('button', { name: /^Release$/i }).click();
    await expect(page.getByText(/1 unresolved issue remains/i)).toBeVisible();
    await page.locator('form button[type="submit"]').click();

    await expect(page.locator('tr', { hasText: 'v1.0.0' }).getByText('RELEASED')).toBeVisible();
    await expect(page.locator('tr', { hasText: 'v1.1.0' }).getByText('0/1 done')).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, '2.2-releases-list.png'), fullPage: false });

    // Open Release Notes on v1.1.0
    await page.locator('tr', { hasText: 'v1.1.0' }).getByRole('button', { name: /^Notes$/i }).click();
    await expect(page.getByRole('heading', { name: /Release notes/i })).toBeVisible();
    await expect(page.getByText(seed.visibleTaskCode)).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, '2.2-release-notes.png'), fullPage: false });
  });

  test('2.3 Components: create component with default assignee, pre-fill create form, verify count & board chip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);

    // Create a component with lead = member & default_assignee = component_lead
    await page.getByRole('button', { name: 'Components' }).click();
    await expect(page.getByRole('heading', { name: 'Components' })).toBeVisible();
    await page.getByTestId('create-component-btn').click();
    await page.getByTestId('component-name-input').fill('Auth Service');

    // Pick Component Lead
    await page.getByRole('button', { name: /Unassigned \(No lead\)/i }).click();
    await page.getByRole('option', { name: `PW4 Member ${seed.ts}` }).click();

    // Pick Default Assignee = Component lead
    await page.getByRole('button', { name: /Unassigned \/ Manual/i }).click();
    await page.getByRole('option', { name: /^Component lead$/i }).click();

    await page.getByTestId('component-save-btn').click();
    await expect(page.locator('table').getByText('Auth Service')).toBeVisible();

    // Open Create Issue from Backlog and select Auth Service -> verify assignee pre-fills without manual selection
    await page.getByRole('button', { name: /Backlog/i }).first().click();
    await page.getByRole('button', { name: /^Create$/i }).first().click();
    const form = page.locator('form');
    await expect(form).toBeVisible();
    await form.locator('input[placeholder*="Website Update"]').fill(`Component Prefill ${seed.ts}`);

    // Fill Allocated Time (1h) and blur so DurationField commits minutes
    await form.locator('#duration-field').fill('1h');
    await form.locator('#duration-field').blur();

    // Select Component -> should auto-populate Assigned To
    await form.getByTestId('component-picker-trigger').click();
    await form.locator('[data-testid^="component-option-"]').filter({ hasText: 'Auth Service' }).click();
    await form.locator('#duration-field').click();

    // Assert the Assigned To dropdown was pre-filled with the component lead (memberEmpId)
    await expect(form.getByRole('button', { name: 'Assigned To' })).toContainText(`PW4 Member ${seed.ts}`);

    // Pick Task Type (Development) from the Jira-style dropdown
    await form.getByRole('button', { name: 'Task type' }).click();
    await page.getByRole('option', { name: 'Development' }).click();

    await form.locator('button[type="submit"]').click();
    await expect(page.getByText(`Component Prefill ${seed.ts}`)).toBeVisible({ timeout: 10000 });

    // The Components table must show exactly 1 issue for Auth Service (the Issues cell itself, not the whole row:
    // the lead's name contains digits too) and must refresh without a page reload.
    await page.getByRole('button', { name: 'Components' }).click();
    const authRow = page.locator('tr', { hasText: 'Auth Service' });
    await expect(authRow.locator('[data-testid^="component-issue-count-"]')).toHaveText('1', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOTS, '2.3-components.png'), fullPage: false });
  });

  test('2.4 Board settings: configure swimlanes & WIP limit, verify red warning & drag-and-drop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);

    // Open Board settings from the board's ⋯ menu (Jira: "Configure board")
    await page.getByRole('button', { name: 'Board actions' }).click();
    await page.getByRole('menuitem', { name: 'Configure board' }).click();
    await expect(page.getByRole('heading', { name: 'Board settings' })).toBeVisible();

    // Set Swimlanes = Assignees
    await page.getByTestId('board-settings-swimlane').locator('button').click();
    await page.getByRole('option', { name: 'Assignees' }).click();

    // Set WIP limit on To Do (assigned) = 1
    await page.getByTestId('wip-input-assigned').fill('1');
    await page.getByTestId('board-settings-save-btn').click();

    // To Do already holds more than one issue (seeded + 2.3), so the column-wide count is over the limit of 1
    const board = page.getByTestId('swimlane-board');
    await expect(board).toBeVisible();
    await expect(board.getByTestId('board-col-count-assigned')).toContainText(/^\s*[2-9]\d* \/ 1\s*$/);
    await expect(board.getByTestId('board-col-header-assigned')).toHaveClass(/FFEBE6/, { timeout: 10000 });

    // Jira layout: column headers appear exactly once (not repeated inside every lane), and lanes carry no WIP badge
    await expect(board.getByTestId('board-col-header-assigned')).toHaveCount(1);
    await expect(board.getByTestId('board-col-count-assigned')).toHaveCount(1);
    const pmLane = board.getByTestId(`swimlane-emp_${seed.pmEmpId}`);
    const memberLane = board.getByTestId(`swimlane-emp_${seed.memberEmpId}`);
    await expect(pmLane).toBeVisible();
    await expect(memberLane).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, '2.4-board-settings.png'), fullPage: false });

    // Drag the PM's To Do card into the MEMBER lane's In Progress cell.
    // Expected: only the stage changes; the card stays in the PM's lane (assignee is not changed).
    const card = pmLane.getByText(seed.laneDragTitle);
    const target = board.getByTestId(`swimlane-cell-col:emp_${seed.memberEmpId}:in_progress`);
    await target.scrollIntoViewIfNeeded();
    await card.scrollIntoViewIfNeeded();
    const from = (await card.boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 4, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + Math.min(40, to.height / 2), { steps: 15 });
    await page.mouse.up();

    await expect(
      board.getByTestId(`swimlane-cell-col:emp_${seed.pmEmpId}:in_progress`).getByText(seed.laneDragTitle),
    ).toBeVisible({ timeout: 15000 });
    await expect(memberLane.getByText(seed.laneDragTitle)).toHaveCount(0);

    // Mobile 375x812: swimlanes become accordions with no horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByTestId(`swimlane-mobile-emp_${seed.pmEmpId}`)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-board-swimlanes.png'), fullPage: false });
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('2.5 Multiple attachments: upload PNG & PDF on issue, preview in lightbox, delete attachment', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    await page.goto(`/projects/${seed.projectId}`);

    // Open visible task
    await page.getByText(seed.visibleTaskCode).first().click();
    const section = page.getByTestId('issue-attachments-section');
    await expect(section).toBeVisible();

    // Upload a PNG and a PDF
    const pngBuf = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

    await page.getByTestId('attach-files-input').setInputFiles([
      { name: 'screen.png', mimeType: 'image/png', buffer: pngBuf },
      { name: 'notes.pdf', mimeType: 'application/pdf', buffer: pdfBuf },
    ]);

    await expect(section.getByText('screen.png')).toBeVisible({ timeout: 10000 });
    await expect(section.getByText('notes.pdf')).toBeVisible({ timeout: 10000 });

    // Open lightbox preview for screen.png
    await section.locator('button[title="Preview screen.png"]').click();
    await expect(page.getByTestId('attachment-lightbox')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SHOTS, '2.5-attachments-lightbox.png'), fullPage: false });
    await page.getByTestId('attachment-lightbox-close').click();

    // Delete notes.pdf
    const deleteBtn = section.getByRole('button', { name: 'Delete notes.pdf' });
    await deleteBtn.click();
    await expect(section.getByText('notes.pdf')).toHaveCount(0, { timeout: 10000 });

    // Jira order: Attachments sits directly below Description
    const order = await page.evaluate(() => {
      const desc = document.querySelector('section[aria-label="Description"]');
      const att = document.querySelector('[data-testid="issue-attachments-section"]');
      const links = Array.from(document.querySelectorAll('h3')).find((h) => h.textContent?.trim().startsWith('Linked issues'));
      if (!desc || !att) return 'missing';
      const afterDesc = desc.compareDocumentPosition(att) & Node.DOCUMENT_POSITION_FOLLOWING;
      const beforeLinks = !links || att.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_FOLLOWING;
      return afterDesc && beforeLinks ? 'ok' : 'wrong';
    });
    expect(order).toBe('ok');

    // Mobile 375x812: the issue view with its attachments, no horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(section.getByText('screen.png')).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-issue-attachments.png'), fullPage: false });
  });

  test('Mobile 375x812 viewport: Issues search, Releases & Components show real data with no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginViaUi(page, seed.pmEmail, TEST_PASSWORD);
    const noOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

    // Wait for real rows, not the loading skeleton, before checking and capturing
    await page.goto(`/issues?q=${encodeURIComponent(`Checkout Alert ${seed.ts}`)}`);
    await expect(page.getByRole('heading', { name: 'Issues' })).toBeVisible();
    await expect(page.getByText(seed.visibleTaskTitle).locator('visible=true').first()).toBeVisible({ timeout: 15000 });
    expect(await noOverflow()).toBe(true);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-issues.png'), fullPage: false });

    await page.goto(`/projects/${seed.projectId}`);
    await page.getByRole('button', { name: 'Releases' }).click();
    await expect(page.getByRole('heading', { name: 'Releases' })).toBeVisible();
    await expect(page.getByText('v1.1.0').locator('visible=true').first()).toBeVisible({ timeout: 15000 });
    expect(await noOverflow()).toBe(true);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-releases.png'), fullPage: false });

    await page.getByRole('button', { name: 'Components' }).click();
    await expect(page.getByRole('heading', { name: 'Components' })).toBeVisible();
    await expect(page.getByText('Auth Service').locator('visible=true').first()).toBeVisible({ timeout: 15000 });
    // Every field (lead, default assignee, issue count) is visible on the mobile card, not hidden in a cut-off table
    await expect(page.locator('[data-testid^="component-card-"]').first()).toContainText('1 issue');
    await expect(page.locator('[data-testid^="component-card-"]').first()).toContainText('Component lead');
    expect(await noOverflow()).toBe(true);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-components.png'), fullPage: false });
  });
});
