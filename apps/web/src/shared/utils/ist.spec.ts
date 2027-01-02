import assert from 'node:assert/strict';
import { test } from 'node:test';
import { istClock, istMinutes, istTime, istToday } from './ist';

test('a punch reads the same whatever the zone of the device', () => {
  assert.equal(istTime('2026-12-30T07:15:00.000Z'), '12:45 PM');
  assert.equal(istMinutes('2026-12-30T07:15:00.000Z'), 12 * 60 + 45);
  assert.equal(istTime(null), null);
  assert.equal(istTime('not a date'), null);
});

test('the day changes at midnight in India', () => {
  assert.equal(istToday(new Date('2026-12-30T18:29:59Z')), '2026-12-30');
  assert.equal(istToday(new Date('2026-12-30T18:30:00Z')), '2026-12-31');
});

test('the running clock', () => {
  assert.deepEqual(istClock(new Date('2026-12-30T18:35:07Z')), { hours: '12', minutes: '05', seconds: '07', ampm: 'AM', date: 'Thu, Dec 31, 2026' });
});
