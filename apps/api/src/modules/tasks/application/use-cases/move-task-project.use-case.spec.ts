import { MoveTaskProjectUseCase } from './move-task-project.use-case';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 10,
    task_code: 'SRC-10',
    title: 'Move me',
    description: null,
    priority: 'medium',
    task_type_id: null,
    task_type_label: null,
    due_date: null,
    start_date: null,
    allocated_minutes: null,
    stage: 'in_progress',
    review_note: null,
    requested_at: null,
    completed_at: null,
    completed_by: null,
    self_approved: false,
    project_id: 1,
    project_no: 'PRJ-001',
    project_manager_id: 2,
    row_version: 1,
    created_at: new Date(),
    created_by: 2,
    created_by_name: null,
    completed_by_name: null,
    hold_reason: null,
    source: 'project',
    parent_task_id: null,
    lead_employee_id: null,
    has_sub_tasks: false,
    other_task_type: null,
    started_at: null,
    actual_minutes: 0,
    is_timer_running: false,
    timer_started_at: null,
    work_logs: [],
    sprint_id: 3,
    qa_assignee_id: null,
    story_points: null,
    issue_type_id: null,
    epic_id: 4,
    fix_version_id: null,
    assignees: [],
    sub_tasks: [],
    ...overrides,
  };
}

describe('MoveTaskProjectUseCase', () => {
  it('refuses moving a completed issue', async () => {
    const task = makeTask({ stage: 'completed' });
    const uc = new MoveTaskProjectUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      { getMoveProjectPreview: jest.fn() } as any,
    );
    await expect(
      uc.execute({ taskId: 10, targetProjectId: 2, actorEmpId: 1, isAdmin: true }),
    ).rejects.toThrow(TaskCompletedLockedError);
  });

  it('refuses moving when a timer is running on a sub-task', async () => {
    const task = makeTask({
      sub_tasks: [makeTask({ task_id: 11, parent_task_id: 10, is_timer_running: true })],
    });
    const uc = new MoveTaskProjectUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      { getMoveProjectPreview: jest.fn() } as any,
    );
    await expect(
      uc.execute({ taskId: 10, targetProjectId: 2, actorEmpId: 1, isAdmin: true }),
    ).rejects.toThrow(AssigneeValidationError);
  });

  it('requires PM of BOTH source and target projects (403 if only source PM)', async () => {
    const task = makeTask({ project_manager_id: 2 });
    const preview = {
      task_id: 10,
      task_code: 'SRC-10',
      source_project_id: 1,
      target_project_id: 2,
      target_project_key: 'DST',
      target_project_name: 'Target',
      target_project_manager_id: 99,
      next_key_preview: 'DST-1',
      subtasks_count: 0,
      cleared_sprint_name: 'Sprint 1',
      cleared_epic_name: null,
      cleared_fix_version_name: null,
      cleared_labels: [],
      cleared_components: [],
      cleared_assignees: [],
      cleared_lead_name: null,
      cleared_qa_name: null,
      moved_bugs: ['BUG-2026-001'],
      cleared_bug_assignees: [{ bug_code: 'BUG-2026-001', assignee_name: 'Bob' }],
    };
    const uc = new MoveTaskProjectUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      { getMoveProjectPreview: jest.fn().mockResolvedValue(preview), moveTaskToProject: jest.fn() } as any,
    );
    await expect(
      uc.execute({ taskId: 10, targetProjectId: 2, actorEmpId: 2, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('moves issue when actor is PM of both projects and returns new key', async () => {
    const task = makeTask({ project_manager_id: 2 });
    const preview = {
      task_id: 10,
      task_code: 'SRC-10',
      source_project_id: 1,
      target_project_id: 2,
      target_project_key: 'DST',
      target_project_name: 'Target',
      target_project_manager_id: 2,
      next_key_preview: 'DST-1',
      subtasks_count: 1,
      cleared_sprint_name: 'Sprint 1',
      cleared_epic_name: null,
      cleared_fix_version_name: null,
      cleared_labels: ['backend'],
      cleared_components: [],
      cleared_assignees: [],
      cleared_lead_name: null,
      cleared_qa_name: null,
      moved_bugs: ['BUG-2026-001'],
      cleared_bug_assignees: [],
    };
    const moveRes = {
      task: makeTask({ task_code: 'DST-1', project_id: 2, sprint_id: null, epic_id: null }),
      old_task_code: 'SRC-10',
      new_task_code: 'DST-1',
      source_project_id: 1,
      target_project_id: 2,
      moved_subtask_count: 1,
    };
    const repo = {
      getMoveProjectPreview: jest.fn().mockResolvedValue(preview),
      moveTaskToProject: jest.fn().mockResolvedValue(moveRes),
    } as any;
    const uc = new MoveTaskProjectUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      repo,
    );
    const res = await uc.execute({ taskId: 10, targetProjectId: 2, actorEmpId: 2, isAdmin: false });
    expect(res.new_task_code).toBe('DST-1');
    expect(repo.moveTaskToProject).toHaveBeenCalledWith(10, { target_project_id: 2, actor_emp_id: 2 });
  });
});
