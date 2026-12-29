import { test, expect } from '@playwright/test';
import { SLOW, look, seedPeople, type People } from './fixtures/attendance';

const ts = Date.now();
let people: People;

test.describe.configure({ mode: 'serial', timeout: 90_000 * SLOW });
test.use({ actionTimeout: 15_000 * SLOW });

test.beforeAll(async () => {
  people = await seedPeople('tplui', { admin: 'Nisha Rao', manager: 'Vikram Shah', emp: 'Tara Iyer', emp2: 'Omkar Jain' });
});

test('a template cannot be created without its format', async ({ page }) => {
  await people.login(page, 'admin');
  const name = `Slip ${ts}`;
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/admin/templates')) posts.push(r.url()); });
  await page.goto('/admin/templates/new');
  const create = page.getByRole('button', { name: 'Create Template' });
  await expect(page.locator('#template-category option')).not.toHaveCount(0);

  await create.click();
  for (const message of ['Enter a template name.', 'Describe what this template is for.', 'Add the template format.']) await expect(page.getByText(message)).toBeVisible();
  await expect(page.locator('#template-name')).toBeFocused();
  await look(page, 'template-errors');

  await page.fill('#template-name', name);
  await page.fill('#template-purpose', 'Monthly slip');
  await expect(page.getByText('Enter a template name.')).toHaveCount(0);
  // Only spaces and empty lines are still an empty format
  await page.locator('#template-content').click();
  await page.keyboard.type('   ');
  await page.keyboard.press('Enter');
  await create.click();
  await expect(page.getByText('Add the template format.')).toBeVisible();
  // From the preview, the editor comes back with the message
  await page.getByRole('button', { name: 'Preview' }).click();
  await create.click();
  await expect(page.locator('#template-content')).toBeFocused();
  expect(posts).toEqual([]);

  // The API refuses it as well
  const direct = page.waitForRequest((r) => r.url().includes('/api/v1/admin/templates') && !!r.headers()['authorization']);
  await page.locator('#template-content').fill('');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.goto('/admin/templates');
  const token = (await direct).headers()['authorization']!;
  const refused = await page.request.post('/api/v1/admin/templates', { headers: { authorization: token }, data: { name, category: 'salary_slip', purpose: 'x', content_html: '<p></p>', is_active: true } });
  expect(refused.status()).toBeGreaterThanOrEqual(400);
  expect(refused.status()).toBeLessThan(500);
  expect(await refused.text()).toContain('Template format is required');

  await page.goto('/admin/templates/new');
  await page.fill('#template-name', name);
  await page.fill('#template-purpose', 'Monthly slip');
  await page.locator('#template-content').click();
  await page.keyboard.type('Salary slip of ');
  await page.getByRole('button', { name: 'Insert Placeholder' }).click();
  await page.getByText('{{employee_name}}').click();
  await look(page, 'template-filled');
  await create.click();
  await expect(page).toHaveURL(/\/admin\/templates$/);
  await expect(page.getByText(name)).toBeVisible();
});
