import { expect, test, type Page } from '@playwright/test';
import { db, look, seedPeople, SIZES, SLOW, type People } from './fixtures/attendance';

/** Document Catalogue: a campaign manager uploads and changes documents, a Sales employee reads the active ones. */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000 * SLOW);

let people: People;
const run = Date.now().toString(36);
const names = { admin: 'Doc Admin', manager: 'Doc Manager', emp: 'Doc Asha', emp2: 'Doc Ravi' };
const brochure = `Company Brochure ${run}`;
const banner = `Diwali Banner ${run}`;
const pdf = (text: string) => ({ name: `Company_Brochure-${run}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n%${text}\ntrailer<</Root 1 0 R>>`) });
// The smallest PNG: one pixel
const png = { name: `Diwali_Banner-${run}.png`, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };

const panel = (page: Page) => page.getByTestId('document-panel');
const open = async (page: Page, name: string) => {
  await page.getByLabel('Search documents').fill(run);
  await page.getByRole('button', { name, exact: true }).first().click();
  await expect(panel(page).getByRole('heading', { name })).toBeVisible();
};

test.beforeAll(async () => {
  test.setTimeout(90_000);
  people = await seedPeople('documents', names);
  await db(async (c) => {
    const sales = (await c.query(`SELECT dep_id FROM departments WHERE name='Sales' AND deleted_at IS NULL`)).rows[0] ?? (await c.query(`INSERT INTO departments(name,is_active) VALUES('Sales',true) RETURNING dep_id`)).rows[0];
    await c.query(`UPDATE employees SET dep_id=$1, role_id=NULL WHERE emp_id=$2`, [sales.dep_id, people.id.emp]);
    await c.query(`INSERT INTO sales_user_rights(emp_id,can_manage_campaigns) VALUES($1,true) ON CONFLICT (emp_id) DO UPDATE SET can_manage_campaigns=true`, [people.id.manager]);
  });
});

test('a campaign manager uploads several documents at once', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/campaigns');
  await page.getByRole('link', { name: 'Document Catalogue' }).first().click();
  await expect(page.getByRole('heading', { name: 'Document Catalogue' })).toBeVisible();
  await page.getByRole('button', { name: 'Upload documents' }).first().click();
  const dialog = page.getByRole('dialog');
  await page.getByTestId('document-file-input').setInputFiles([pdf('one'), png, { name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') }]);
  await expect(dialog.getByText('This file type is not allowed.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Upload 3 documents' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Remove virus.exe' }).click();
  await dialog.getByRole('button', { name: 'Upload 2 documents' }).click();
  await expect(dialog.getByText('Please fill this field.')).toHaveCount(2);

  const [first, second] = [dialog.getByRole('listitem', { name: pdf('').name }), dialog.getByRole('listitem', { name: png.name })];
  await expect(first.getByLabel(/^Name/)).toHaveValue(brochure);
  await first.getByLabel(/^Category/).selectOption({ label: 'Brochure' });
  await first.getByLabel(/^Description/).fill('Services and prices');
  await second.getByLabel(/^Category/).selectOption({ label: 'Other' });
  await second.getByLabel(/^Name/).fill(brochure); // the same name: refused by the server, the first is saved
  await look(page, 'documents-upload');
  await dialog.getByRole('button', { name: 'Upload 2 documents' }).click();
  await expect(dialog.getByText(/A document with this name exists/)).toBeVisible();
  await expect(dialog.getByText('1 document uploaded.')).toBeVisible();
  await second.getByLabel(/^Name/).fill(banner);
  await dialog.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('2 documents uploaded.')).toBeVisible();
  await page.getByLabel('Search documents').fill(run);
  await expect(page.getByRole('button', { name: banner, exact: true }).first()).toBeVisible();
  await page.getByRole('region', { name: 'Documents' }).getByRole('button', { name: 'Filters', exact: true }).click();
  await look(page, 'documents-list');
  await page.getByLabel('File type').selectOption('Image');
  await expect(page.getByRole('button', { name: brochure, exact: true })).toHaveCount(0);
});

test('the manager adds a version, edits, and makes a document inactive', async ({ page }) => {
  await people.login(page, 'manager');
  await page.goto('/sales/documents');
  await open(page, brochure);
  // The test browser may have no PDF viewer; then the page says so instead of showing an empty box
  await expect(panel(page).getByTitle(brochure).or(panel(page).getByText(/cannot show a PDF/))).toBeVisible();
  await expect(panel(page).getByRole('link', { name: 'Open full size' })).toBeVisible();
  await panel(page).getByRole('button', { name: 'New version' }).click();
  await page.getByTestId('document-file-input').setInputFiles(pdf('two'));
  await page.getByLabel(/What changed/).fill('New prices');
  await page.getByRole('button', { name: 'Upload version' }).click();
  const versions = panel(page).getByRole('region', { name: 'Versions' });
  await expect(versions.getByText('New prices')).toBeVisible();
  await versions.getByRole('button', { name: /^Version 1/ }).click();
  await expect(panel(page).getByText('You are looking at version 1.')).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Download' }).click()]);
  expect(file.suggestedFilename()).toBe(pdf('').name);
  await panel(page).getByRole('button', { name: 'Back to the current version' }).click();

  await panel(page).getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel(/^Description/).fill('Services and prices of 2027');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page).getByText('Services and prices of 2027')).toBeVisible();
  await look(page, 'documents-panel');
  await panel(page).getByRole('button', { name: 'Close' }).click();

  await open(page, banner);
  await expect(panel(page).getByRole('img', { name: banner })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Make inactive' }).click();
  await expect(panel(page).getByText(/This document is inactive/)).toBeVisible();
  await expect(panel(page).getByRole('region', { name: 'History' }).getByText('Made inactive')).toBeVisible();
  await look(page, 'documents-panel-image');
});

test('a Sales employee reads the active documents only', async ({ page }) => {
  await people.login(page, 'emp');
  await page.goto('/sales/documents');
  await expect(page.getByRole('heading', { name: 'Document Catalogue' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload documents' })).toHaveCount(0);
  await open(page, brochure);
  for (const name of ['New version', 'Edit details', 'Make inactive']) await expect(panel(page).getByRole('button', { name })).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: 'Download' })).toBeVisible();
  await look(page, 'documents-employee');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: banner, exact: true })).toHaveCount(0);

  await page.setViewportSize(SIZES.phone);
  await page.getByRole('button', { name: new RegExp(`^${brochure}`) }).click({ timeout: 10_000 });
  await expect(panel(page).getByRole('heading', { name: brochure })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('the Admin finds the categories in Master Data', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto('/sales/documents');
  await page.getByRole('link', { name: 'Categories' }).click();
  await expect(page.getByRole('heading', { name: 'Document Categories' }).first()).toBeVisible();
  await expect(page.getByText('Company Profile').first()).toBeVisible();
  await look(page, 'documents-categories');
});
