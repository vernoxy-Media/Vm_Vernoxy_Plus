import { test, expect, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import * as argon2 from 'argon2';
import { db, ago } from './fixtures/attendance';
import { caption, WATCHING } from './fixtures/caption';

/** The Jira-style top bar, project page and board: look, menus, filters, drag, and every screen size. */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SHOTS = path.join(ROOT, 'logs/jira-board');
const PASSWORD = 'PlaywrightP4ss!';

interface Seed {
  email: string;
  devEmail: string;
  adminEmail: string;
  project: number;
  name: string;
}

async function seed(): Promise<Seed> {
  return db(async (c) => {
    const ts = Date.now();
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const one = async (sql: string, v: unknown[]) => Object.values((await c.query(sql, v)).rows[0])[0] as number;
    const dep = await one(`INSERT INTO departments (name, is_active) VALUES ($1, true) RETURNING dep_id`, [`Product_${ts}`]);
    const role = await one(`INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, false, true) RETURNING role_id`, [`Product team ${ts}`, dep]);
    const people: number[] = [];
    for (const [i, n] of ['Meera Shah', 'Arjun Patel', 'Kavya Iyer', 'Rohan Mehta', 'Nisha Rao', 'Dev Joshi'].entries()) {
      const id = await one(
        `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date) VALUES ($1, $2, $3, $4, $5, 'Active', '2026-01-01') RETURNING emp_id`,
        [n, `jb${i}_${ts}@vernoxy.com`, `+9197${Math.floor(1e7 + Math.random() * 9e7)}`, dep, role],
      );
      await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [id, hash]);
      people.push(id);
    }
    const adminRole = await one(`INSERT INTO roles (role_name, dep_id, is_admin, is_active) VALUES ($1, $2, true, true) RETURNING role_id`, [`Office admin ${ts}`, dep]);
    const admin = await one(
      `INSERT INTO employees (name, email, mob, dep_id, role_id, status, joining_date) VALUES ('Anita Desai', $1, $2, $3, $4, 'Active', '2026-01-01') RETURNING emp_id`,
      [`jbadmin_${ts}@vernoxy.com`, `+9198${Math.floor(1e7 + Math.random() * 9e7)}`, dep, adminRole],
    );
    await c.query(`INSERT INTO employee_credentials (emp_id, password_hash) VALUES ($1, $2)`, [admin, hash]);
    const pm = people[0]!;
    const name = 'Beyond Gravity';
    const project = await one(
      `INSERT INTO projects (project_no, project_name, project_key, project_type, category, project_status, start_date, deadline, project_manager_id, created_by)
       VALUES ($1, $2, $3, 'Fixed Price', 'Web', 'in_progress', $4, $5, $6, $6) RETURNING project_id`,
      [`PRJ-JB-${String(ts).slice(-6)}`, name, `B${String(ts).slice(-7).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!)}`, ago(40), ago(-60), pm],
    );
    for (const p of people) await c.query(`INSERT INTO project_members (project_id, employee_id, role_in_project, created_by) VALUES ($1, $2, 'developer', $3)`, [project, p, pm]);
    const epics: number[] = [];
    for (const [i, [n, color]] of ([['Billing', '#0C66E4'], ['Accounts', '#1F845A'], ['Forms', '#6E5DC6'], ['Feedback', '#F5CD47']] as const).entries()) {
      epics.push(await one(`INSERT INTO project_epics (project_id, epic_key, name, color, start_date, due_date, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING epic_id`, [project, `EPIC-${i + 1}`, n, color, ago(20), ago(-30), pm]));
    }
    const sprint = await one(
      `INSERT INTO project_sprints (project_id, sprint_name, start_date, end_date, sprint_goal, status, started_at, created_by) VALUES ($1, 'Sprint 7', $2, $3, 'Ship the new booking flow', 'active', now(), $4) RETURNING sprint_id`,
      [project, ago(5), ago(-9), pm],
    );
    const type = await one(`SELECT lookup_id FROM master_lookup WHERE lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL LIMIT 1`, []);
    const issues: Array<[string, string, number, number, string]> = [
      ['Optimize experience for mobile web', 'assigned', 0, 0, 'high'],
      ['Onboard workout options (OWO)', 'assigned', 1, 1, 'medium'],
      ['Multi-dest search UI mobileweb', 'assigned', 1, 2, 'low'],
      ['Billing system integration - frontend', 'assigned', 2, 3, 'medium'],
      ['Account settings defaults', 'assigned', 1, 4, 'low'],
      ['Fast trip search', 'in_progress', 1, 5, 'high'],
      ['Affiliate links integration - frontend', 'in_progress', 0, 0, 'medium'],
      ['Shopping cart purchasing error - quick fix required', 'in_progress', 2, 1, 'critical'],
      ['Check payment receipts on Android', 'in_qa', 0, 2, 'medium'],
      ['Wait for the bank sandbox keys', 'hold', 0, 3, 'medium'],
      ['Revise and streamline booking flow', 'requested', 1, 4, 'high'],
      ['Travel suggestion experiments', 'requested', 1, 1, 'medium'],
      ['Planet Taxi Device exploration & research', 'requested', 3, 0, 'low'],
      ['High outage: Software bug fix - BG Web-store app crashing', 'completed', 0, 5, 'critical'],
      ['Web-store purchasing performance issue fix', 'completed', 2, 2, 'high'],
    ];
    await c.query('BEGIN');
    await c.query('SET CONSTRAINTS ALL DEFERRED');
    for (const [i, [title, stage, epic, who, priority]] of issues.entries()) {
      // The database lets nobody change the people of a Done task, so it is closed after they are added
      const done = stage === 'completed';
      const id = await one(
        `INSERT INTO tasks (task_code, title, stage, priority, project_id, sprint_id, epic_id, source, task_type_id, allocated_minutes, story_points, rank, created_by, due_date, requested_at, hold_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'project', $8, 240, $9, $10, $11, $12, $13, $14) RETURNING task_id`,
        [`BG${String(ts).slice(-5)}-${i + 1}`, title, done ? 'requested' : stage, priority, project, i % 3 ? sprint : null, epics[epic], type, [1, 2, 3, 5][i % 4], (i + 1) * 1000, pm, i === 1 ? ago(2) : null, stage === 'requested' || done ? new Date() : null, stage === 'hold' ? 'Waiting for the bank' : null],
      );
      await c.query(`INSERT INTO task_assignees (task_id, employee_id, created_by) VALUES ($1, $2, $3)`, [id, people[who], pm]);
      if (done) await c.query(`UPDATE tasks SET stage = 'completed', completed_at = now(), completed_by = $2 WHERE task_id = $1`, [id, pm]);
    }
    await c.query('COMMIT');
    return { email: `jb0_${ts}@vernoxy.com`, devEmail: `jb1_${ts}@vernoxy.com`, adminEmail: `jbadmin_${ts}@vernoxy.com`, project, name };
  });
}

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/\/(dashboard)?$/);
  await settled(page);
}

