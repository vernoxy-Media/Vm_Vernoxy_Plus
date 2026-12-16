import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORY_POINT_SUGGESTIONS,
  canEditStoryPointsRole,
  computeStoryPointsSummary,
  formatStoryPoints,
  parseStoryPointsInput,
} from './story-points';

describe('story-points utility', () => {
  it('exposes the standard suggestion chips', () => {
    assert.deepEqual([...STORY_POINT_SUGGESTIONS], [1, 2, 3, 5, 8, 13, 21]);
  });

  it('parses empty inputs as null and validates range & precision', () => {
    assert.deepEqual(parseStoryPointsInput(null), { valid: true, value: null });
    assert.deepEqual(parseStoryPointsInput(''), { valid: true, value: null });
    assert.deepEqual(parseStoryPointsInput('   '), { valid: true, value: null });
    assert.deepEqual(parseStoryPointsInput('0'), { valid: true, value: 0 });
    assert.deepEqual(parseStoryPointsInput('3.5'), { valid: true, value: 3.5 });
    assert.deepEqual(parseStoryPointsInput('999.9'), { valid: true, value: 999.9 });

    assert.equal(parseStoryPointsInput('-1').valid, false);
    assert.equal(parseStoryPointsInput('1000').valid, false);
    assert.equal(parseStoryPointsInput('1.25').valid, false);
    assert.equal(parseStoryPointsInput('abc').valid, false);
  });

  it('formats integers without decimal noise and keeps tenths', () => {
    assert.equal(formatStoryPoints(null), '');
    assert.equal(formatStoryPoints(undefined), '');
    assert.equal(formatStoryPoints(0), '0');
    assert.equal(formatStoryPoints(5), '5');
    assert.equal(formatStoryPoints('3.5'), '3.5');
  });

  it('totals parent tasks only and avoids floating-point drift', () => {
    const summary = computeStoryPointsSummary([
      { story_points: 1.1, stage: 'assigned', parent_task_id: null },
      { story_points: 2.2, stage: 'hold', parent_task_id: null },
      { story_points: 3, stage: 'in_progress', parent_task_id: null },
      { story_points: 5, stage: 'in_qa', parent_task_id: null },
      { story_points: 8, stage: 'requested', parent_task_id: null },
      { story_points: 13, stage: 'completed', parent_task_id: null },
      { story_points: null, stage: 'assigned', parent_task_id: null },
      // Sub-tasks must be ignored in sprint/backlog totals
      { story_points: 21, stage: 'assigned', parent_task_id: 10 },
      { story_points: 21, stage: 'completed', parent_task_id: 10 },
    ]);

    assert.deepEqual(summary, {
      todo: 3.3,
      in_progress: 16,
      done: 13,
      total: 32.3,
    });
  });
});

describe('canEditStoryPointsRole', () => {
  const base = { currentEmpId: 7, assigneeIds: [3], leadEmployeeId: 4, qaAssigneeId: 5, stage: 'in_progress' };
  it('lets the team on the issue estimate it, like Jira', () => {
    assert.equal(canEditStoryPointsRole({ ...base, isAdmin: true }), true);
    assert.equal(canEditStoryPointsRole({ ...base, isProjectManager: true }), true);
    assert.equal(canEditStoryPointsRole({ ...base, currentEmpId: 3 }), true);
    assert.equal(canEditStoryPointsRole({ ...base, currentEmpId: 4 }), true);
    assert.equal(canEditStoryPointsRole({ ...base, currentEmpId: 5 }), true);
  });
  it('denies everyone else, and locks approved tasks', () => {
    assert.equal(canEditStoryPointsRole(base), false);
    assert.equal(canEditStoryPointsRole({ ...base, currentEmpId: null }), false);
    assert.equal(canEditStoryPointsRole({ ...base, isAdmin: true, stage: 'completed' }), false);
  });
});
