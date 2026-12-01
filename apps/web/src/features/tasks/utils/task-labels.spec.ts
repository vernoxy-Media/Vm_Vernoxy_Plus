import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canEditTaskLabelsRole,
  canManageProjectLabelsRole,
  canShowTaskLabels,
  filterTasksByLabelId,
} from './task-labels';

describe('task-labels helpers', () => {
  it('hides labels on personal and quick tasks and shows only on project tasks', () => {
    assert.equal(canShowTaskLabels(null), false);
    assert.equal(canShowTaskLabels(undefined), false);
    assert.equal(canShowTaskLabels(12), true);
  });

  it('allows only Admin and PM to manage project labels', () => {
    assert.equal(canManageProjectLabelsRole({ isAdmin: true }), true);
    assert.equal(canManageProjectLabelsRole({ isProjectManager: true }), true);
    assert.equal(canManageProjectLabelsRole({ isAdmin: false, isProjectManager: false }), false);
  });

  it('allows Admin, PM, assignees, lead, and QA assignee to attach/detach labels on project tasks', () => {
    assert.equal(
      canEditTaskLabelsRole({ projectId: null, isAdmin: true, currentEmpId: 1 }),
      false,
    );
    assert.equal(
      canEditTaskLabelsRole({ projectId: 5, isAdmin: true, currentEmpId: 1 }),
      true,
    );
    assert.equal(
      canEditTaskLabelsRole({ projectId: 5, isProjectManager: true, currentEmpId: 2 }),
      true,
    );
    assert.equal(
      canEditTaskLabelsRole({ projectId: 5, currentEmpId: 3, assigneeIds: [3, 4] }),
      true,
    );
    assert.equal(
      canEditTaskLabelsRole({ projectId: 5, currentEmpId: 6, leadEmployeeId: 6 }),
      true,
    );
    assert.equal(
      canEditTaskLabelsRole({ projectId: 5, currentEmpId: 7, qaAssigneeId: 7 }),
      true,
    );
    assert.equal(
      canEditTaskLabelsRole({
        projectId: 5,
        currentEmpId: 9,
        assigneeIds: [3],
        leadEmployeeId: 6,
        qaAssigneeId: 7,
      }),
      false,
    );
  });

  it('filters tasks by selected project label ID', () => {
    const items = [
      { task_id: 1, labels: [{ label_id: 10 }] },
      { task_id: 2, labels: [{ label_id: 20 }] },
      { task_id: 3, labels: [] },
    ];
    assert.deepEqual(filterTasksByLabelId(items, 'all').map((x) => x.task_id), [1, 2, 3]);
    assert.deepEqual(filterTasksByLabelId(items, '10').map((x) => x.task_id), [1]);
    assert.deepEqual(filterTasksByLabelId(items, '99').map((x) => x.task_id), []);
  });
});
