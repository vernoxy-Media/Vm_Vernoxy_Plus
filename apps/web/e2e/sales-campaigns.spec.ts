import { expect, test, type Page } from '@playwright/test';
import { db, look, seedPeople, SIZES, SLOW, type People } from './fixtures/attendance';

/** Campaign Management: the Admin gives the right, a project manager runs a campaign, a Sales employee works it. */
test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000 * SLOW);

let people: People;
const run = Date.now().toString(36);
const campaign = `Vapi outreach ${run}`;
const names = { admin: 'Camp Admin', manager: 'Camp Manager', emp: 'Camp Asha', emp2: 'Camp Ravi' };
const companies = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((n) => `${n} Industries ${run}`);
let url = '';

const row = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
const panel = (page: Page) => page.getByTestId('company-panel');
const overview = (page: Page, label: string) => page.getByLabel(label).first();

test.beforeAll(async () => {
  test.setTimeout(90_000);
  people = await seedPeople('campaign', names);
  await db(async (c) => {
    const id = async (find: string, make: string) => Object.values((await c.query(find)).rows[0] ?? (await c.query(make)).rows[0])[0];
    const sales = await id(`SELECT dep_id FROM departments WHERE name='Sales' AND deleted_at IS NULL`, `INSERT INTO departments(name,is_active) VALUES('Sales',true) RETURNING dep_id`);
    await c.query(`UPDATE employees SET dep_id=$1, role_id=NULL WHERE emp_id = ANY($2)`, [sales, [people.id.emp, people.id.emp2]]);
    const type = await id(`SELECT customer_type_id FROM customer_types LIMIT 1`, `INSERT INTO customer_types(name) VALUES('Prospect') RETURNING customer_type_id`);
    const industry = await id(`SELECT industry_id FROM industries LIMIT 1`, `INSERT INTO industries(name) VALUES('Unclassified') RETURNING industry_id`);
    for (const [i, name] of companies.entries()) {
      await c.query(`INSERT INTO companies(name,customer_type_id,industry_id,city,state,contact_person,mobile) VALUES($1,$2,$3,'Vapi','Gujarat',$4,$5)`, [name, type, industry, `Person ${i + 1}`, `98${Math.floor(10000000 + Math.random() * 89999999)}`]);
    }
    await c.query(`INSERT INTO sales_user_rights(emp_id) VALUES($1) ON CONFLICT DO NOTHING`, [people.id.manager]);
    await c.query(
      `INSERT INTO projects(project_no,project_name,project_key,project_type,category,project_status,start_date,deadline,project_manager_id,created_by)
       VALUES($1,$2,$3,'Fixed Price','Web','in_progress','2026-01-01','2027-12-31',$4,$4)`,
      [`CP-${run}`, `Campaign PM ${run}`, `C${String(Date.now()).slice(-7).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!)}`, people.id.manager],
    );
  });
});

test('the Admin lets a project manager run campaigns', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/campaigns');
  await expect(page.getByRole('heading', { name: "You can't open this page" })).toBeVisible();

  await people.login(page, 'admin');
  await page.goto('/sales/rights');
  await page.getByPlaceholder(/Search by name/).fill(names.manager);
  await expect(page.getByText('Project Manager', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Sales team only').first()).toBeVisible();
  await page.locator('table').getByLabel(`Toggle campaign rights for ${names.manager}`).click();
  await expect(page.getByText(`Permissions updated for ${names.manager}.`)).toBeVisible();
  await look(page, 'campaign-rights');
});

test('the manager creates a campaign, adds companies and shares them', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/companies');
  await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
  await page.goto('/sales/campaigns');
  await expect(page.getByText('No campaigns yet')).toBeVisible();
  await look(page, 'campaign-list-empty');

  await page.getByRole('link', { name: 'New campaign' }).click();
  await page.getByRole('button', { name: 'Calling' }).click();
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(page.getByText('Choose at least one channel.')).toBeVisible();
  await page.getByLabel(/Campaign Name/).fill(campaign);
  for (const c of ['Meeting', 'Calling', 'Email']) await page.getByRole('button', { name: c, exact: true }).click();
  await page.getByLabel('Target City').fill('Vapi');
  await page.getByLabel('Target Country').fill('India');
  await look(page, 'campaign-form');
  await page.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(page.getByRole('heading', { name: campaign })).toBeVisible();
  await expect(page).toHaveURL(/\/sales\/campaigns\/\d+$/);
  url = new URL(page.url()).pathname;

  await page.getByRole('tab', { name: 'Add companies' }).click();
  await page.getByLabel('Company name').fill(run);
  await expect(page.getByText('4 companies match')).toBeVisible();
  await look(page, 'campaign-add');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: /Add all 4/ }).click();
  await expect(page.getByText('4 companies added.')).toBeVisible();

  await page.getByRole('tab', { name: 'Assign & targets' }).click();
  for (const n of [names.emp, names.emp2]) await page.getByLabel(`Share with ${n}`).check();
  await page.getByLabel(`Daily Calls target of ${names.emp}`).fill('5');
  await page.getByLabel(`Daily Meetings target of ${names.emp}`).fill('1');
  await expect(page.getByLabel(`Daily WhatsApp target of ${names.emp}`)).toHaveCount(0);
  await look(page, 'campaign-assign');
  await page.getByRole('button', { name: /Save targets/ }).click();
  await expect(page.getByText('Daily targets saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Share 4 between 2' }).click();
  await expect(page.getByText('4 companies shared equally.')).toBeVisible();

  await page.getByRole('tab', { name: 'Companies', exact: true }).click();
  await expect(row(page, companies[0])).toBeVisible();
  await look(page, 'campaign-companies');
});

