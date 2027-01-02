import { expect, test, type Page } from '@playwright/test';
import { look, seedPeople, SIZES, SLOW, type People } from './fixtures/attendance';

// Pulse Assistant in a real browser, on the test database. Without AI keys: every answer here comes from the app itself.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120000 * SLOW);

let people: People;
const panel = (page: Page) => page.getByTestId('assistant-panel');
const open = async (page: Page) => {
  await page.locator('#top-nav-assistant').click();
  await expect(panel(page)).toBeVisible({ timeout: 20000 });
};
const ask = async (page: Page, question: string) => {
  const before = await page.getByTestId('assistant-answer').count();
  await panel(page).locator('textarea').fill(question);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('assistant-answer')).toHaveCount(before + 1, { timeout: 30000 });
  return page.getByTestId('assistant-answer').last();
};

test.beforeAll(async () => {
  people = await seedPeople('asstbot', { admin: 'Asha Admin', manager: 'Mohan Manager', emp: 'Esha Employee', emp2: 'Ekta Employee' });
});

test('an employee asks in three languages and the chat stays open between pages', async ({ page }) => {
  await people.login(page, 'emp');
  await open(page);
  await expect(panel(page)).toContainText('Esha');
  await expect(panel(page).locator('textarea')).toBeFocused();
  await expect(panel(page).getByRole('button', { name: /leave/i }).first()).toBeVisible();
  await look(page, 'assistant-start');

  const en = await ask(page, 'How do I apply for leave?');
  await expect(en).toHaveAttribute('data-kind', 'guide');
  await en.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/leave/);
  await expect(panel(page)).toContainText('How do I apply for leave?');

  await expect(await ask(page, 'aaj meri attendance kya hai')).toHaveAttribute('data-kind', 'live');
  const gu = await ask(page, 'મારી કેટલી રજા બાકી છે?');
  await expect(gu).toHaveAttribute('data-kind', 'live');
  await expect(gu).toHaveAttribute('lang', 'gu');
  await look(page, 'assistant-chat');

  // Data about work, not a page to open
  const running = await ask(page, 'which bug is my running bug ?');
  await expect(running).toHaveAttribute('data-kind', 'live');
  await expect(running).toContainText('No timer of yours is running right now.');
  await expect(await ask(page, 'mere kitne bug baki hai')).toHaveAttribute('data-kind', 'live');
  await expect(await ask(page, 'company summary today')).toHaveAttribute('data-kind', 'no_access');

  await expect(await ask(page, 'How do I run payroll and release salary slips?')).toHaveAttribute('data-kind', 'no_access');
  await expect(await ask(page, '<img src=x onerror=alert(1)> capital of france')).toHaveAttribute('data-kind', 'none');
  await expect(panel(page).locator('img')).toHaveCount(0);

  await panel(page).getByRole('button', { name: 'New chat' }).click();
  await expect(page.getByTestId('assistant-answer')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await panel(page).locator('textarea').press('Escape').catch(() => undefined);
  await expect(panel(page)).toHaveCount(0);
});

test('the list of questions follows the role, and the next person starts with an empty chat', async ({ page }) => {
  const modules = async () => {
    await panel(page).locator('button[aria-expanded]').click();
    const list = page.getByTestId('assistant-questions');
    await expect(list.locator('h3').first()).toBeVisible({ timeout: 20000 });
    return list.locator('h3').allTextContents();
  };
  await people.login(page, 'admin');
  await open(page);
  expect(await modules()).toEqual(expect.arrayContaining(['Payroll', 'Recruitment', 'Leave']));
  await look(page, 'assistant-questions');
  await page.getByTestId('assistant-questions').getByRole('button').first().click();
  await expect(page.getByTestId('assistant-answer')).toHaveCount(1, { timeout: 30000 });

  await people.login(page, 'emp');
  await open(page);
  await expect(page.getByTestId('assistant-answer')).toHaveCount(0);
  const mine = await modules();
  expect(mine).toContain('Leave');
  for (const m of ['Payroll', 'Recruitment', 'Employees']) expect(mine).not.toContain(m);
});

test('on a phone a link opens the page and closes the chat; on a laptop everything fits', async ({ page }) => {
  await people.login(page, 'emp');
  await page.setViewportSize({ width: 1366, height: 650 });
  await open(page);
  await page.screenshot({ path: '../../logs/attendance-shots/assistant-laptop-start.png' });
  await ask(page, 'chutti kaise apply karu');
  await expect(panel(page).getByRole('button', { name: 'Send question' })).toBeInViewport();
  await page.screenshot({ path: '../../logs/attendance-shots/assistant-laptop.png' });
  await page.setViewportSize(SIZES.phone);
  await page.getByTestId('assistant-answer').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/leave/);
  await expect(panel(page)).toHaveCount(0);
});

test('a lost connection shows an error and Try again works', async ({ page }) => {
  await people.login(page, 'emp');
  await open(page);
  await page.route('**/api/v1/assistant/ask', (r) => r.abort());
  await panel(page).locator('textarea').fill('What are my tasks today?');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('alert')).toBeVisible({ timeout: 30000 });
  await page.unroute('**/api/v1/assistant/ask');
  await panel(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('assistant-answer')).toHaveAttribute('data-kind', 'live', { timeout: 30000 });
});
