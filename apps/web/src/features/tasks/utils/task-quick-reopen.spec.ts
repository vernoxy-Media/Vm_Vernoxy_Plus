import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canConvertQuickTask,
  canReopenTask,
  canReporterApprove,
} from './task-quick-reopen';

describe('task-quick-reopen helpers', () => {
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
