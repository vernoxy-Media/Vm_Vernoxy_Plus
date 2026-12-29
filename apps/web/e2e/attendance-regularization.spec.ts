import { test, expect } from '@playwright/test';
import { SLOW, db, look, seedDay, seedPeople, workdays, type People } from './fixtures/attendance';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let people: People;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(60000 * SLOW);
  people = await seedPeople('regui', { admin: 'Hetal Shah', manager: 'Rohan Mehta', emp: 'Priya Nair', emp2: 'Arjun Desai' });
  await db(async (c) => {
    // Newest working day: forgot to clock out with a lunch taken. The others are complete.
    for (const [i, d] of workdays.entries()) await seedDay(c, people.id.emp, d, i === 1 ? '09:55' : '09:25', i === 0 ? null : '18:35', 480, i === 1 ? 'Work From Home' : 'Web');
    // Work from home today is approved already; asking for it is tested in attendance-requests.spec.ts
    await c.query(
      `INSERT INTO attendance_requests(emp_id,kind,from_date,to_date,day_part,reason,status,created_by) SELECT $1,'wfh',d,d,'FULL_DAY','Seeded','approved',$1 FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d) t`,
      [people.id.emp],
    );
  });
});

test('employee: work from home, the log, the policy and a request with proof', async ({ page }) => {
  test.setTimeout(150000 * SLOW);
  await people.login(page, 'emp');
  await page.goto('/attendance');
  const actions = page.locator('#attendance-actions-card');
  // Signing in clocks in, and the approved place of the day comes with it
  await expect(actions).toContainText('Working from home');
  await actions.getByRole('button', { name: 'Switch to office' }).click();
  await expect(actions).toContainText('In office');
  await actions.getByRole('button', { name: 'Work From Home' }).click();
  await expect(actions).toContainText('Working from home');
  await page.reload();
  const logs = page.locator('#activity-logs-card');
  await expect(logs).toContainText('Working from home');
  const sections = page.getByRole('navigation', { name: 'Attendance sections' });
  await expect(sections.getByRole('link', { name: 'My Attendance' })).toBeVisible();
  await expect(sections.getByRole('link', { name: 'Approvals' })).toHaveCount(0);
  await expect(sections.getByRole('link', { name: 'My Team' })).toHaveCount(0);
  await expect(sections.getByRole('link', { name: 'Shift Roster' })).toHaveCount(0);

  await logs.getByRole('button', { name: '30 Days' }).click();
  await expect(logs.getByText('Missing clock-out').first()).toBeVisible();
  await look(page, '1-timesheet');

  await page.getByRole('button', { name: 'Attendance Policy' }).click();
  await expect(page.getByRole('dialog', { name: 'Attendance policy' })).toContainText('Reporting manager, then HR');
  await look(page, '2-policy');
  await page.keyboard.press('Escape');

  await page.getByRole('tab', { name: 'Attendance Requests' }).click();
  const missed = page.getByRole('region', { name: 'Days that need a regularization' });
  await expect(missed).toContainText('check-out not recorded');
  await missed.getByRole('button', { name: 'Regularize' }).first().click();
  const form = page.getByRole('dialog', { name: 'Request regularization' });
  await expect(form).toContainText('3 of 3 requests left');
  await expect(form.getByLabel('Recorded for this day')).toContainText('09:25 AM');
  await expect(form.getByLabel('Recorded for this day')).toContainText('Not recorded');
  await expect(form.getByLabel('What needs correcting?')).toHaveValue('Missing Clock Out');
  await form.getByLabel('Correct check-out').fill('08:00');
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(form.getByRole('alert')).toContainText('later than the check-in');
  await form.getByLabel('Correct check-out').fill('18:30');
  await expect(form.getByLabel('After approval')).toContainText('8h 05m worked, 1h 00m break');
  await form.locator('input[type=file]').setInputFiles({ name: 'client-visit.png', mimeType: 'image/png', buffer: PNG });
  await form.getByLabel('Note for the approver').fill('Left for a client meeting and forgot to clock out');
  await look(page, '3-form');
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'waiting for Rohan Mehta' })).toBeVisible();
  // The day is asked for now, so it leaves the list; days without any punch stay
  await expect(missed.getByText('check-out not recorded')).toHaveCount(0);
  await look(page, '4-my-requests');
});

test('manager: sees the team and approves, HR finishes', async ({ page }) => {
  test.setTimeout(150000 * SLOW);
  await people.login(page, 'manager');
  await page.goto('/attendance?tab=team');
  await expect(page.getByRole('heading', { name: 'My team today' })).toBeVisible();
  await expect(page.locator('main, body').first()).toContainText('Priya Nair');
  await expect(page.getByRole('row', { name: /Priya Nair/ })).toContainText('WFH');
  await expect(page.getByRole('row', { name: /Arjun Desai/ })).toContainText(/Not in yet|Weekly off|Holiday/);
  await look(page, '5-team');
  await page.getByRole('button', { name: /Review 1 request/ }).click();
  await expect(page.getByRole('row', { name: /Priya Nair/ })).toContainText('with Rohan Mehta');
  await look(page, '6-approvals');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const detail = page.getByRole('dialog', { name: /Request REG/ });
  await expect(detail).toContainText('Not recorded');
  await expect(detail).toContainText('Reporting Manager · Rohan Mehta');
  await look(page, '7-detail');
  const [proof] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'client-visit.png' }).click()]);
  await expect(proof).toHaveURL(/^blob:/);
  await expect(proof.locator('img')).toHaveCount(1);
  await proof.close();
  await detail.getByRole('button', { name: 'Reject' }).click();
  await expect(detail.getByRole('alert')).toContainText('Write why');
  await detail.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'now waits for HR' })).toBeVisible();

  const { id } = people;
  const corr = await db(async (c) => (await c.query(`SELECT correction_id FROM attendance_corrections WHERE emp_id=$1`, [id.emp])).rows[0].correction_id);
  await people.login(page, 'admin');
  await page.goto(`/attendance?tab=regularization&request=${corr}`);
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Reporting Manager');
  await look(page, '8-hr-detail');
  await detail.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'attendance is corrected' })).toBeVisible();
  const day = await db(async (c) => (await c.query(`SELECT production_minutes, is_regularized FROM attendance_days WHERE emp_id=$1 AND work_date=$2`, [id.emp, workdays[0]])).rows[0]);
  expect(day).toEqual({ production_minutes: 485, is_regularized: true });
});

test('administrator: changes the policy', async ({ page }) => {
  await people.login(page, 'admin');
  await page.goto('/admin/attendance-settings');
  await page.getByRole('tab', { name: 'Regularization Policy' }).click();
  const month = page.getByLabel('Requests a month');
  await expect(month).toHaveValue('3');
  await look(page, '9-policy-settings');
  await month.fill('99');
  await expect(page.getByRole('button', { name: 'Save policy' })).toBeDisabled();
  await month.fill('3');
  await page.getByRole('button', { name: 'Save policy' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Policy saved' })).toBeVisible();
});
