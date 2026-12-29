import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canConvertQuickTask,
  canReopenTask,
  canReporterApprove,
  projectApproverNote,
} from './task-quick-reopen';

describe('task-quick-reopen helpers', () => {
  it('names the approver of a project task', () => {
    const members = [{ emp_id: 1, name: 'Asha Patel' }, { emp_id: 2, name: 'Ravi Shah' }];
    assert.match(projectApproverNote({ is_pm: false, project_manager_id: 1, members }), /^Asha Patel \(Project Manager\) or an Admin/);
    assert.match(projectApproverNote({ is_pm: true, project_manager_id: 2, members }), /^You manage this project/);
    assert.match(projectApproverNote({ is_pm: false, members }), /^The Project Manager or an Admin/);
  });

  it('allows self-approval only for personal quick tasks and blocks self-approval on project tasks', () => {
    assert.equal(
      canReporterApprove({
        currentEmpId: 5,
        createdBy: 5,
        projectId: null,
        source: 'quick',
        assigneeIds: [5],
      }),
      true,
    );
    assert.equal(
      canReporterApprove({
        currentEmpId: 5,
        createdBy: 5,
        projectId: 10,
        source: 'quick',
        assigneeIds: [5],
      }),
      false,
    );
    assert.equal(
      canReporterApprove({
        currentEmpId: 5,
        createdBy: 5,
        projectId: 10,
        source: 'quick',
        assigneeIds: [8],
      }),
      true,
    );
  });

  it('restricts Reopen to completed issues and Reporter / PM / Admin', () => {
    assert.equal(canReopenTask({ stage: 'in_progress', isAdmin: true }), false);
    assert.equal(canReopenTask({ stage: 'completed', currentEmpId: 7, createdBy: 7 }), true);
    assert.equal(canReopenTask({ stage: 'completed', currentEmpId: 9, createdBy: 7 }), false);
    assert.equal(canReopenTask({ stage: 'completed', isManagerOrApprover: true, currentEmpId: 9, createdBy: 7 }), true);
  });

  it('allows converting only non-completed personal quick tasks by Reporter or Admin', () => {
    assert.equal(
      canConvertQuickTask({ stage: 'in_progress', source: 'quick', projectId: null, currentEmpId: 3, createdBy: 3 }),
      true,
    );
    assert.equal(
      canConvertQuickTask({ stage: 'completed', source: 'quick', projectId: null, currentEmpId: 3, createdBy: 3 }),
      false,
    );
    assert.equal(
      canConvertQuickTask({ stage: 'in_progress', source: 'quick', projectId: 4, currentEmpId: 3, createdBy: 3 }),
      false,
    );
  });
});