/** The page itself is there: signed in, and nothing left loading. */
async function settled(page: Page) {
  await expect(page.getByTestId('top-nav')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main .app-loader')).toHaveCount(0, { timeout: 20_000 });
}

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

/** Nothing wider than the screen, and no control outside it unless its row scrolls. */
async function fits(page: Page, label: string) {
  const bad = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const scrolls = (el: Element | null): boolean => !!el && el !== document.body && (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth ? true : scrolls(el.parentElement));
    const cut = [...document.querySelectorAll<HTMLElement>('header button, header a, header input, main button, main input, main h1')]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 1 && (r.right > vw + 1 || r.left < -1) && !scrolls(el.parentElement);
      })
      .map((el) => el.getAttribute('aria-label') || el.textContent?.trim() || el.id);
    return { extra: document.documentElement.scrollWidth - vw, cut };
  });
  expect(bad, label).toEqual({ extra: expect.any(Number), cut: [] });
  expect(bad.extra, `${label} is wider than the screen`).toBeLessThanOrEqual(1);
}

test.describe('Jira-style navigation and board', () => {
  test.describe.configure({ mode: 'serial', timeout: WATCHING ? 600_000 : 120_000 });
  let s: Seed;
  test.beforeAll(async () => {
    fs.mkdirSync(SHOTS, { recursive: true });
    s = await seed();
    // So a person can open the same project afterwards (test database only)
    fs.writeFileSync(path.join(SHOTS, 'login.txt'), `Admin: ${s.adminEmail}\nProject manager: ${s.email}\nPassword for both: ${PASSWORD}\nProject: /projects/${s.project}\n`);
  });

  test('top bar, project page, filters, group by, insights and drag', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 860 });
    await login(page, s.email);

    await caption(page, '1. The new top bar: open Projects and pick a project');
    const main = page.getByRole('navigation', { name: 'Main' });
    await main.getByRole('button', { name: 'Projects' }).click();
    await shot(page, '01-top-bar-projects');
    await main.getByRole('link', { name: new RegExp(s.name) }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${s.project}$`));
    await expect(page.getByRole('heading', { name: 'Board', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: s.name })).toBeVisible();
    await shot(page, '02-board');

    const todo = page.getByRole('region', { name: 'To Do' });
    const doing = page.getByRole('region', { name: 'In Progress' });
    await expect(page.getByTestId('board-col-count-assigned')).toHaveText('5');

    await caption(page, '2. Filter by epic');
    await page.getByRole('button', { name: 'Filter by epic' }).click();
    await page.getByRole('option', { name: 'Billing' }).click();
    await expect(page.getByTestId('board-col-count-assigned')).toHaveText('1');
    await shot(page, '03-epic-filter');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByTestId('board-col-count-assigned')).toHaveText('5');

    await caption(page, '3. Filter by a person');
    await page.getByRole('group', { name: 'Filter by assignee' }).getByRole('button', { name: /^Arjun Patel/ }).click();
    await expect(page.getByTestId('board-col-count-assigned')).toHaveText('1');
    await page.getByRole('button', { name: 'Clear filters' }).click();

    await caption(page, '4. Drag your card from To Do to In Progress');
    const card = todo.getByText('Optimize experience for mobile web');
    const from = (await card.boundingBox())!;
    const to = (await doing.boundingBox())!;
    await page.mouse.move(from.x + 30, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 20, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + 150, { steps: 20 });
    await shot(page, '04-dragging');
    await page.mouse.up();
    await expect(doing.getByText('Optimize experience for mobile web')).toBeVisible();
    await expect(page.getByTestId('board-col-count-in_progress')).toHaveText('4');

    await caption(page, '5. Insights: progress, attention and workload');
    await page.getByRole('button', { name: 'Insights', exact: true }).click();
    const insights = page.getByRole('complementary', { name: 'Insights' });
    await expect(insights).toContainText('For the 15 issues');
    await expect(insights.getByText('Overdue').locator('..')).toContainText('1');
    await shot(page, '05-insights');
    await page.keyboard.press('Escape');
    await expect(insights).toHaveCount(0);

    await caption(page, '6. Group by assignee');
    await page.getByRole('button', { name: 'Group by' }).click();
    await page.getByRole('option', { name: 'Assignee' }).click();
    await expect(page.getByTestId('swimlane-board')).toBeVisible();
    await shot(page, '06-group-by');
    await page.getByRole('button', { name: 'Group by' }).click();
    await page.getByRole('option', { name: 'None' }).click();
    await expect(todo).toBeVisible();

    await caption(page, '7. Backlog; the address remembers the view after a reload');
    await page.getByRole('navigation', { name: 'Planning' }).getByRole('button', { name: /^Backlog/ }).click();
    await expect(page).toHaveURL(/view=backlog/);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Backlog', exact: true, level: 1 })).toBeVisible();
    await shot(page, '07-backlog');

    await caption(page, '8. Fold the project menu, then open it again');
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.getByRole('navigation', { name: 'Planning' }).getByText('Board')).toHaveCount(0);
    await page.getByRole('navigation', { name: 'Planning' }).getByRole('button', { name: 'Board' }).click();
    await shot(page, '08-menu-folded');
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    await caption(page, '9. Create an issue from the top bar');
    await page.locator('#top-nav-create').click();
    await expect(page.locator('form').filter({ has: page.locator('button[type="submit"]') }).last()).toBeVisible();
    await shot(page, '09-create');
    await page.keyboard.press('Escape');

    await caption(page, '10. The menu button opens the whole app menu');
    await page.goto(`/projects/${s.project}`);
    await page.getByRole('button', { name: 'Toggle navigation drawer' }).click();
    const drawer = page.getByRole('complementary', { name: 'Mobile Navigation' });
    await drawer.getByRole('link', { name: 'Tasks', exact: true }).click();
    await expect(page).toHaveURL(/\/my-tasks/);
    await expect(page.getByRole('complementary', { name: 'Desktop Navigation' })).toBeVisible();
    await expect(drawer).toBeHidden();
    await settled(page);
    await shot(page, '10-my-tasks');
    await caption(page, 'All navigation and board steps passed');
  });

  test('a developer sees only their work and no manager tools', async ({ page }) => {
    await login(page, s.devEmail);
    await page.goto(`/projects/${s.project}?view=automation`);
    await expect(page.getByRole('heading', { name: 'Board', exact: true })).toBeVisible();
    await expect(page.getByText('Onboard workout options (OWO)')).toBeVisible();
    await expect(page.getByText('Fast trip search')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create issue' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Board actions' })).toHaveCount(0);
  });

  test('the Admin menu opens every admin page and master, and only an admin has it', async ({ page, browser, baseURL }) => {
    await login(page, s.email);
    await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);

    const ctx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 860 } });
    const admin = await ctx.newPage();
    await login(admin, s.adminEmail);
    await admin.goto(`/projects/${s.project}`);
    await expect(admin.getByRole('heading', { name: 'Board', exact: true })).toBeVisible();
    await caption(admin, 'The Admin menu is one click away, also inside a project');
    const open = admin.getByTestId('top-nav').getByRole('button', { name: 'Admin', exact: true });
    await open.click();
    for (const title of ['People', 'Time & Leave', 'Work', 'Sales', 'Finance', 'More']) await expect(admin.getByRole('region', { name: title, exact: true })).toBeVisible();
    await shot(admin, '11-admin-menu');
    await admin.getByRole('link', { name: 'Template Master' }).click();
    await expect(admin).toHaveURL(/\/admin\/templates/);
    await expect(admin.getByRole('region', { name: 'People' })).toHaveCount(0);

    await expect(admin.getByRole('heading', { name: 'Template Master' })).toBeVisible();
    await settled(admin);
    await caption(admin, 'Masters: every master list of the settings');
    await open.click();
    await admin.getByRole('button', { name: 'Masters', exact: true }).click();
    await expect(admin.getByRole('link', { name: 'Leave Settings' })).toBeVisible();
    await shot(admin, '12-admin-masters');
    await admin.getByLabel('Search admin and masters').fill('lead');
    await expect(admin.getByRole('link', { name: 'Lead Pipeline' })).toBeVisible();
    await expect(admin.getByRole('link', { name: 'Leave Settings' })).toHaveCount(0);
    await admin.getByRole('link', { name: 'Lead Sources' }).click();
    await expect(admin).toHaveURL(/\/admin\/settings\/lead-sources/);
    await settled(admin);
    await open.click();
    await expect(admin.getByRole('link', { name: 'Lead Sources' }).and(admin.locator('[aria-current="page"]')).first()).toBeVisible();
    await admin.keyboard.press('Escape');
    await expect(admin.getByLabel('Search admin and masters')).toHaveCount(0);
    await ctx.close();
  });

  test('the side menu keeps every page, and shows the admin tools to an admin only', async ({ page, browser, baseURL }) => {
    const everyday = ['Dashboard', 'Tasks', 'Issues', 'Projects', 'Timesheet', 'Calendar', 'Messenger', 'Attendance', 'Leaves', 'Performance', 'Expenses', 'My Salary Slips', 'Knowledge Base', 'Complaints', 'Licenses', 'Support'];
    await page.setViewportSize({ width: 1440, height: 860 });
    await login(page, s.email);
    const menu = page.getByLabel('Desktop Navigation');
    for (const name of everyday) await expect(menu.getByTitle(name, { exact: true })).toHaveCount(1);
    await expect(menu.getByRole('tab')).toHaveCount(0);
    await shot(page, '13-side-menu');

    const ctx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 860 } });
    const admin = await ctx.newPage();
    await login(admin, s.adminEmail);
    const side = admin.getByLabel('Desktop Navigation');
    for (const name of everyday) await expect(side.getByTitle(name, { exact: true })).toHaveCount(1);
    await side.getByRole('tab', { name: 'Admin' }).click();
    for (const [group, pages] of [
      ['People', ['All Employees', 'Department', 'Recruitment']],
      ['Time & Leave', ['Attendance Management', 'Leave Management']],
      ['Work', ['Task Management', 'Project Management']],
      ['Sales', ['Company Database', 'Lead Pipeline', 'Quotation Master', 'Permissions']],
      ['Finance', ['Expense Management', 'Salary & Payroll']],
    ] as const) {
      await side.getByRole('button', { name: group }).click();
      for (const p of pages) await expect(side.getByRole('link', { name: p, exact: true })).toBeVisible();
      if (group !== 'People') await side.getByRole('button', { name: group }).click();
    }
    for (const p of ['Complaint Management', 'Template Master', 'Settings']) await expect(side.getByRole('link', { name: p, exact: true })).toBeVisible();
    await side.getByRole('link', { name: 'All Employees' }).click();
    await expect(admin).toHaveURL(/\/admin\/employees/);
    await settled(admin);
    await expect(side.getByRole('link', { name: 'All Employees' })).toHaveAttribute('aria-current', 'page');
    await shot(admin, '14-side-menu-admin');
    await admin.getByRole('button', { name: 'Toggle navigation drawer' }).click();
    await admin.waitForTimeout(400);
    await shot(admin, '15-side-menu-folded');
    await ctx.close();
  });

  for (const [name, width, height, scale] of [
    ['phone-small', 360, 740, 2],
    ['phone', 390, 844, 2],
    ['tablet', 820, 1180, 1],
    ['small-laptop', 1024, 700, 1],
    ['small-window', 1280, 700, 1], // on a desktop, so at normal size
    ['laptop-150', 1280, 593, 1.5],
    ['laptop-1366', 1366, 657, 1],
    ['laptop-125', 1536, 730, 1.25],
    ['desktop', 1920, 950, 1],
    ['wide', 2560, 1300, 1],
  ] as const) {
    test(`fits ${name} (${width}px)`, async ({ browser, baseURL }) => {
      const phone = width < 1000;
      const ctx = await browser.newContext({ baseURL, viewport: { width, height }, ...(name.startsWith('laptop') && { screen: { width, height } }), deviceScaleFactor: scale, hasTouch: phone, isMobile: phone });
      const page = await ctx.newPage();
      await login(page, s.email);
      await caption(page, `Screen ${width} × ${height}`);
      for (const [view, url] of [['home', '/dashboard'], ['board', `/projects/${s.project}`], ['backlog', `/projects/${s.project}?view=backlog`], ['tasks', '/my-tasks']] as const) {
        await page.goto(url);
        if (view === 'board') await expect(page.getByText('Onboard workout options (OWO)')).toBeVisible();
        if (view === 'backlog') await expect(page.getByRole('heading', { name: 'Backlog', level: 1 })).toBeVisible();
        await settled(page);
        await page.waitForTimeout(WATCHING ? 1500 : 300);
        await shot(page, `size-${name}-${view}`);
        await fits(page, `${view} on ${name}`);
      }
      await ctx.clearCookies();
      // The fullest bar there is: an admin with a running timer
      await page.route('**/my-timer', (r) =>
        r.fulfill({ json: { running: [{ task_id: 1, task_code: 'BG12345-10', title: 'Long running work', timer_started_at: new Date(Date.now() - 4_000_000).toISOString(), as_tester: false }], resumable: null, server_time: new Date().toISOString() } }),
      );
      await login(page, s.adminEmail);
      await expect(page.getByTestId('timer-chip')).toBeVisible();
      await fits(page, `admin bar on ${name}`);
      await page.getByTestId('top-nav').getByRole('button', { name: 'Admin', exact: true }).click();
      for (const tab of ['Admin pages', 'Masters']) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        await shot(page, `size-${name}-admin-${tab === 'Masters' ? 'masters' : 'pages'}`);
        await fits(page, `admin menu (${tab}) on ${name}`);
        const box = (await page.getByLabel('Search admin and masters').boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await ctx.close();
    });
  }
});
