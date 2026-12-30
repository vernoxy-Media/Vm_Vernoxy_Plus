import { test, expect } from '@playwright/test';
import { SLOW, db, look, seedPeople, type People } from './fixtures/attendance';

const ts = Date.now();
let people: People;
let project = 0;

test.describe.configure({ mode: 'serial', timeout: 90_000 * SLOW });
test.use({ actionTimeout: 15_000 * SLOW });

test.beforeAll(async () => {
  people = await seedPeople('asfui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
  const { manager, emp, emp2 } = people.id;
  await db(async (c) => {
    project = (await c.query(
      `INSERT INTO projects(project_no,project_name,project_type,category,project_status,start_date,deadline,project_manager_id,created_by)
       VALUES($1,'Assignee filter project','Fixed Price','Web','in_progress','2026-01-01','2027-12-01',$2,$2) RETURNING project_id`, [`PRJ-ASF-${String(ts).slice(-6)}`, manager])).rows[0].project_id;
    await c.query(`INSERT INTO project_members(project_id,employee_id,role_in_project,created_by) VALUES($1,$2,'developer',$4),($1,$3,'qa',$4)`, [project, emp, emp2, manager]);
    for (const [i, title, who] of [[1, 'Tara builds login', emp], [2, 'Tara builds signup', emp], [3, 'Omkar tests login', emp2]] as const) {
      await c.query('BEGIN');
      const id = (await c.query(
        `INSERT INTO tasks(task_code,title,priority,stage,project_id,allocated_minutes,created_by,source) VALUES($1,$2,'medium','assigned',$3,60,$4,'project') RETURNING task_id`,
        [`ASF${String(ts).slice(-6)}-${i}`, title, project, manager])).rows[0].task_id;
      await c.query(`INSERT INTO task_assignees(task_id,employee_id,created_by) VALUES($1,$2,$3)`, [id, who, manager]);
      await c.query('COMMIT');
    }
  });
});

test('the project manager filters the board by the person the work is assigned to', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto(`/projects/${project}`);
  const all = ['Tara builds login', 'Tara builds signup', 'Omkar tests login'];
  for (const t of all) await expect(page.getByText(t).first()).toBeVisible({ timeout: 25_000 });

  const filter = page.getByRole('group', { name: 'Filter by assignee' });
  await filter.getByRole('button', { name: /^Assignee/ }).click();
  await expect(page.getByRole('option', { name: /Tara Iyer/ })).toContainText('2');
  await expect(page.getByRole('option', { name: /Omkar Jain/ })).toContainText('1');
  await look(page, 'assignee-open');
  // The list opens inside the screen on a phone, with the number of issues in view
  await page.setViewportSize({ width: 390, height: 844 });
  const list = (await page.getByRole('listbox', { name: 'Assignee' }).boundingBox())!;
  expect(list.x).toBeGreaterThanOrEqual(0);
  expect(list.x + list.width).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel('Search people').fill('tara');
  await expect(page.getByRole('listbox', { name: 'Assignee' }).getByRole('option')).toHaveCount(1);
  await page.getByRole('option', { name: /Tara Iyer/ }).click();
  await expect(page.getByText('Omkar tests login')).toHaveCount(0);
  await expect(page.getByText('Tara builds login').first()).toBeVisible();
  await expect(page.getByText('Tara builds signup').first()).toBeVisible();
  await look(page, 'assignee-picked');

  await page.getByRole('button', { name: "Show everyone's issues" }).click();
  await expect(page.getByText('Omkar tests login').first()).toBeVisible();
  await filter.getByRole('button', { name: /^Omkar Jain/ }).click();
  await expect(page.getByText('Tara builds login')).toHaveCount(0);
});
