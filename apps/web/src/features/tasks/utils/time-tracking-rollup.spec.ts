import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollupEstimates, splitByCategory } from './time-tracking-rollup';

const parent = { task_id: 1, allocated_minutes: null, remaining_estimate_minutes: null };
const subs = [
  { task_id: 2, allocated_minutes: 120, remaining_estimate_minutes: 60, effective_remaining_minutes: 60, actual_minutes: 60 },
  { task_id: 3, allocated_minutes: 240, remaining_estimate_minutes: null, effective_remaining_minutes: null, actual_minutes: 30 },
  { task_id: 4, allocated_minutes: null, remaining_estimate_minutes: null, effective_remaining_minutes: null, actual_minutes: 15 },
];

test('a task without sub-tasks shows its own estimate either way', () => {
  const t = { task_id: 9, allocated_minutes: 90, remaining_estimate_minutes: 30 };
  assert.deepEqual(rollupEstimates(t, [], true), { originalMinutes: 90, remainingMinutes: 30 });
  assert.deepEqual(rollupEstimates(t, [], false), { originalMinutes: 90, remainingMinutes: 30 });
});

test('including sub-tasks sums their estimates and remaining time', () => {
  assert.deepEqual(rollupEstimates(parent, subs, true), { originalMinutes: 360, remainingMinutes: 60 + 210 });
});

test('the parent alone has no estimate of its own', () => {
  assert.deepEqual(rollupEstimates(parent, subs, false), { originalMinutes: null, remainingMinutes: null });
});

test('splits logged time by work type, optionally for one task only', () => {
  const entries = [
    { task_id: 1, category: 'development', duration_minutes: 30 },
    { task_id: 2, category: 'qa', duration_minutes: 45 },
    { task_id: 1, category: 'bug_fix', duration_minutes: 10 },
  ];
  assert.deepEqual(splitByCategory(entries), { development_minutes: 30, qa_minutes: 45, bug_fix_minutes: 10 });
  assert.deepEqual(splitByCategory(entries, 1), { development_minutes: 30, qa_minutes: 0, bug_fix_minutes: 10 });
});
