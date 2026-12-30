import { expect, test } from '@playwright/test';
import { db, look, seedPeople, SLOW, type People } from './fixtures/attendance';

/** Industries without sub-industries, Nature of Business by Industry, company notes, and the Project Manager editing a project. */
test.describe.configure({ mode: 'serial' });
test.setTimeout(60_000 * SLOW);

let people: People;
const run = Date.now().toString(36);
const names = { admin: 'Fix Admin', manager: 'Fix Manager', emp: 'Fix Asha', emp2: 'Fix Ravi' };
const textile = `Textile ${run}`;
const pharma = `Pharma ${run}`;
let companyId = 0;
let projectId = 0;

test.beforeAll(async () => {
  test.setTimeout(90_000);
  people = await seedPeople('fixes', names);
  await db(async (c) => {
    const one = async (sql: string, p: unknown[] = []) => Object.values((await c.query(sql, p)).rows[0] ?? {})[0] as number;
    const type = (await one(`SELECT customer_type_id FROM customer_types LIMIT 1`)) ?? (await one(`INSERT INTO customer_types(name) VALUES('Prospect') RETURNING customer_type_id`));
    await one(`INSERT INTO industries(name) VALUES($1) RETURNING industry_id`, [textile]);
    const other = await one(`INSERT INTO industries(name) VALUES($1) RETURNING industry_id`, [pharma]);
    companyId = await one(
      `INSERT INTO companies(name,customer_type_id,industry_id,city,state,contact_person,mobile) VALUES($1,$2,$3,'Vapi','Gujarat','Meera',$4) RETURNING company_id`,
      [`Notes Mills ${run}`, type, other, `98${Math.floor(10000000 + Math.random() * 89999999)}`],
    );
    projectId = await one(
      `INSERT INTO projects(project_no,project_name,project_key,project_type,category,project_status,start_date,deadline,project_manager_id,created_by)
       VALUES($1,$2,$3,'client','Web','in_progress','2026-01-01','2027-12-31',$4,$4) RETURNING project_id`,
      [`FX-${run}`, `Fix project ${run}`, `F${String(Date.now()).slice(-7).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!)}`, people.id.manager],
    );
    await c.query(`INSERT INTO project_members(project_id,employee_id,role_in_project) VALUES($1,$2,'manager'),($1,$3,'member')`, [projectId, people.id.manager, people.id.emp]);
  });
});

test('Master Data: no sub-industries, and a Nature of Business gets an industry', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto('/admin/settings/industries');
  await expect(page.locator('table')).toBeVisible();
  await expect(page.getByText(/sub-industr/i)).toHaveCount(0);
  await look(page, 'fix-industries');
  await page.getByRole('button', { name: 'Add Industry' }).first().click();
  await expect(page.getByLabel(/Industry Name/)).toBeVisible();
  await expect(page.getByLabel(/Parent/)).toHaveCount(0);

  await page.goto('/admin/settings/nature-of-business');
  for (const [label, industry] of [[`Spinning ${run}`, textile], [`Common ${run}`, '']] as const) {
    await page.getByRole('button', { name: 'Add Nature of Business' }).first().click();
    await page.getByLabel(/Display Name/).fill(label);
    if (industry) await page.locator('#field-industry_id').selectOption({ label: industry });
    if (industry) await look(page, 'fix-nature-add');
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('#field-industry_id')).toHaveCount(0);
  }
  await page.getByPlaceholder(/Search nature/).fill(run);
  await expect(page.locator('tr', { hasText: `Spinning ${run}` })).toContainText(textile);
  await expect(page.locator('tr', { hasText: `Common ${run}` })).toContainText('All industries');
  await look(page, 'fix-nature-list');
  // The industry can be seen and changed later
  await page.locator('tr', { hasText: `Spinning ${run}` }).getByRole('button').last().click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(page.locator('#field-industry_id option:checked')).toHaveText(textile);
});

test('the company form offers the natures of the chosen industry', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto(`/sales/companies/${companyId}/edit`);
  const nature = page.locator('#company-nature_of_business');
  const industry = page.locator('#company-industry');
  await expect(page.locator('#company-name')).toHaveValue(/Notes Mills/);
  if (!(await nature.isVisible())) await page.locator('#company-section-business button').first().click();
  await expect(industry).toContainText(pharma);
  await nature.click();
  await expect(page.getByRole('option', { name: `Common ${run}` })).toBeVisible();
  await expect(page.getByRole('option', { name: `Spinning ${run}` })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await industry.click();
  await page.getByRole('option', { name: textile }).click();
  await nature.click();
  await page.getByRole('option', { name: `Spinning ${run}` }).click();
  await expect(nature).toContainText(`Spinning ${run}`);
  // Another industry: the nature no longer fits, so it is cleared
  await industry.click();
  await page.getByRole('option', { name: pharma }).click();
  await expect(nature).not.toContainText('Spinning');
});

test('a note is added on a company without a lead', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto(`/sales/companies/${companyId}`);
  await expect(page.getByText('No notes recorded yet')).toBeVisible();
  await page.getByRole('button', { name: 'Add Note', exact: true }).first().click();
  await expect(page.getByText('Add Company Note')).toBeVisible();
  await page.getByPlaceholder(/Record details/).fill('Owner prefers calls after 5');
  await look(page, 'fix-note-add');
  await page.locator('form').getByRole('button', { name: 'Add Note' }).click();
  await expect(page.getByText('Owner prefers calls after 5')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notes (1)' })).toBeVisible();
  await page.getByTitle('Pin note to top').click();
  await expect(page.getByText('Pinned', { exact: true })).toBeVisible();
  await page.getByRole('heading', { name: 'Notes (1)' }).scrollIntoViewIfNeeded();
  await look(page, 'fix-note-list');
});

test('the Project Manager edits the project; a member cannot', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto(`/projects/${projectId}`);
  await page.getByRole('button', { name: 'Project actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit project' }).click();
  await expect(page.getByLabel(/Project lead/)).toBeDisabled();
  await expect(page.locator('#project-status')).toBeDisabled();
  await page.locator('#project-name').fill(`Renamed ${run}`);
  await page.locator('#project-desc').fill('New scope from the manager');
  await page.locator('#project-end').fill('2028-03-31');
  await look(page, 'fix-project-edit');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#project-name')).toHaveCount(0);
  await expect(page.getByText(`Renamed ${run}`).first()).toBeVisible();
  const saved = await db(async (c) => (await c.query(`SELECT project_name, description, project_manager_id, project_status::text AS s FROM projects WHERE project_id=$1`, [projectId])).rows[0]);
  expect(saved).toMatchObject({ project_name: `Renamed ${run}`, description: 'New scope from the manager', project_manager_id: people.id.manager, s: 'in_progress' });

  await people.login(page, 'emp');
  await page.goto(`/projects/${projectId}`);
  await page.getByRole('button', { name: 'Project actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Project summary' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Edit project' })).toHaveCount(0);
});
