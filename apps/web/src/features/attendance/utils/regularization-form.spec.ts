import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayAfterApproval, isoToDate, isoToLabel, isoToTime, minutesLabel, proofError, punchIso, punchesFor, readTimes, suggestType } from './regularization-form';
import { mapApiDashboardToUiModel, mapApiDayDetail } from './attendance-mappers';

const DAY = '2026-11-13';
const NOW = Date.parse('2026-11-14T12:00:00+05:30');
const base = { date: DAY, type: 'Missing Clock Out', inTime: '', outTime: '18:30', nextDay: false, recordedIn: punchIso(DAY, '09:30'), recordedOut: null };

test('times are Indian times, whatever the clock of the computer', () => {
  assert.equal(punchIso(DAY, '18:30'), '2026-11-13T13:00:00.000Z');
  assert.equal(punchIso(DAY, '02:00', true), '2026-11-13T20:30:00.000Z');
  assert.equal(punchIso(DAY, ''), null);
  assert.equal(isoToTime('2026-11-13T04:00:00.000Z'), '09:30');
  assert.equal(isoToDate('2026-11-13T20:30:00.000Z'), '2026-11-14');
  assert.equal(isoToLabel('2026-11-13T13:00:00.000Z'), '06:30 PM');
  assert.equal(isoToLabel('rubbish'), null);
});

test('the type fits what is missing', () => {
  assert.equal(suggestType(true, false, false), 'Missing Clock Out');
  assert.equal(suggestType(false, false, false), 'Both Clock In & Out');
  assert.equal(suggestType(true, false, true), 'Missing Clock In');
  assert.equal(suggestType(true, true, false), 'Incorrect Time');
  assert.deepEqual(punchesFor('Biometric failure'), { checkIn: 'optional', checkOut: 'optional' });
});

test('a forgotten check-out needs only the check-out', () => {
  assert.deepEqual(readTimes(base, NOW), { checkIn: null, checkOut: '2026-11-13T13:00:00.000Z', error: null });
  assert.match(readTimes({ ...base, outTime: '' }, NOW).error!, /check-out time/);
  assert.match(readTimes({ ...base, recordedIn: null }, NOW).error!, /no check-in/);
});

test('refuses times that cannot be right, and allows a night shift', () => {
  assert.match(readTimes({ ...base, outTime: '08:00' }, NOW).error!, /later than/);
  assert.equal(readTimes({ ...base, recordedIn: punchIso(DAY, '20:00'), outTime: '05:00', nextDay: true }, NOW).error, null);
  assert.match(readTimes({ ...base, outTime: '05:00', nextDay: true }, NOW).error!, /16 hours/);
  assert.match(readTimes({ ...base, date: '2026-11-14', recordedIn: punchIso('2026-11-14', '09:30') }, NOW).error!, /future/);
});

test('the preview takes breaks off and closes one that was left open', () => {
  const d = dayAfterApproval(punchIso(DAY, '09:30'), punchIso(DAY, '18:30'), [
    { start: punchIso(DAY, '13:00')!, end: punchIso(DAY, '14:00') },
    { start: punchIso(DAY, '18:00')!, end: null },
    { start: punchIso(DAY, '19:00')!, end: punchIso(DAY, '19:30') },
  ]);
  assert.equal(d.breakMinutes, 90);
  assert.equal(d.workedMinutes, 450);
  assert.equal(minutesLabel(450), '7h 30m');
  assert.equal(dayAfterApproval(punchIso(DAY, '09:30'), null, []).workedMinutes, null);
});

test('proof is an image or a PDF of at most 5 MB', () => {
  assert.equal(proofError(null), null);
  assert.equal(proofError({ size: 10, type: 'application/pdf' }), null);
  assert.match(proofError({ size: 10, type: 'text/html' })!, /PDF/);
  assert.match(proofError({ size: 6 * 1024 * 1024, type: 'image/png' })!, /5 MB/);
});

test('the recorded punches of a day come from its events', () => {
  const d = mapApiDayDetail({
    date: DAY, status: 'incomplete', production_minutes: 0, break_minutes: 0,
    events: [{ type: 'punch_in', at: '2026-11-13T04:00:00.000Z' }, { type: 'break_start', at: '2026-11-13T07:30:00.000Z' }],
    breaks: [{ started_at: '2026-11-13T07:30:00.000Z', ended_at: null, minutes: 0 }],
  });
  assert.equal(d.punched_in_at, '2026-11-13T04:00:00.000Z');
  assert.equal(d.punched_out_at, null);
  assert.equal(d.breaks[0].end, null);
});

test('a day carries its place of work and its regularization', () => {
  const m = mapApiDashboardToUiModel({
    today: { work_date: '2026-11-14' },
    month: { days: [{ date: DAY, state: 'present', flags: { check_in_mode: 'Work From Home', is_regularized: true, regularization_status: 'approved' } }, { date: '2026-11-12', state: 'absent' }] },
  });
  assert.equal(m.records[0].check_in_mode, 'Work From Home');
  assert.equal(m.records[0].is_regularized, true);
  assert.equal(m.records[1].is_regularized, false);
  assert.equal(m.records[1].regularization_status, null);
});
