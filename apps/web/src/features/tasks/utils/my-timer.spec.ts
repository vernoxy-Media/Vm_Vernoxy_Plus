import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapsedSeconds, formatTimerClock, pausedOthersMessage, serverOffset, unwrap } from './my-timer';

test('formatTimerClock shows m:ss under an hour and h:mm:ss above', () => {
  assert.equal(formatTimerClock(0), '0:00');
  assert.equal(formatTimerClock(65), '1:05');
  assert.equal(formatTimerClock(3909), '1:05:09');
  assert.equal(formatTimerClock(-5), '0:00');
});

test('elapsedSeconds corrects for the server clock', () => {
  const start = '2026-12-17T10:00:00.000Z';
  const now = new Date('2026-12-17T10:10:00.000Z').getTime();
  assert.equal(elapsedSeconds(start, now), 600);
  assert.equal(elapsedSeconds(start, now, 60_000), 660);
  assert.equal(elapsedSeconds('nonsense', now), 0);
});

test('serverOffset is server minus local', () => {
  assert.equal(serverOffset('2026-12-17T10:00:05.000Z', new Date('2026-12-17T10:00:00.000Z').getTime()), 5000);
  assert.equal(serverOffset(undefined, 123), 0);
});

test('pausedOthersMessage names what was paused', () => {
  assert.equal(pausedOthersMessage([]), null);
  assert.equal(
    pausedOthersMessage([{ task_id: 1, task_code: 'TASK-12', title: 'x', logged_minutes: 85 }]),
    'TASK-12 paused (1h 25m logged). Only one timer runs at a time.',
  );
  assert.equal(
    pausedOthersMessage([
      { task_id: 1, task_code: null, title: 'x', logged_minutes: 0 },
      { task_id: 2, task_code: 'B-2', title: 'y', logged_minutes: 3 },
    ]),
    '#1, B-2 paused. Only one timer runs at a time.',
  );
});

test('unwrap handles enveloped and plain responses', () => {
  const state = { running: [], resumable: null, server_time: 'x' };
  assert.deepEqual(unwrap({ data: state }), state);
  assert.deepEqual(unwrap(state), state);
});
