import { test, expect, type Page } from '@playwright/test';
import { deflateSync } from 'zlib';
import { randomBytes } from 'crypto';
import { SLOW, db, look, seedPeople, type People } from './fixtures/attendance';

let people: People;
let clientId = 0;

/** A noisy PNG does not compress, so the saved quotation is far above the usual body limit */
function photo(side = 420): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const end = Buffer.alloc(4); end.writeUInt32BE(crc(body)); return Buffer.concat([len, body, end]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(side, 0); head.writeUInt32BE(side, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.concat(Array.from({ length: side }, () => Buffer.concat([Buffer.from([0]), randomBytes(side * 3)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Server errors on a page are a failure even when the page itself looks fine */
function watchErrors(page: Page) {
  const bad: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400 && !/auth\/(refresh|me)/.test(r.url())) bad.push(`${r.status()} ${r.request().method()} ${r.url().split('/api/v1')[1]}`); });
  page.on('pageerror', (e) => bad.push(`page error: ${e.message}`));
  return bad;
}

test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15000 * SLOW });

test.beforeAll(async () => {
  test.setTimeout(60000 * SLOW);
  people = await seedPeople('quotui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
  clientId = await db(async (c) => (await c.query(`SELECT c.client_id FROM clients c JOIN companies o ON o.company_id = c.company_id AND o.deleted_at IS NULL WHERE c.deleted_at IS NULL ORDER BY c.client_id DESC LIMIT 1`)).rows[0].client_id);
  // The template that comes with the migration is for a service this list does not have, so a copy is made for one it has
  await db((c) => c.query(
    `INSERT INTO quotation_templates(name,service_type,title,about_us,major_services,terms_and_conditions,signature_block,is_active)
     SELECT 'E2E website quotation','Website Development',title,'We build websites.','Design, development and support',terms_and_conditions,signature_block,true FROM quotation_templates
     WHERE template_id=1 AND NOT EXISTS (SELECT 1 FROM quotation_templates WHERE name='E2E website quotation')`,
  ));
  await db((c) => c.query(`UPDATE quotation_templates SET about_us='We build websites.', major_services='Design, development and support' WHERE name='E2E website quotation'`));
});

test('quotation: made from a template with a photo, saved, downloaded and sent', async ({ page }) => {
  test.setTimeout(150000 * SLOW);
  await people.login(page, 'admin');
  const bad = watchErrors(page);
  await page.goto(`/sales/clients/${clientId}`);
  await page.getByRole('button', { name: /Add Quotation/i }).first().click();
  const setup = page.getByRole('dialog').filter({ hasText: 'Add Quotation' });
  const service = setup.locator('select').first();
  await expect(service.locator('option')).not.toHaveCount(1);
  const templates = setup.locator('select').last();
  await service.selectOption({ label: 'Website Development' });
  await expect(templates.locator('option')).not.toHaveCount(1);
  await templates.selectOption({ index: 1 });
  await setup.getByRole('button', { name: 'Proceed with Quotation' }).click();
  await expect(page.getByRole('heading', { name: 'Create Quotation' })).toBeVisible();
  // The name of the person who prepares it comes from the server
  await expect.poll(() => page.locator('input').evaluateAll((all) => all.some((i) => (i as HTMLInputElement).value === 'Nisha Rao'))).toBe(true);
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: photo() });
  await page.getByRole('button', { name: 'Apply Photo' }).click();
  const saved = page.waitForResponse((r) => /\/quotations(\?|$)/.test(r.url()) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save as Draft' }).click();
  const res = await saved;
  expect(res.status()).toBe(201);
  expect((res.request().postData() ?? '').length).toBeGreaterThan(20000);
  await expect(page.getByRole('heading', { name: 'Edit Draft Quotation' })).toBeVisible();
  await look(page, 'q1-form');
  for (const [button, ext] of [['Download as PDF', '.pdf'], ['Download as Word', '.docx']] as const) {
    const file = page.waitForEvent('download', { timeout: 60000 * SLOW });
    await page.getByRole('button', { name: button }).first().click();
    expect((await file).suggestedFilename()).toContain(ext);
  }
  // A headless browser has no PDF viewer, so the reply is checked and not the address of the new tab
  const tab = page.waitForEvent('popup');
  const pdf = page.context().waitForEvent('response', { predicate: (r) => r.url().includes('/quotations/pdf/'), timeout: 60000 * SLOW });
  await page.getByRole('button', { name: 'Preview' }).click();
  expect((await pdf).status()).toBe(200);
  expect((await pdf).headers()['content-type']).toContain('application/pdf');
  expect((await pdf).headers()['content-disposition']).toContain('inline');
  await (await tab).close();
  await page.getByRole('button', { name: 'Mark as Sent' }).click();
  await expect(page.getByRole('heading', { name: 'View Quotation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accepted' })).toBeVisible();
  await look(page, 'q2-sent');
  // The photo came back with the saved quotation
  const [row] = await db(async (c) => (await c.query(`SELECT status, length(cover_photo) AS photo FROM quotations WHERE client_id=$1 ORDER BY quotation_id DESC LIMIT 1`, [clientId])).rows);
  expect(row.status).toBe('sent');
  expect(row.photo).toBeGreaterThan(20000);
  expect(bad).toEqual([]);
});

test('template master, salary slips and sales reports open and save', async ({ page }) => {
  test.setTimeout(120000 * SLOW);
  await people.login(page, 'admin');
  const bad = watchErrors(page);
  await page.goto('/admin/templates');
  await expect(page.getByRole('heading', { name: 'Template Master' })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await look(page, 'q3-templates');
  await page.goto('/admin/templates/new');
  await expect(page.locator('select').first()).toBeVisible();
  await look(page, 'q4-template-form');
  for (const [url, name] of [['/sales/reports', 'q5-sales-reports'], ['/sales/quotation-master', 'q6-quotation-master'], ['/my-salary-slips', 'q7-my-slips'], ['/admin/payroll', 'q8-payroll']] as const) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main')).not.toContainText(/could not load|something went wrong|unable to load/i);
    await look(page, name);
  }
  expect(bad).toEqual([]);
});
