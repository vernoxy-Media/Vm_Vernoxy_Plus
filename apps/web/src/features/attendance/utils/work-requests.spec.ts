import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DayRecord } from '../types/attendance.types';
import type { AttendanceRules, DayEdit } from '../types/work-requests.types';
import { arrivalOf, overtimeMinutes, periodRange, summarize } from './attendance-metrics';
import { dayEditError, detailOf, parsePunchFile, penaltyRuleText, requestError, startOfWeek, toPayload, workedMinutes, type RequestFields } from './work-requests';

const rules = {
  partial_day: { enabled: true, monthly_limit: 3, max_minutes: 120 },
  overtime: { enabled: true, min_minutes: 30 },
} as AttendanceRules;
const fields = (x: Partial<RequestFields>): RequestFields => ({ kind: 'wfh', from: '2026-11-16', to: '2026-11-16', part: 'FULL_DAY', partial: 'late_arrival', start: '', minutes: 60, place: '', reason: 'Plumber at home', ...x });

test('a request says what is missing before it is sent', () => {
  assert.equal(requestError(fields({}), rules), null);
  assert.match(requestError(fields({ to: '2026-11-15' }), rules)!, /before the first day/);
  assert.match(requestError(fields({ to: '2027-01-15' }), rules)!, /at most 31 days/);
  assert.match(requestError(fields({ kind: 'on_duty' }), rules)!, /where you will be/);
  assert.match(requestError(fields({ kind: 'partial_day', minutes: 180 }), rules)!, /at most 2 h/);
  assert.match(requestError(fields({ kind: 'partial_day', partial: 'time_off' }), rules)!, /starts/);
  assert.match(requestError(fields({ kind: 'overtime', minutes: 20 }), rules)!, /30 minutes/);
  assert.match(requestError(fields({ reason: ' a ' }), rules)!, /reason/);
});

test('only the fields of that kind are sent', () => {
  assert.deepEqual(toPayload(fields({ part: 'FIRST_HALF' })), { kind: 'wfh', from_date: '2026-11-16', to_date: '2026-11-16', day_part: 'FIRST_HALF', reason: 'Plumber at home' });
  assert.equal(toPayload(fields({ part: 'FIRST_HALF', to: '2026-11-17' })).day_part, 'FULL_DAY');
  assert.deepEqual(toPayload(fields({ kind: 'partial_day', start: '14:00', place: 'x' }), 7), { kind: 'partial_day', from_date: '2026-11-16', reason: 'Plumber at home', emp_id: 7, partial_kind: 'late_arrival', minutes: 60 });
  assert.deepEqual(toPayload(fields({ kind: 'overtime', minutes: 90 })), { kind: 'overtime', from_date: '2026-11-16', reason: 'Plumber at home', minutes: 90 });
});

test('a request reads like a sentence', () => {
  const r = { kind: 'on_duty', from_date: '2026-11-16', to_date: '2026-11-17', day_part: 'FULL_DAY', partial_kind: null, start_time: null, minutes: null, place: 'Vapi' } as const;
  assert.equal(detailOf(r), '2 days, Vapi');
  assert.equal(detailOf({ ...r, kind: 'partial_day', partial_kind: 'time_off', start_time: '14:00', minutes: 90 }), 'Time off in between, 1 h 30 min from 02:00 PM');
});

test('an edited day must make sense', () => {
  const d = (x: Partial<DayEdit>): DayEdit => ({ check_in: '09:30', check_out: '18:30', breaks: [], mode: 'Web', reason: 'Device was down', ...x });
  assert.equal(dayEditError(d({}), false), null);
  assert.match(dayEditError(d({ check_out: null }), false)!, /over/);
  assert.equal(dayEditError(d({ check_out: null }), true), null);
  assert.match(dayEditError(d({ check_out: '09:00' }), false)!, /later/);
  assert.match(dayEditError(d({ breaks: [{ start: '08:00', end: '08:30', type: null }] }), false)!, /between/);
  assert.match(dayEditError(d({ breaks: [{ start: '13:00', end: '14:00', type: null }, { start: '13:30', end: '14:30', type: null }] }), false)!, /overlap/);
  assert.equal(workedMinutes(d({ breaks: [{ start: '13:00', end: '14:00', type: null }] })), 480);
});

test('punch files: one or two time columns, a header and other separators', () => {
  assert.deepEqual(parsePunchFile('\uFEFFCode,Time\r\n1042,2026-11-14 09:31:05\r\n"77";14/11/2026;18:02\n\nrubbish\n5\t2026-11-14T10:00\n'), [
    { code: '1042', time: '2026-11-14 09:31:05' },
    { code: '77', time: '14/11/2026 18:02' },
    { code: '5', time: '2026-11-14T10:00' },
  ]);
});

test('the penalty rule is written out', () => {
  const p = { enabled: true, free_lates: 3, every: 1, days: 0.5, affects_pay: true } as const;
  assert.equal(penaltyRuleText(p), 'The first 3 late arrivals of a month cost nothing. After that, every late arrival costs half a day of pay.');
  assert.equal(penaltyRuleText({ ...p, free_lates: 0, every: 3, days: 1, affects_pay: false }), 'Every 3rd late arrival costs a full day, shown to the employee but not taken off the pay.');
  assert.match(penaltyRuleText({ ...p, enabled: false }), /switched off/);
});

test('weeks: the averages start on Sunday, the roster on Monday', () => {
  assert.deepEqual(periodRange('week', '2026-11-18'), { from: '2026-11-15', to: '2026-11-17' });
  assert.deepEqual(periodRange('last_week', '2026-11-18'), { from: '2026-11-08', to: '2026-11-14' });
  assert.equal(startOfWeek('2026-11-18'), '2026-11-16');
  assert.equal(startOfWeek('2026-11-22'), '2026-11-16');
});

test('every day is measured by its own shift and by what was excused', () => {
  const late = { start_time: '14:00', end_time: '22:00', shift_name: 'Late', late_arrival_grace_minutes: 10, early_exit_grace_minutes: 10, full_day_hours: 7 };
  const r = (x: Partial<DayRecord>) => ({ date: '2026-11-16', punch_in: '02:05 PM', punch_out: '10:00 PM', production_seconds: 8 * 3600, status: 'present', ...x }) as DayRecord;
  const usual = { start_time: '09:30', end_time: '18:30' };
  assert.equal(arrivalOf(r({}), usual)!.lateMinutes, 275);
  assert.equal(arrivalOf(r({ shift: late }), usual)!.lateMinutes, 0);
  assert.equal(overtimeMinutes(r({ shift: late }), usual), 60);
  assert.equal(arrivalOf(r({ shift: late, punch_in: '03:00 PM' }), usual)!.lateMinutes, 60);
  assert.equal(arrivalOf(r({ shift: late, punch_in: '03:00 PM', excused_late: 60 }), usual)!.lateMinutes, 0);
  // A day off has no start to be late for, and all of it is overtime
  assert.equal(arrivalOf(r({ status: 'weekly_off' }), usual)!.lateMinutes, 0);
  assert.equal(overtimeMinutes(r({ status: 'weekly_off' }), usual), 480);
  assert.equal(summarize([r({ shift: late }), r({ shift: late, punch_in: '03:00 PM' })], usual).onTimePct, 50);
});
