import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressSegments,
  groupIssuesForReleaseNotes,
  isAfterDeadline,
  type ReleaseNoteIssue,
} from './release-notes';

describe('release-notes helpers', () => {
  it('computes progress segments accurately by issue count and story points', () => {
    const prog = {
      total_issues: 4,
      done_issues: 1,
      in_progress_issues: 2,
      todo_issues: 1,
      unresolved_issues: 3,
      total_points: 10,
      done_points: 5,
      in_progress_points: 3,
      todo_points: 2,
    };

    assert.deepEqual(computeProgressSegments(prog, 'issues'), {
      donePct: 25,
      inProgressPct: 50,
      todoPct: 25,
      total: 4,
    });
    assert.deepEqual(computeProgressSegments(prog, 'points'), {
      donePct: 50,
      inProgressPct: 30,
      todoPct: 20,
      total: 10,
    });
    assert.deepEqual(
      computeProgressSegments({ ...prog, total_issues: 0, total_points: 0 }, 'issues'),
      { donePct: 0, inProgressPct: 0, todoPct: 0, total: 0 },
    );
  });

  it('knows a release date after the project deadline', () => {
    assert.equal(isAfterDeadline('2027-02-01', '2027-01-31'), true);
    assert.equal(isAfterDeadline('2027-01-31', '2027-01-31T00:00:00.000Z'), false);
    assert.equal(isAfterDeadline('', '2027-01-31'), false);
    assert.equal(isAfterDeadline('2027-02-01', null), false);
  });

  it('groups release note issues into Story, Task, and Bug', () => {
    const mk = (id: number, code: string): ReleaseNoteIssue => ({
      task_id: id,
      task_code: `PRJ-${id}`,
      title: `Issue ${id}`,
      stage: 'completed',
      priority: 'medium',
      issue_type_code: code,
      issue_type_label: code,
      story_points: 2,
      assignees: [],
      epic_key: null,
      epic_name: null,
    });

    const grouped = groupIssuesForReleaseNotes([
      mk(1, 'story'),
      mk(2, 'bug'),
      mk(3, 'task'),
      mk(4, 'other'),
    ]);
    assert.equal(grouped.story.length, 1);
    assert.equal(grouped.bug.length, 1);
    assert.equal(grouped.task.length, 2);
  });
});