test('a Sales employee calls, plans a meeting and closes it from the company panel', async ({ page }) => {
  await people.login(page, 'emp');
  await page.goto('/sales/campaigns');
  await expect(page.getByRole('heading', { name: 'Calls today' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New campaign' })).toHaveCount(0);
  await page.getByRole('link', { name: new RegExp(campaign) }).click();
  await expect(page.getByRole('tab', { name: 'Assign & targets' })).toHaveCount(0);
  await expect(page.getByText('Showing 1 to 2 of 2 results')).toBeVisible();

  await page.locator('tbody tr').first().getByRole('button').first().click();
  await expect(panel(page).getByText('Nothing has happened yet', { exact: false }).or(panel(page).getByText('Assigned', { exact: false }).first()).first()).toBeVisible();
  await expect(page).toHaveURL(/company=\d+/);

  await panel(page).getByRole('button', { name: 'Log call' }).click();
  await page.getByLabel(/^Result/).selectOption('Interested');
  await page.getByLabel(/What was discussed/).fill('Liked the ERP, wants a demo');
  await page.getByLabel('Minutes').fill('3');
  await page.getByRole('button', { name: 'Save call' }).click();
  await expect(panel(page).getByText('Liked the ERP, wants a demo (3 min 0 sec)')).toBeVisible();

  await panel(page).getByRole('button', { name: 'Follow-up', exact: true }).click();
  await page.getByLabel('Note').fill('Send the brochure');
  // Escape closes the form only, not the company under it
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Save follow-up' })).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Follow-up', exact: true }).click();
  await page.getByRole('button', { name: 'Save follow-up' }).click();
  await expect(panel(page).getByRole('button', { name: 'Mark done' })).toBeVisible();

  await panel(page).getByRole('button', { name: 'Schedule meeting' }).click();
  await page.getByRole('button', { name: 'Offline' }).click();
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Schedule meeting' }).click();
  await expect(page.getByText('Enter where the meeting is.')).toBeVisible();
  await page.getByLabel(/^Location/).fill('GIDC Vapi');
  await look(page, 'campaign-meeting-form');
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Schedule meeting' }).click();
  const meetings = panel(page).getByRole('region', { name: 'Meetings' });
  await expect(meetings.getByText('GIDC Vapi').first()).toBeVisible();
  await look(page, 'campaign-panel');
  for (const width of [360, 1024, 1366]) {
    await page.setViewportSize({ width, height: 740 });
    const extra = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="company-panel"] .overflow-y-auto')!;
      return Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    expect(extra, `the panel fits a ${width}px screen`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(SIZES.desktop);

  await page.goto('/sales/campaigns');
  await expect(page.getByRole('region', { name: 'My meetings' }).getByText('GIDC Vapi').first()).toBeVisible();
  await look(page, 'campaign-my-work');
  await page.getByRole('button', { name: 'Complete' }).click();
  await page.getByRole('button', { name: 'Mark as completed' }).click();
  await expect(page.getByText('Please fill this field.')).toBeVisible();
  await page.getByLabel(/What came out/).fill('Asked for a quotation');
  await page.getByRole('button', { name: 'Mark as completed' }).click();
  await expect(page.getByText('No open meetings.')).toBeVisible();

  await page.goto(url);
  await look(page, 'campaign-employee-companies');
  await page.goto('/sales/campaigns?tab=report');
  await expect(page.getByRole('cell', { name: names.emp, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: names.emp2, exact: true })).toHaveCount(0);
});

test('the manager follows the work, reassigns a company and pauses the campaign', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/campaigns');
  await page.getByRole('main').getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Channel').selectOption('WhatsApp');
  await expect(page.getByText('No campaigns match')).toBeVisible();
  await page.getByLabel('Channel').selectOption('Email');
  await expect(page.locator('table').getByText('1 of 4 called')).toBeVisible();
  await look(page, 'campaign-list');

  await page.goto(url);
  await expect(overview(page, 'Team today').getByText('1 / 5')).toBeVisible();
  await look(page, 'campaign-overview');
  await page.getByRole('tab', { name: 'Meetings' }).click();
  await expect(page.getByText('Asked for a quotation')).toBeVisible();
  await look(page, 'campaign-meetings');
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('Liked the ERP', { exact: false })).toBeVisible();
  await look(page, 'campaign-activity');
  await page.setViewportSize(SIZES.phone);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Activity' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(SIZES.desktop);

  await page.getByLabel('Kind of activity').selectOption('Call');
  await page.locator('ol li').first().getByRole('button').click();
  await expect(panel(page).getByRole('link', { name: 'Open the company record' })).toHaveCount(0);
  await panel(page).getByLabel('Assigned to').selectOption({ label: names.emp2 });
  await expect(panel(page).getByText(`Reassigned from ${names.emp} to ${names.emp2}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.goto('/sales/campaigns?tab=report');
  await expect(page.getByRole('cell', { name: names.emp2, exact: true })).toBeVisible();
  await look(page, 'campaign-report');
});
