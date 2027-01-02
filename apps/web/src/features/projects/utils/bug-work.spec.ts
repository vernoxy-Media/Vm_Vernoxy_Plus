import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bugEventText, bugTesterId, bugWorkState, pauseReasonText, reopenStatus, workDuration } from './bug-work';

describe('bug work', () => {
  it('shows running, paused and on hold only while the bug is open', () => {
    assert.equal(bugWorkState({ status: 'dev_in_progress', is_timer_running: true }), 'running');
    assert.equal(bugWorkState({ status: 'qa_in_progress', is_timer_running: false }), 'paused');
    assert.equal(bugWorkState({ status: 'ready_for_dev', is_timer_running: false }), null);
    assert.equal(bugWorkState({ status: 'ready_for_dev', on_hold_at: '2026-12-29T10:00:00Z' }), 'on_hold');
    assert.equal(bugWorkState({ status: 'done', on_hold_at: '2026-12-29T10:00:00Z' }), null);
  });

  it('describes timer and hold entries, and leaves status changes alone', () => {
    assert.equal(bugEventText('timer_paused'), 'paused the timer');
    assert.equal(bugEventText('dev_in_progress'), null);
    assert.equal(pauseReasonText('break'), 'Paused for your break');
    assert.equal(pauseReasonText(null), 'Paused');
  });

  it('names the tester: the chosen QA person, or whoever reported the bug', () => {
    assert.equal(bugTesterId({ reported_by: 4, qa_assignee_id: 9 }), 9);
    assert.equal(bugTesterId({ reported_by: 4, qa_assignee_id: null }), 4);
  });

  it('opens only a closed bug again', () => {
    assert.equal(reopenStatus('done'), 'ready_for_dev');
    assert.equal(reopenStatus('not_a_bug'), 'open');
    assert.equal(reopenStatus('qa_in_progress'), null);
  });

  it('writes durations like Jira', () => {
    assert.equal(workDuration(5400), '1h 30m');
    assert.equal(workDuration(7200), '2h');
    assert.equal(workDuration(20), 'less than 1m');
  });
});
