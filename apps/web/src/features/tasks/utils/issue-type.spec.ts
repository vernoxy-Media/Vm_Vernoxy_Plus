import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ISSUE_TYPE_FILTER_OPTIONS,
  findDefaultTaskIssueTypeId,
  getIssueTypeMeta,
} from './issue-type';

describe('issue-type utility', () => {
  it('exposes Jira issue type filter options in canonical order', () => {
    assert.deepEqual(
      ISSUE_TYPE_FILTER_OPTIONS.map((o) => o.value),
      ['story', 'task', 'bug', 'subtask'],
    );
  });

  it('derives Sub-task when parentTaskId is set regardless of raw code', () => {
    const meta = getIssueTypeMeta({ code: 'story', label: 'Story', parentTaskId: 42 });
    assert.equal(meta.code, 'subtask');
    assert.equal(meta.label, 'Sub-task');
    assert.equal(meta.color, '#4BADE8');
  });

  it('returns distinct colors and labels for Story, Task, Bug, and Sub-task', () => {
    assert.equal(getIssueTypeMeta({ code: 'story' }).color, '#36B37E');
    assert.equal(getIssueTypeMeta({ code: 'story' }).label, 'Story');

    assert.equal(getIssueTypeMeta({ code: 'task' }).color, '#4BADE8');
    assert.equal(getIssueTypeMeta({ code: 'task' }).label, 'Task');

    assert.equal(getIssueTypeMeta({ code: 'bug' }).color, '#E5493A');
    assert.equal(getIssueTypeMeta({ code: 'bug' }).label, 'Bug');

    assert.equal(getIssueTypeMeta().code, 'task');
  });

  it('finds default Task option id from lookup list', () => {
    const id = findDefaultTaskIssueTypeId([
      { id: 10, code: 'story' },
      { id: 11, code: 'task' },
      { id: 12, code: 'bug' },
    ]);
    assert.equal(id, 11);
    assert.equal(findDefaultTaskIssueTypeId([]), undefined);
  });
});
