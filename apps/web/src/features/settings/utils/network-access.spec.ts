import test from 'node:test';
import assert from 'node:assert/strict';
import { describeEvent, endOfDay, lastDayOf, toDateInput } from './network-access';

const event = (over: object) =>
  ({ event_id: 1, event_type: 'blocked', emp_id: 5, emp_name: 'Rahul', actor_name: 'Asha', ip_address: '198.51.100.9', details: {}, created_at: '2026-12-31T10:00:00Z', ...over }) as never;

test('access runs to the end of the chosen day', () => {
  const end = endOfDay('2027-01-05')!;
  assert.equal(toDateInput(end), '2027-01-05');
  assert.deepEqual([end.getHours(), end.getMinutes(), end.getSeconds()], [23, 59, 59]);
});

test('a date that does not exist is refused', () => {
  assert.equal(endOfDay('2027-02-30'), null);
  assert.equal(endOfDay(''), null);
});

test('one day is today, and a period crosses the month and the year', () => {
  const today = new Date(2026, 11, 31, 15);
  assert.equal(lastDayOf(1, today), '2026-12-31');
  assert.equal(lastDayOf(7, today), '2027-01-06');
});

test('activity is written in plain words', () => {
  assert.deepEqual(describeEvent(event({})), { title: 'Rahul was blocked outside the office', detail: 'IP 198.51.100.9' });
  assert.equal(describeEvent(event({ ip_address: null })).detail, 'IP address not known');
  assert.equal(describeEvent(event({ event_type: 'remote_revoked' })).title, 'Asha ended work from home access for Rahul');
  assert.equal(
    describeEvent(event({ event_type: 'settings_changed', details: { mode: { from: 'off', to: 'enforce' }, allowed_networks: { from: [], to: ['203.0.113.7 (Main office)'] } } })).detail,
    'Mode: Off → Block outside the office · Office IPs: none → 203.0.113.7 (Main office)',
  );
});
