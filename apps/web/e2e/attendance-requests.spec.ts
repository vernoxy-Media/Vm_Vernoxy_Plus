import { test, expect } from '@playwright/test';
import { SLOW, ago, db, look, seedDay, seedPeople, workdays, type People } from './fixtures/attendance';

let people: People;
let oldRules: string | null = null;
const OFFICE = { latitude: 20.3893, longitude: 72.9106 };
const stamp = String(Date.now()).slice(-8);

test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15000 * SLOW });

test.beforeAll(async () => {
  test.setTimeout(60000 * SLOW);
  people = await seedPeople('keka', { admin: 'Meera Joshi', manager: 'Karan Patel', emp: 'Isha Verma', emp2: 'Dev Rana' });
  await db(async (c) => {
    oldRules = (await c.query(`SELECT setting_value FROM app_settings WHERE setting_key='attendance_rules' AND deleted_at IS NULL`)).rows[0]?.setting_value ?? null;
    await c.query(`UPDATE app_settings SET deleted_at=now() WHERE setting_key='attendance_rules' AND deleted_at IS NULL`);
    // Late on every day; the newest one ran two hours over
    for (const [i, d] of workdays.entries()) await seedDay(c, people.id.emp, d, '10:00', i === 0 ? '21:00' : '19:00', i === 0 ? 600 : 480);
    await seedDay(c, people.id.emp2, workdays[0], '09:30', '18:30', 480);
  });
});

test.afterAll(async () => {
  await db(async (c) => {
    await c.query(`UPDATE app_settings SET deleted_at=now() WHERE setting_key='attendance_rules' AND deleted_at IS NULL`);
    if (oldRules) await c.query(`INSERT INTO app_settings(setting_key,setting_value) VALUES('attendance_rules',$1)`, [oldRules]);
    await c.query(`UPDATE attendance_locations SET is_active=false, deleted_at=now() WHERE name LIKE 'KEKA %'`);
  });
});

test('employee: the timesheet, and a request of every kind', async ({ page }) => {
  test.setTimeout(150000 * SLOW);
  await people.login(page, 'emp');
  await page.goto('/attendance');
  for (const h of ['Attendance Stats', 'Timings', 'Actions', 'Logs & Requests']) await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  const stats = page.locator('#attendance-stats-summary-card');
  await stats.getByLabel('Period of the averages').selectOption('last_30');
  await expect(stats.getByRole('row', { name: /^Me/ })).toContainText('0%');
  await look(page, 'k1-timesheet');

  const actions = page.locator('#attendance-actions-card');
  await actions.getByRole('button', { name: 'Work From Home' }).click();
  const form = page.getByRole('dialog', { name: 'Request work from home' });
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(form.getByRole('alert')).toContainText('reason');
  await form.getByLabel('Reason').fill('Plumber is coming home');
  await look(page, 'k2-wfh-form');
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'waiting for Karan Patel' })).toBeVisible();
  await expect(actions).toContainText('is waiting for approval');

  await actions.getByRole('button', { name: 'Partial Day' }).click();
  const partial = page.getByRole('dialog', { name: 'Request partial day' });
  await expect(partial).toContainText('3 of 3 requests left this month');
  await partial.getByLabel('Date').fill(workdays[1]);
  await partial.getByLabel('For how long').selectOption('30');
  await partial.getByLabel('Reason').fill('Bank work in the morning');
  await partial.getByRole('button', { name: 'Send request' }).click();
  await expect(partial).toHaveCount(0);

  await page.getByRole('tab', { name: 'Attendance Requests' }).click();
  await page.getByRole('tab', { name: 'WFH & On Duty' }).click();
  await expect(page.getByRole('row', { name: /Work from home/ })).toContainText('with Karan Patel');
  await page.getByRole('button', { name: 'New request' }).click();
  const duty = page.getByRole('dialog', { name: 'Request work from home' });
  await duty.getByLabel('Request type').selectOption('on_duty');
  const visit = page.getByRole('dialog', { name: 'Request on duty' });
  await visit.getByLabel('First day').fill(ago(-7));
  await visit.getByLabel('Last day').fill(ago(-8));
  await visit.getByLabel('Where will you be?').fill('Client office, Vapi');
  await visit.getByLabel('Reason').fill('Installation at the client');
  await visit.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('row', { name: /On duty/ })).toContainText('2 days, Client office, Vapi');
  await look(page, 'k3-my-requests');

  await page.getByRole('tab', { name: 'Overtime' }).click();
  const missed = page.getByRole('region', { name: 'Overtime not requested yet' });
  await expect(missed).toContainText('2 h');
  await missed.getByRole('button', { name: 'Request' }).first().click();
  const ot = page.getByRole('dialog', { name: 'Request overtime' });
  await ot.getByLabel('Day you worked longer').selectOption(workdays[0]);
  await expect(ot.getByLabel('Overtime in minutes')).toHaveValue('120');
  await ot.getByLabel('Reason').fill('Release night');
  await look(page, 'k4-overtime-form');
  await ot.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('row', { name: /Overtime/ }).filter({ hasText: '2 h' })).toBeVisible();

  await page.getByRole('tab', { name: 'Calendar' }).click();
  await look(page, 'k5-calendar');
});

