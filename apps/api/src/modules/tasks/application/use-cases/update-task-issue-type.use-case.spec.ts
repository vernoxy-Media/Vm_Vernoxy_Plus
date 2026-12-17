import { AssigneeValidationError, TaskCompletedLockedError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import { UpdateTaskIssueTypeUseCase } from './update-task-issue-type.use-case';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 1,
    task_code: 'TSK-2026-0001',
    title: 'Sample issue',
    description: null,
    priority: 'medium',
    task_type_id: 1,
    task_type_label: 'Development',
    issue_type_id: null,
    issue_type_code: 'task',
    issue_type_label: 'Task',
    due_date: null,
    start_date: null,
    allocated_minutes: 60,
    stage: 'in_progress',
    review_note: null,
    hold_reason: null,
    source: 'project',
    parent_task_id: null,
    project_id: 10,
    project_manager_id: 20,
    lead_employee_id: 30,
    qa_assignee_id: 40,
    story_points: null,
    has_sub_tasks: false,
    other_task_type: null,
    sub_tasks_count: 0,
    sub_tasks: [],
    started_at: null,
    actual_minutes: 0,
    is_timer_running: false,
    timer_started_at: null,
    work_logs: [],
    requested_at: null,
    completed_at: null,
    completed_by: null,
    completed_by_name: null,
    self_approved: false,
    row_version: 1,
    created_at: new Date('2026-12-01T00:00:00Z'),
    created_by: 20,
    created_by_name: 'PM',
    assignees: [
      {
        task_assignee_id: 1,
        task_id: 1,
        employee_id: 50,
        name: 'Dev',
        email: 'dev@example.com',
        avatar_url: null,
      },
    ],
    ...overrides,
  };
}

describe('UpdateTaskIssueTypeUseCase', () => {
  function setup(taskOverrides: Partial<TaskEntity> = {}) {
    const task = makeTask(taskOverrides);
    const getDetail = {
      execute: jest.fn().mockResolvedValue({ task, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const repo: Partial<TaskRepositoryPort> = {
      getIssueTypeOption: jest.fn().mockImplementation(async (id: number) => {
        if (id === 101) return { lookup_id: 101, code: 'story', label: 'Story' };
        if (id === 102) return { lookup_id: 102, code: 'task', label: 'Task' };
        if (id === 103) return { lookup_id: 103, code: 'bug', label: 'Bug' };
        return null;
      }),
      updateTask: jest.fn().mockImplementation(async (_id, input) => ({
        ...task,
        issue_type_id: input.issue_type_id,
        issue_type_code: input.issue_type_id === 101 ? 'story' : input.issue_type_id === 103 ? 'bug' : 'task',
        issue_type_label: input.issue_type_id === 101 ? 'Story' : input.issue_type_id === 103 ? 'Bug' : 'Task',
      })),
    };

    const useCase = new UpdateTaskIssueTypeUseCase(getDetail, repo as TaskRepositoryPort);
    return { task, repo, useCase };
  }

  it('allows assignee, QA, lead, project PM, or admin to change issue type and records clean history', async () => {
    for (const actor of [
      { actorEmpId: 50, isAdmin: false }, // assignee
      { actorEmpId: 40, isAdmin: false }, // QA
      { actorEmpId: 30, isAdmin: false }, // lead
      { actorEmpId: 20, isAdmin: false }, // PM
      { actorEmpId: 999, isAdmin: true }, // admin
    ]) {
      const { repo, useCase } = setup();
      const updated = await useCase.execute({
        taskId: 1,
        issueTypeId: 101,
        ...actor,
      });
      expect(updated.issue_type_code).toBe('story');
      expect(repo.updateTask).toHaveBeenCalledWith(1, {
        issue_type_id: 101,
        issue_type_history_note: 'Issue type: Task → Story',
        updated_by: actor.actorEmpId,
      });
    }
  });

  it('rejects outsiders who are not admin, PM, assignee, lead, or QA', async () => {
    const { repo, useCase } = setup();
    await expect(
      useCase.execute({ taskId: 1, issueTypeId: 101, actorEmpId: 888, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);
    expect(repo.updateTask).not.toHaveBeenCalled();
  });

  it('rejects changing issue type on a completed task', async () => {
    const { useCase } = setup({ stage: 'completed' });
    await expect(
      useCase.execute({ taskId: 1, issueTypeId: 101, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(TaskCompletedLockedError);
  });

  it('rejects changing issue type on a sub-task', async () => {
    const { useCase } = setup({ parent_task_id: 99, issue_type_code: 'subtask', issue_type_label: 'Sub-task' });
    await expect(
      useCase.execute({ taskId: 1, issueTypeId: 101, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
  });

  it('rejects unknown issueTypeId', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({ taskId: 1, issueTypeId: 777, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
  });

  it('returns no-op without calling updateTask when issueTypeId is unchanged', async () => {
    const { task, repo, useCase } = setup({ issue_type_id: 103, issue_type_code: 'bug', issue_type_label: 'Bug' });
    const res = await useCase.execute({ taskId: 1, issueTypeId: 103, actorEmpId: 50, isAdmin: false });
    expect(res).toBe(task);
    expect(repo.updateTask).not.toHaveBeenCalled();
  });

  it('clears back to default Task when issueTypeId is null', async () => {
    const { repo, useCase } = setup({ issue_type_id: 103, issue_type_code: 'bug', issue_type_label: 'Bug' });
    await useCase.execute({ taskId: 1, issueTypeId: null, actorEmpId: 50, isAdmin: false });
    expect(repo.updateTask).toHaveBeenCalledWith(1, {
      issue_type_id: null,
      issue_type_history_note: 'Issue type: Bug → Task',
      updated_by: 50,
    });
  });
});
