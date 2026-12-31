import { expect, test, type Page } from '@playwright/test';
import { db, look, seedPeople, SIZES, SLOW, type People } from './fixtures/attendance';

/**
 * Campaign WhatsApp: the Admin connects the number, a manager has a template approved, an employee sends it, and the customer answers.
 * Needs the test copy of WhatsApp: node apps/api/test/helpers/fake-whatsapp.cjs 2527 <API>/api/v1/whatsapp/webhook, and the API
 * started with WHATSAPP_API_URL=http://127.0.0.1:2527 and any MAILBOX_SECRET.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000 * SLOW);

const FAKE = 'http://127.0.0.1:2527';
const PHONE = '1065403522', WABA = '2159012345', APP = '7788990011';
let people: People;
const run = Date.now().toString(36);
const names = { admin: 'Chat Admin', manager: 'Chat Manager', emp: 'Chat Asha', emp2: 'Chat Ravi' };
const company = `Chat Industries ${run}`;
const template = `Brochure hello ${run}`;
const doc = `Chat brochure ${run}`;
const mobile = `98${Math.floor(10000 + Math.random() * 89999)}777`;
let url = '';
const panel = (page: Page) => page.getByTestId('company-panel');
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** Lets the fake WhatsApp send a signed update to the app. */
async function update(value: object) {
  const body = { object: 'whatsapp_business_account', entry: [{ id: WABA, changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: PHONE }, ...value } }] }] };
  const r = await fetch(`${FAKE}/_webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  expect((await r.json()).status).toBe(200);
}

test.beforeAll(async () => {
  test.setTimeout(90_000);
  people = await seedPeople('whatsapp', names);
  await db(async (c) => {
    const one = async (text: string, values: unknown[] = []) => Object.values((await c.query(text, values)).rows[0])[0] as number;
    const sales = await one(`SELECT dep_id FROM departments WHERE name='Sales' AND deleted_at IS NULL`);
    await c.query(`UPDATE employees SET dep_id=$1, role_id=NULL WHERE emp_id=$2`, [sales, people.id.emp]);
    await c.query(`INSERT INTO sales_user_rights(emp_id,can_manage_campaigns) VALUES($1,true) ON CONFLICT (emp_id) DO UPDATE SET can_manage_campaigns=true`, [people.id.manager]);
    await c.query(`UPDATE sales_whatsapp_account SET status='Disconnected', token_enc=NULL, app_secret_enc=NULL, last_webhook_at=NULL`);
    const companyId = await one(`INSERT INTO companies(name,customer_type_id,industry_id,city,mobile) VALUES($1,(SELECT min(customer_type_id) FROM customer_types),(SELECT min(industry_id) FROM industries),'Vapi',$2) RETURNING company_id`, [company, `98${Math.floor(10000000 + Math.random() * 89999999)}`]);
    const person = await one(`INSERT INTO persons(name,email,mobile) VALUES('Kiran Shah','kiran@client.in',$1) RETURNING person_id`, [mobile]);
    await c.query(`INSERT INTO company_persons(company_id,person_id,is_primary,designation) VALUES($1,$2,true,'Owner')`, [companyId, person]);
    const campaign = await one(`INSERT INTO crm_campaigns(name,campaign_type,start_date,end_date,status,created_by,manager_id) VALUES($1,'Calling + WhatsApp','2026-01-01','2027-12-31','Active',$2,$2) RETURNING campaign_id`, [`Chat campaign ${run}`, people.id.manager]);
    const row = await one(`INSERT INTO crm_campaign_companies(campaign_id,company_id,assigned_to) VALUES($1,$2,$3) RETURNING campaign_company_id`, [campaign, companyId, people.id.emp]);
    await c.query(`INSERT INTO crm_campaign_targets(campaign_id,emp_id,daily_whatsapp_target) VALUES($1,$2,5)`, [campaign, people.id.emp]);
    url = `/sales/campaigns/${campaign}?company=${row}`;
  });
});

test('the Admin connects the number', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto('/admin/settings/whatsapp-business');
  // The IDs of an earlier connection stay filled in
  for (const id of ['Phone number ID', 'WhatsApp Business account ID', 'App ID']) await page.getByLabel(id, { exact: true }).fill('');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Please fill this field.')).toHaveCount(5);
  await page.getByLabel('Phone number ID').fill(PHONE);
  await page.getByLabel('WhatsApp Business account ID').fill(WABA);
  await page.getByLabel('App ID', { exact: true }).fill(APP);
  await page.getByLabel('App secret', { exact: true }).fill('bad');
  await page.getByLabel('Access token', { exact: true }).fill('good-token');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Meta does not accept this App ID with this app secret.')).toBeVisible();
  await look(page, 'whatsapp-connect');
  await page.getByLabel('App secret', { exact: true }).fill('good-secret');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('+91 90000 11111')).toBeVisible();
  await expect(page.getByText('/api/v1/whatsapp/webhook')).toBeVisible();
  await look(page, 'whatsapp-connected');
  await page.setViewportSize(SIZES.phone);
  await fits(page);
});

test('a manager writes a template and has it approved', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/documents');
  await page.getByRole('button', { name: 'Upload documents' }).first().click();
  await page.getByTestId('document-file-input').setInputFiles({ name: 'chat.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nchat') });
  await page.getByRole('dialog').getByLabel(/^Name/).fill(doc);
  await page.getByRole('dialog').getByLabel(/^Category/).selectOption({ label: 'Brochure' });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('1 document uploaded.')).toBeVisible();

  await page.goto('/sales/campaigns?tab=whatsapp-templates');
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByLabel(/^Template name/).fill(template);
  await page.getByRole('dialog').getByLabel(/^Category/).selectOption('Introduction');
  await page.getByLabel(/^Message/).fill('');
  await page.getByLabel('Insert field').selectOption({ label: 'Company name' });
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText(/does not accept a text that starts or ends with a field/)).toBeVisible();
  const text = page.getByLabel(/^Message/);
  await text.fill('Dear ');
  await page.getByLabel('Insert field').selectOption({ label: 'Contact person name' });
  await expect(text).toHaveValue('Dear {{ContactPersonName}}');
  await expect(text).toBeFocused();
  await page.keyboard.type(', this is our *ERP brochure* for ');
  await page.getByLabel('Insert field').selectOption({ label: 'Company website' });
  await expect(text).toBeFocused();
  await page.keyboard.type('.\nReply STOP to get no more messages.');
  await page.getByRole('button', { name: 'Add from Document Catalogue' }).click();
  await page.getByLabel('Search the catalogue').fill(run);
  await page.getByRole('checkbox', { name: doc }).check();
  await page.getByRole('button', { name: 'Attach (1)' }).click();
  await expect(page.getByTestId('whatsapp-preview').getByText('ERP brochure', { exact: true })).toBeVisible();
  await expect(text).toHaveValue('Dear {{ContactPersonName}}, this is our *ERP brochure* for {{CompanyWebsite}}.\nReply STOP to get no more messages.');
  await look(page, 'whatsapp-template');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: template, exact: true }).click();
  await expect(page.getByText(/Meta is checking this template/)).toBeVisible();
  await page.getByRole('button', { name: 'Check status' }).click();
  await expect(page.getByText(/Meta is checking this template/)).toHaveCount(0);
  await expect(page.getByText('Not sent yet.')).toBeVisible();
  await look(page, 'whatsapp-template-approved');
  await page.getByRole('button', { name: 'Make a copy' }).click();
  await expect(page.getByLabel(/^Template name/)).toHaveValue(`${template} (copy)`);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Cancel' }).click();
  await look(page, 'whatsapp-templates');
});

test('an employee sends the template, and answers the reply', async ({ page }) => {
  await people.login(page, 'emp');
  await page.goto(url);
  await panel(page).getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(page.getByLabel(/^WhatsApp number/)).toHaveValue(mobile);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Choose a template.')).toBeVisible();
  await page.getByLabel(/^Template/).selectOption({ label: template });
  await expect(page.getByLabel(/^Contact person name/)).toHaveValue('Kiran Shah');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Please fill this field.')).toHaveCount(1); // the company has no website
  await page.getByLabel(/^Company website/).fill('your factory');
  await expect(page.getByTestId('whatsapp-preview')).toContainText('Dear Kiran Shah, this is our ERP brochure for your factory.');
  await look(page, 'whatsapp-compose');

  await page.getByLabel(/^WhatsApp number/).fill('9825011000');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText(/Not sent\..*may not be on WhatsApp/)).toBeVisible();
  await page.getByLabel(/^WhatsApp number/).fill(mobile);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(panel(page).getByText(/WhatsApp message sent to \+91 98/)).toBeVisible();

  const sent = (await (await fetch(`${FAKE}/_calls`)).json()).filter((c: { path: string; json: { to: string } }) => c.path.endsWith('/messages') && c.json.to === `91${mobile}`).at(-1);
  const at = String(Math.floor(Date.now() / 1000));
  await update({ statuses: [{ id: 'wamid.browser' + run, status: 'read', timestamp: at, biz_opaque_callback_data: sent.json.biz_opaque_callback_data }] });
  await update({ contacts: [{ wa_id: `91${mobile}`, profile: { name: 'Kiran' } }], messages: [{ id: `wamid.in${run}`, from: `91${mobile}`, timestamp: at, type: 'text', text: { body: 'Please send the price list' } }] });
  await page.goto(url);
  await expect(panel(page).getByText('Please send the price list')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'View message' })).toHaveCount(3);
  await look(page, 'whatsapp-history');
  await panel(page).getByRole('button', { name: 'View message' }).first().click();
  await expect(page.getByRole('region', { name: 'Replies' })).toContainText('Please send the price list');
  await look(page, 'whatsapp-view');
  await page.keyboard.press('Escape');

  await panel(page).getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(page.getByText(/you can send any text until/)).toBeVisible();
  await page.getByLabel('Message', { exact: true }).fill('Sure, I will send it today.');
  await look(page, 'whatsapp-answer');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(panel(page).getByRole('button', { name: 'View message' })).toHaveCount(4);

  await update({ contacts: [{ wa_id: `91${mobile}` }], messages: [{ id: `wamid.stop${run}`, from: `91${mobile}`, timestamp: at, type: 'text', text: { body: 'STOP' } }] });
  await panel(page).getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(page.getByText(/asked not to get WhatsApp messages/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();

  await page.setViewportSize(SIZES.phone);
  await fits(page);
  await page.goto(url.split('?')[0] + '?tab=overview');
  await expect(page.getByText('2 of 5')).toBeVisible(); // the failed one does not count
});