test('manager: approves together, rejects with a reason and plans the week', async ({ page }) => {
  test.setTimeout(120000 * SLOW);
  await people.login(page, 'manager');
  await page.goto('/attendance?tab=approvals');
  await page.getByRole('tab', { name: /WFH, On Duty & others/ }).click();
  await expect(page.getByRole('row', { name: /Isha Verma/ })).toHaveCount(4);
  await look(page, 'k6-approvals');

  await page.getByRole('row', { name: /On duty/ }).getByRole('button', { name: 'Review' }).click();
  const detail = page.getByRole('dialog', { name: 'On duty' });
  await detail.getByRole('button', { name: 'Reject' }).click();
  await expect(detail.getByRole('alert')).toContainText('Write why');
  await detail.getByLabel(/Comment/).fill('Send Dev this time');
  await look(page, 'k7-review');
  await detail.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'is rejected' })).toBeVisible();

  await expect(page.getByRole('row', { name: /Isha Verma/ })).toHaveCount(3);
  await page.getByLabel('Select all on this page').check();
  await page.getByRole('button', { name: 'Approve selected (3)' }).click();
  await expect(page.getByRole('status').filter({ hasText: '3 requests approved' })).toBeVisible();

  await page.getByRole('link', { name: 'Shift Roster' }).click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('row', { name: /Dev Rana/ })).toBeVisible();
  await page.getByLabel('Select Dev Rana').first().check();
  await page.getByRole('button', { name: 'Assign shift' }).click();
  const plan = page.getByRole('dialog', { name: 'Assign shift' });
  await plan.getByLabel('Shift', { exact: true }).selectOption('off');
  await plan.getByRole('checkbox').first().uncheck();
  await look(page, 'k8-roster-assign');
  await plan.getByRole('button', { name: 'Save roster' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Roster saved: 6 days' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Dev Rana/ }).getByText('Week off')).toHaveCount(6);
  await look(page, 'k9-roster');
});

test('administrator: finishes the requests, edits a day, penalties and their waiver', async ({ page }) => {
  test.setTimeout(180000 * SLOW);
  const wr = await db(async (c) => (await c.query(`SELECT request_id FROM attendance_requests WHERE emp_id=$1 AND kind='wfh'`, [people.id.emp])).rows[0].request_id);
  await people.login(page, 'admin');
  await page.goto(`/attendance?tab=regularization&wr=${wr}`);
  const detail = page.getByRole('dialog', { name: 'Work from home' });
  await expect(detail).toContainText('Karan Patel');
  await detail.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Work from home for Isha Verma is approved.' })).toBeVisible();

  await page.goto('/attendance/register');
  await page.locator('input[type="date"]').first().fill(workdays[2]);
  await page.getByPlaceholder('Name or ID').fill('Isha Verma');
  const row = page.getByRole('row', { name: /Isha Verma/ }).first();
  await expect(row).toContainText('30 min late');
  await look(page, 'k10-register');
  await row.getByRole('button', { name: 'Edit Isha Verma' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit attendance' });
  await edit.getByLabel('Check-in').fill('09:30');
  await edit.getByLabel('Break 1 end').fill('13:30');
  await expect(edit).toContainText('9 h worked');
  await edit.getByRole('button', { name: 'Save day' }).click();
  await expect(edit.getByRole('alert')).toContainText('why');
  await edit.getByLabel('Reason for the change').fill('Gate device was down');
  await look(page, 'k11-edit-day');
  await edit.getByRole('button', { name: 'Save day' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'the day is saved' })).toBeVisible();
  await expect(row).toContainText('Edited');
  await row.getByRole('button', { name: 'Edit Isha Verma' }).click();
  await expect(edit.getByRole('region', { name: 'Earlier changes' })).toContainText('Gate device was down');
  await page.keyboard.press('Escape');

  await page.goto('/admin/attendance-settings?section=penalty');
  await page.getByLabel('Penalise late arrivals').check();
  await page.getByLabel('Free late arrivals a month').fill('0');
  await expect(page.getByText('Every late arrival costs half a day')).toBeVisible();
  await look(page, 'k12-penalty-rule');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await page.goto('/attendance?tab=penalties');
  await page.getByLabel('Month').fill(workdays[3].slice(0, 7));
  await page.getByRole('button', { name: 'Calculate again' }).click();
  await expect(page.getByRole('status').filter({ hasText: /added/ })).toBeVisible({ timeout: 30000 });
  const fine = page.getByRole('row', { name: /Isha Verma/ }).filter({ has: page.getByRole('button', { name: 'Waive' }) }).first();
  await expect(fine).toContainText('30 min');
  await look(page, 'k13-penalties');
  await fine.getByRole('button', { name: 'Waive' }).click();
  await page.getByLabel('Reason').fill('Heavy rain that day');
  await page.getByRole('button', { name: 'Waive penalty' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'is waived' })).toBeVisible();
});

