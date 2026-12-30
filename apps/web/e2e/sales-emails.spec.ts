import { expect, test, type Page } from '@playwright/test';
import { db, look, seedPeople, SIZES, SLOW, type People } from './fixtures/attendance';

/**
 * Campaign emails: a manager writes a template, an employee connects a mailbox and sends from the company panel.
 * Needs the test mail server: node apps/api/test/helpers/fake-smtp.cjs 2526, and the API started with MAILBOX_SMTP_HOST=127.0.0.1,
 * MAILBOX_SMTP_PORT=2526, MAILBOX_IMAP_HOST= (empty) and any MAILBOX_SECRET.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000 * SLOW);

let people: People;
const run = Date.now().toString(36);
const names = { admin: 'Mail Admin', manager: 'Mail Manager', emp: 'Mail Asha', emp2: 'Mail Ravi' };
const company = `Mail Industries ${run}`;
const template = `ERP introduction ${run}`;
const doc = `ERP brochure ${run}`;
let url = '';
const panel = (page: Page) => page.getByTestId('company-panel');

test.beforeAll(async () => {
  test.setTimeout(90_000);
  people = await seedPeople('emails', names);
  await db(async (c) => {
    const one = async (text: string, values: unknown[] = []) => Object.values((await c.query(text, values)).rows[0])[0] as number;
    const sales = await one(`SELECT dep_id FROM departments WHERE name='Sales' AND deleted_at IS NULL`);
    await c.query(`UPDATE employees SET dep_id=$1, role_id=NULL WHERE emp_id=$2`, [sales, people.id.emp]);
    await c.query(`INSERT INTO sales_user_rights(emp_id,can_manage_campaigns) VALUES($1,true) ON CONFLICT (emp_id) DO UPDATE SET can_manage_campaigns=true`, [people.id.manager]);
    await c.query(`UPDATE employee_mailboxes SET status='Disconnected', secret_enc=NULL WHERE emp_id = ANY($1)`, [Object.values(people.id)]);
    const companyId = await one(`INSERT INTO companies(name,customer_type_id,industry_id,city,mobile) VALUES($1,(SELECT min(customer_type_id) FROM customer_types),(SELECT min(industry_id) FROM industries),'Vapi',$2) RETURNING company_id`, [company, `98${Math.floor(10000000 + Math.random() * 89999999)}`]);
    const person = await one(`INSERT INTO persons(name,email,mobile) VALUES('Kiran Shah','kiran@client.in',$1) RETURNING person_id`, [`97${Math.floor(10000000 + Math.random() * 89999999)}`]);
    await c.query(`INSERT INTO company_persons(company_id,person_id,is_primary,designation) VALUES($1,$2,true,'Owner')`, [companyId, person]);
    const campaign = await one(`INSERT INTO crm_campaigns(name,campaign_type,start_date,end_date,status,created_by,manager_id) VALUES($1,'Calling + Email','2026-01-01','2027-12-31','Active',$2,$2) RETURNING campaign_id`, [`Mail campaign ${run}`, people.id.manager]);
    const row = await one(`INSERT INTO crm_campaign_companies(campaign_id,company_id,assigned_to) VALUES($1,$2,$3) RETURNING campaign_company_id`, [campaign, companyId, people.id.emp]);
    await c.query(`INSERT INTO crm_campaign_targets(campaign_id,emp_id,daily_email_target) VALUES($1,$2,5)`, [campaign, people.id.emp]);
    url = `/sales/campaigns/${campaign}?company=${row}`;
  });
});

test('a manager writes a template with fields and an attachment', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/documents');
  await page.getByRole('button', { name: 'Upload documents' }).first().click();
  await page.getByTestId('document-file-input').setInputFiles({ name: 'erp.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nerp') });
  await page.getByRole('dialog').getByLabel(/^Name/).fill(doc);
  await page.getByRole('dialog').getByLabel(/^Category/).selectOption({ label: 'Brochure' });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('1 document uploaded.')).toBeVisible();

  await page.goto('/sales/campaigns?tab=templates');
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('Please fill this field.')).toHaveCount(4);
  await page.getByLabel(/^Template name/).fill(template);
  await page.getByRole('dialog').getByLabel(/^Category/).selectOption('Introduction');
  await page.getByLabel(/^Subject/).fill('ERP for');
  await page.getByLabel('Insert field in subject').selectOption({ label: 'Company name' });
  const text = page.getByRole('textbox', { name: 'Message' });
  await text.click();
  await page.keyboard.type('Dear ');
  await page.getByLabel('Insert field', { exact: true }).selectOption({ label: 'Contact person name' });
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('We make ERP software. ');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByLabel('Link address').fill('vernoxy.com');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByLabel('Insert field', { exact: true }).selectOption({ label: 'Company website' });
  await page.getByRole('button', { name: 'Add from Document Catalogue' }).click();
  await page.getByLabel('Search the catalogue').fill(run);
  await page.getByRole('checkbox', { name: doc }).check();
  await look(page, 'emails-picker');
  await page.keyboard.press('Escape'); // closes only the picker
  await expect(page.getByRole('heading', { name: 'New template' })).toBeVisible();
  await page.getByRole('button', { name: 'Add from Document Catalogue' }).click();
  await page.getByLabel('Search the catalogue').fill(run);
  await page.getByRole('checkbox', { name: doc }).check();
  await page.getByRole('button', { name: 'Attach (1)' }).click();
  await look(page, 'emails-template');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('template-preview').getByText('Dear Ravi Patel')).toBeVisible();
  await expect(page.getByTestId('template-preview').getByRole('link', { name: 'vernoxy.com', exact: true })).toHaveAttribute('href', 'https://vernoxy.com');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByRole('button', { name: `Edit ${template}` })).toBeVisible();
  await look(page, 'emails-templates');
});

test('an employee connects the mailbox and sends an email', async ({ page }) => {
  await people.login(page, 'emp');
  await page.goto(url);
  await panel(page).getByRole('button', { name: 'Send email' }).click();
  await page.getByRole('link', { name: 'Open email account' }).click();
  await page.getByLabel('Email address').fill('asha@vernoxy.com');
  await page.getByLabel('Mailbox password').fill('wrong');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/did not accept this email and password/)).toBeVisible();
  await look(page, 'emails-connect');
  await page.getByLabel('Mailbox password').fill('right-password');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('asha@vernoxy.com is connected.')).toBeVisible();
  await look(page, 'emails-connected');

  await page.goto(url);
  await panel(page).getByRole('button', { name: 'Send email' }).click();
  await expect(page.getByLabel(/^To \*/)).toHaveValue('kiran@client.in');
  await page.getByLabel('Template', { exact: true }).selectOption({ label: template });
  await expect(page.getByLabel(/^Subject/)).toHaveValue(`ERP for ${company}`);
  const text = page.getByRole('textbox', { name: 'Message' });
  await expect(text).toContainText('Dear Kiran Shah');
  await expect(page.getByText(/There is no value for Company Website/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send email' }).last()).toBeDisabled();
  await look(page, 'emails-compose');
  await text.getByText('{{CompanyWebsite}}').click({ clickCount: 3 });
  await page.keyboard.type('Can we meet this week?');

  await page.getByLabel(/^To \*/).fill('refused@client.in');
  await page.getByRole('button', { name: 'Send email' }).last().click();
  await expect(page.getByText(/Not sent\..*no such mailbox/)).toBeVisible();
  await page.getByLabel(/^To \*/).fill('kiran@client.in');
  await page.getByRole('button', { name: 'Send email' }).last().click();
  await expect(panel(page).getByText('Email sent to kiran@client.in.')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'View email' })).toHaveCount(2);
  await look(page, 'emails-history');
  await panel(page).getByRole('button', { name: 'View email' }).first().click();
  await expect(page.getByTestId('email-text')).toContainText('Can we meet this week?');
  await expect(page.getByText(/erp\.pdf · version 1/)).toBeVisible();
  await look(page, 'emails-view');

  await page.setViewportSize(SIZES.phone);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto(url.split('?')[0] + '?tab=overview');
  await expect(page.getByText('1 of 5')).toBeVisible(); // the failed one does not count
});
