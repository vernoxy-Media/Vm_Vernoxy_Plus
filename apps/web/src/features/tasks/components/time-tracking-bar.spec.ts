import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canEditTaskEstimatesUi,
  computeTimeTrackingBarModel,
  formatMinutesJiraCompact,
  parseQuickDurationMinutes,
} from './time-tracking-bar.utils';

describe('time-tracking-bar utils', () => {
  it('formats minutes compactly in Jira style', () => {
    assert.equal(formatMinutesJiraCompact(0), '0m');
    assert.equal(formatMinutesJiraCompact(150), '2h 30m');
    assert.equal(formatMinutesJiraCompact(8 * 60), '1d');
    assert.equal(formatMinutesJiraCompact(5 * 8 * 60 + 8 * 60 + 90), '1w 1d 1h 30m');
  });

  it('parses Jira durations and handles clearing', () => {
    assert.deepEqual(parseQuickDurationMinutes(''), { valid: true, minutes: null });
    assert.deepEqual(parseQuickDurationMinutes('2h 30m'), { valid: true, minutes: 150 });
    assert.deepEqual(parseQuickDurationMinutes('1.5h'), { valid: true, minutes: 90 });
    assert.deepEqual(parseQuickDurationMinutes('90m'), { valid: true, minutes: 90 });
    assert.deepEqual(parseQuickDurationMinutes('1w 1d'), { valid: true, minutes: 48 * 60 });
    assert.equal(parseQuickDurationMinutes('-10m').valid, false);
    assert.equal(parseQuickDurationMinutes('abc').valid, false);
  });

  it('computes bar percentages and summary text within estimate', () => {
    const m = computeTimeTrackingBarModel({
      loggedMinutes: 150,
      originalMinutes: 480,
      remainingEstimateMinutes: null,
      categories: { development_minutes: 120, qa_minutes: 30, bug_fix_minutes: 0 },
    });
    assert.equal(m.remainingMinutes, 330);
    assert.equal(m.isOverEstimate, false);
    assert.equal(m.summaryText, '2h 30m logged · 5h 30m remaining');
    assert.equal(m.loggedPct, 31);
    assert.equal(m.remainingPct, 69);
    assert.deepEqual(m.categories, {
      development_minutes: 120,
      qa_minutes: 30,
      bug_fix_minutes: 0,
    });
  });

  it('computes overrun state and respects explicit remaining estimate', () => {
    const overrun = computeTimeTrackingBarModel({
      loggedMinutes: 150,
      originalMinutes: 120,
      remainingEstimateMinutes: null,
    });
    assert.equal(overrun.isOverEstimate, true);
    assert.equal(overrun.overByMinutes, 30);
    assert.equal(overrun.summaryText, '2h 30m logged · 30m over estimate');

    const frozen = computeTimeTrackingBarModel({
      loggedMinutes: 150,
      originalMinutes: 120,
      remainingEstimateMinutes: 45,
    });
    assert.equal(frozen.isOverEstimate, true);
    assert.equal(frozen.remainingMinutes, 45);
    assert.equal(frozen.summaryText, '2h 30m logged · 45m remaining');
  });

  it('computes UI permissions for Original/Remaining vs QA-only role', () => {
    assert.deepEqual(
      canEditTaskEstimatesUi({
        currentEmpId: 40,
        isAdmin: false,
        isProjectManager: false,
        leadEmployeeId: 20,
        assigneeIds: [30],
        qaAssigneeId: 40,
        isCompleted: false,
      }),
      { canEditOriginalRemaining: false, canEditQa: true },
    );

    assert.deepEqual(
      canEditTaskEstimatesUi({
        currentEmpId: 30,
        isAdmin: false,
        isProjectManager: false,
        leadEmployeeId: 20,
        assigneeIds: [30],
        qaAssigneeId: 40,
        isCompleted: true,
      }),
      { canEditOriginalRemaining: false, canEditQa: false },
    );
  });
});