test('administrator: request rules, reminders, offices and biometric devices', async ({ page }) => {
  test.setTimeout(150000 * SLOW);
  await people.login(page, 'admin');
  await page.goto('/admin/attendance-settings?section=request_rules');
  await expect(page.getByLabel('Longest time off, in minutes')).toHaveValue('120');
  await look(page, 'k14-request-rules');
  await page.getByRole('tab', { name: 'Reminders' }).click();
  await expect(page.getByLabel('Minutes after the shift starts')).toHaveValue('30');
  await look(page, 'k15-reminders');

  await page.getByRole('tab', { name: 'Office & Geofence' }).click();
  await page.getByRole('button', { name: 'Add office' }).click();
  const office = page.getByRole('dialog', { name: 'Add office' });
  await office.getByLabel('Name').fill(`KEKA ${stamp}`);
  await office.getByLabel('Latitude').fill(String(OFFICE.latitude));
  await office.getByLabel('Longitude').fill(String(OFFICE.longitude));
  await look(page, 'k16-office-form');
  await office.getByRole('button', { name: 'Save office' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'is saved' })).toBeVisible();
  await page.getByLabel(/Allow only inside the office/).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await look(page, 'k17-geofence');

  await page.getByRole('tab', { name: 'Biometric' }).click();
  await page.getByLabel('Name of the new device').fill(`Gate ${stamp}`);
  await page.getByRole('button', { name: 'Add device' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'it is not shown again' })).toBeVisible();
  await page.getByLabel('Punch file').setInputFiles({ name: 'punches.csv', mimeType: 'text/csv', buffer: Buffer.from(`Code,Time\n${stamp},${workdays[1]} 09:28:00\n${stamp},${workdays[1]} 18:41:00\n`) });
  await expect(page.getByRole('status').filter({ hasText: '2 punches read' })).toContainText(stamp);
  await page.getByLabel('Search employees for a device code').fill('Dev Rana');
  await page.getByRole('button', { name: 'Device code of Dev Rana' }).last().click();
  await page.getByLabel('Code on the device').fill(stamp);
  await page.getByRole('button', { name: 'Save code' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'is saved' })).toBeVisible();
  await look(page, 'k18-devices');
});

test('geofence in the browser: refused far away, accepted at the office', async ({ page, context }) => {
  test.setTimeout(90000 * SLOW);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 23.0225, longitude: 72.5714, accuracy: 20 });
  await people.login(page, 'emp2');
  await page.goto('/attendance');
  const actions = page.locator('#attendance-actions-card');
  await expect(actions).toContainText('Not clocked in yet');
  await actions.getByRole('button', { name: 'Web Clock-in' }).click();
  await expect(page.getByRole('alert')).toContainText(/office/i);
  await look(page, 'k19-outside');
  await context.setGeolocation({ ...OFFICE, accuracy: 20 });
  await actions.getByRole('button', { name: 'Web Clock-in' }).click();
  await expect(actions).toContainText('In office');
  await look(page, 'k20-inside');
});
