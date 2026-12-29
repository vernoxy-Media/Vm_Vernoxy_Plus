import { test, expect, type Page } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { SLOW, db, seedPeople, type People } from './fixtures/attendance';

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../logs/bug-shots');
let people: People;
let project = 0;
let bug = 0;
const ts = Date.now();

test.describe.configure({ mode: 'serial', timeout: 90_000 * SLOW });

test.beforeAll(async () => {
  people = await seedPeople('bugui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
  const { manager, emp, emp2 } = people.id;
  await db(async (c) => {
    const one = async (sql: string, p: unknown[]) => (await c.query(sql, p)).rows[0];
    project = (await one(
      `INSERT INTO projects(project_no,project_name,project_type,category,project_status,start_date,deadline,project_manager_id,created_by)
       VALUES($1,'Bug timer project','Fixed Price','Web','in_progress','2026-01-01','2027-12-01',$2,$2) RETURNING project_id`, [`PRJ-BUI-${String(ts).slice(-6)}`, manager])).project_id;
    await c.query(`INSERT INTO project_members(project_id,employee_id,role_in_project,created_by) VALUES($1,$2,'developer',$4),($1,$3,'qa',$4)`, [project, emp, emp2, manager]);
    bug = (await one(
      `INSERT INTO project_bugs(bug_code,project_id,title,description,steps_to_reproduce,expected_result,actual_result,assigned_to,reported_by,bug_type,status)
       VALUES($1,$2,'Login button does nothing on phones','It stays grey.','Open on a phone','Signs in','Nothing happens',$3,$4,'functional','ready_for_dev') RETURNING bug_id`, [`BUI-${String(ts).slice(-7)}`, project, emp, emp2])).bug_id;
  });
});

// The header exists twice, for phones and for larger screens; one of them shows
const chip = (page: Page) => page.getByTestId('timer-chip').filter({ visible: true });
const openBug = async (page: Page) => {
  await page.goto(`/projects/${project}?bug=${bug}`);
  const dialog = page.getByRole('dialog', { name: 'Bug details' });
  await expect(dialog.getByRole('heading', { name: 'Login button does nothing on phones' })).toBeVisible({ timeout: 25_000 });
  return dialog;
};
const saved = () => db(async (c) => (await c.query(`SELECT status,is_timer_running,on_hold_reason,total_time_minutes FROM project_bugs WHERE bug_id=$1`, [bug])).rows[0]);
const fits = async (page: Page, name: string) => {
  for (const [size, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } })) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(300);
    const cut = await page.getByRole('dialog', { name: 'Bug details' }).evaluate((d) => [...d.querySelectorAll('button,input,select,textarea')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => e.textContent || e.id));
    expect(cut, `${name} on ${size}`).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${size}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
};

test('the assignee starts, pauses from the bug and the top bar, and resumes', async ({ page }) => {
  await people.login(page, 'emp');
  const bugPanel = await openBug(page);
  await bugPanel.getByRole('button', { name: 'Start development' }).click();
  await expect(bugPanel.getByText('Running', { exact: true })).toBeVisible();
  await expect(chip(page)).toBeVisible();
  await fits(page, 'running');

  await bugPanel.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(bugPanel.getByText('No time is counted until somebody resumes.')).toBeVisible();
  await expect(chip(page)).toHaveCount(0);
  expect(await saved()).toMatchObject({ status: 'dev_in_progress', is_timer_running: false });
  await fits(page, 'paused');

  await bugPanel.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(bugPanel.getByText('Running', { exact: true })).toBeVisible();
  await page.goto('/my-tasks?tab=bugs'); // the open project covers the top bar
  await expect(page.getByRole('row', { name: /Login button does nothing/ }).getByText('Running', { exact: true })).toBeVisible({ timeout: 25_000 });
  await chip(page).getByRole('button', { name: /^Pause/ }).click();
  await expect(chip(page)).toHaveCount(0);
  expect((await saved()).is_timer_running).toBe(false);

  await page.reload();
  await expect(page.getByRole('row', { name: /Login button does nothing/ }).getByText('Paused', { exact: true })).toBeVisible({ timeout: 25_000 });
  await page.screenshot({ path: path.join(SHOTS, 'my-bugs.png') });
});

test('on hold with a reason, off hold, log work, change it, and history', async ({ page }) => {
  await people.login(page, 'emp');
  const p = await openBug(page);
  await p.getByRole('button', { name: 'On hold' }).click();
  await expect(p.getByRole('button', { name: 'Put on hold' })).toBeDisabled();
  await p.getByLabel('Why is this bug on hold?').fill('Waiting for the test phone');
  await fits(page, 'hold-form');
  await p.getByRole('button', { name: 'Put on hold' }).click();
  await expect(p.getByText('Waiting for the test phone').first()).toBeVisible();
  await expect(p.getByRole('button', { name: 'Send to QA' })).toHaveCount(0);
  expect((await saved()).on_hold_reason).toBe('Waiting for the test phone');
  await fits(page, 'on-hold');
  await p.getByRole('button', { name: 'Take off hold' }).click();
  await expect(p.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();

  await p.getByRole('tab', { name: /Work log/ }).click();
  await p.getByRole('button', { name: 'Log work' }).click();
  await p.getByLabel('Time spent').fill('nonsense');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(p.getByRole('alert')).toBeVisible();
  await p.getByLabel('Time spent').fill('1h 30m');
  await p.getByLabel('Work description').fill('Tried three phones');
  await p.getByLabel('Work description').scrollIntoViewIfNeeded();
  await fits(page, 'log-form');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(p.getByText('Tried three phones')).toBeVisible();
  await p.getByRole('button', { name: 'Edit' }).click();
  await expect(p.getByLabel('Time spent')).toHaveValue('1h 30m');
  await p.getByLabel('Time spent').fill('45m');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(p.getByText('45m', { exact: true })).toBeVisible();
  const total = (await saved()).total_time_minutes;
  expect(total).toBeGreaterThanOrEqual(45);
  expect(total).toBeLessThanOrEqual(48);
  await fits(page, 'work-log');

  await p.getByRole('tab', { name: /History/ }).click();
  await expect(p.getByText('put the bug on hold')).toBeVisible();
  await expect(p.getByText('paused the timer').first()).toBeVisible();
  await p.getByText('put the bug on hold').scrollIntoViewIfNeeded();
  await fits(page, 'history');
});

test('the reporter cannot stop the developer, and can pause their own testing', async ({ page }) => {
  await people.login(page, 'emp2');
  let p = await openBug(page);
  await expect(p.getByText('Waiting for Tara Iyer')).toBeVisible();
  await expect(p.getByRole('button', { name: 'Resume', exact: true })).toBeDisabled();
  await db((c) => c.query(`UPDATE project_bugs SET status='ready_for_qa' WHERE bug_id=$1`, [bug]));
  p = await openBug(page);
  await p.getByRole('button', { name: 'Start QA testing' }).click();
  await p.getByRole('button', { name: 'Pause', exact: true }).click();
  await p.getByRole('button', { name: 'Resume', exact: true }).click();
  await p.getByRole('button', { name: 'QA passed' }).click();
  await expect(p.getByText('This bug is closed.')).toBeVisible();
  await expect(p.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0);
  expect(await saved()).toMatchObject({ status: 'done', is_timer_running: false });
});
