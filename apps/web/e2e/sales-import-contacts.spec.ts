import { test, expect, type Page } from '@playwright/test';
import { SLOW, db, look, seedPeople, type People } from './fixtures/attendance';

let people: People;
const run = Date.now().toString(36);
const company = `Pairs ${run}`;
const start = 7000000000 + (Date.now() % 100000000) * 10;
const [n1, n2, n3, n4] = [0, 1, 2, 3].map((i) => String(start + i));

const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n'));
const upload = async (page: Page, file: { name: string; mimeType: string; buffer: Buffer } | string) => {
  await page.goto('/sales/import');
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole('button', { name: /Upload/i }).last().click();
  await expect(page.getByRole('heading', { name: 'Pre-Import Verification Summary' })).toBeVisible({ timeout: 60000 * SLOW });
};
const saved = () =>
  db(async (c) => (await c.query(
    `SELECT p.name, p.mobile, p.email, cp.is_primary FROM company_persons cp JOIN persons p USING (person_id) JOIN companies o USING (company_id)
     WHERE o.name=$1 AND cp.deleted_at IS NULL ORDER BY cp.is_primary DESC, p.mobile`, [company])).rows);

test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15000 * SLOW });
test.beforeAll(async () => {
  test.setTimeout(60000 * SLOW);
  people = await seedPeople('pairui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
});

test('2 names and 4 numbers: every pair is shown, corrected and saved', async ({ page }) => {
  test.setTimeout(120000 * SLOW);
  await people.login(page, 'admin');
  await upload(page, { name: 'contacts.csv', mimeType: 'text/csv', buffer: csv([
    ['Company Name', 'City', 'Contact Person', 'Mobile', 'Email'],
    [company, 'Surat', 'Rahul, Priya', [n1, n2, n3, n4].join(', '), `priya-${run}@x.in`],
  ]) });
  const card = page.getByTestId('contacts-row-2');
  await expect(card.locator('ol > li')).toHaveText([new RegExp(`Rahul.*${n1}`), new RegExp(`Priya.*${n2}`), new RegExp(`Unknown 1.*${n3}`), new RegExp(`Unknown 2.*${n4}`)]);
  await expect(card).toContainText('There are 4 contacts but 1 email');
  await look(page, 'i1-pairs');

  // The email belongs to Priya, and the third number to Asha
  await card.getByRole('button', { name: 'Edit' }).click();
  await look(page, 'i2-edit');
  await card.getByLabel('Email 1').fill('');
  await card.getByLabel('Email 2').fill(`priya-${run}@x.in`);
  await card.getByLabel('Name 3').fill('Asha');
  await card.getByRole('button', { name: 'Save and check again' }).click();
  await expect(card.locator('ol > li')).toHaveText([/Rahul/, new RegExp(`Priya.*priya-${run}@x.in`), new RegExp(`Asha.*${n3}`), new RegExp(`Unknown 1.*${n4}`)]);
  await page.getByRole('button', { name: 'Import 1 New Company' }).click();
  await expect.poll(async () => (await saved()).length, { timeout: 60000 * SLOW }).toBe(4);
  expect(await saved()).toEqual([
    { name: 'Rahul', mobile: n1, email: null, is_primary: true },
    { name: 'Priya', mobile: n2, email: `priya-${run}@x.in`, is_primary: false },
    { name: 'Asha', mobile: n3, email: null, is_primary: false },
    { name: 'Unknown 1', mobile: n4, email: null, is_primary: false },
  ]);
});

test('the same numbers without names leave the saved names alone', async ({ page }) => {
  test.setTimeout(120000 * SLOW);
  const before = await saved();
  await people.login(page, 'admin');
  await upload(page, { name: 'again.csv', mimeType: 'text/csv', buffer: csv([['Company Name', 'City', 'Contact Person', 'Mobile'], [company, 'Surat', '', [n1, n2, n3, n4].join(', ')]]) });
  await expect(page.getByText('Skipped Exact Duplicates (1)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nothing to Import' })).toBeDisabled();
  expect(await saved()).toEqual(before);
});

test('an export can be imported again and changes nobody, also with a missing number', async ({ page }) => {
  test.setTimeout(120000 * SLOW);
  await db((c) => c.query(`UPDATE persons SET mobile=NULL WHERE mobile=$1`, [n2]));
  const before = await saved();
  await people.login(page, 'admin');
  await page.goto('/sales/companies');
  await page.getByPlaceholder(/search/i).last().fill(company);
  await expect(page.getByText(company).first()).toBeVisible();
  await page.getByRole('button', { name: /^Export/ }).first().click();
  const file = page.waitForEvent('download', { timeout: 60000 * SLOW });
  await page.getByRole('button', { name: 'Export XLSX' }).click();
  const path = test.info().outputPath('export.xlsx');
  await (await file).saveAs(path);
  await upload(page, path);
  await expect(page.getByText('Skipped Exact Duplicates (1)')).toBeVisible();
  expect(await saved()).toEqual(before);
});
