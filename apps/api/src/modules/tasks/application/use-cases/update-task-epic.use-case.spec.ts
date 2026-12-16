import { AssigneeValidationError, TaskCompletedLockedError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import { UpdateTaskEpicUseCase } from './update-task-epic.use-case';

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
    epic_id: null,
    epic_key: null,
    epic_name: null,
    epic_color: null,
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

describe('UpdateTaskEpicUseCase', () => {
  function setup(taskOverrides: Partial<TaskEntity> = {}) {
    const task = makeTask(taskOverrides);
    const getDetail = {
      execute: jest.fn().mockResolvedValue({ task, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const taskRepo: Partial<TaskRepositoryPort> = {
      updateTask: jest.fn().mockImplementation(async (_id, input) => ({
        ...task,
        epic_id: input.epic_id,
        epic_key: input.epic_id ? 'PRJ-E1' : null,
        epic_name: input.epic_id ? 'Auth' : null,
        epic_color: input.epic_id ? '#6554C0' : null,
      })),
    };

    const epicRepo: Partial<ProjectEpicRepositoryPort> = {
      findSummaryById: jest.fn().mockImplementation(async (id: number) => {
        if (id === 5) {
          return {
            epic_id: 5,
            project_id: 10,
            epic_key: 'PRJ-E1',
            name: 'Auth',
            color: '#6554C0',
            status_category: 'todo',
            start_date: null,
            due_date: null,
          };
        }
        if (id === 9) {
          return {
            epic_id: 9,
            project_id: 99,
            epic_key: 'OTH-E1',
            name: 'Other Project',
            color: '#0052CC',
            status_category: 'todo',
            start_date: null,
            due_date: null,
          };
        }
        return null;
      }),
    };

    const useCase = new UpdateTaskEpicUseCase(
      getDetail,
      taskRepo as TaskRepositoryPort,
      epicRepo as ProjectEpicRepositoryPort,
    );

    return { task, taskRepo, useCase };
  }

  it('allows assignee, lead, QA, PM, and admin to assign and clear epic', async () => {
    for (const actor of [
      { actorEmpId: 50, isAdmin: false },
      { actorEmpId: 40, isAdmin: false },
      { actorEmpId: 30, isAdmin: false },
      { actorEmpId: 20, isAdmin: false },
      { actorEmpId: 999, isAdmin: true },
    ]) {
      const { taskRepo, useCase } = setup();
      const updated = await useCase.execute({ taskId: 1, epicId: 5, ...actor });
      expect(updated.epic_id).toBe(5);
      expect(taskRepo.updateTask).toHaveBeenCalledWith(1, {
        epic_id: 5,
        epic_history_note: 'Epic: None → PRJ-E1 (Auth)',
        updated_by: actor.actorEmpId,
      });
    }
  });

  it('rejects outsiders, completed tasks, sub-tasks, and cross-project epics', async () => {
    await expect(
      setup().useCase.execute({ taskId: 1, epicId: 5, actorEmpId: 888, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    await expect(
      setup({ stage: 'completed' }).useCase.execute({ taskId: 1, epicId: 5, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(TaskCompletedLockedError);

    await expect(
      setup({ parent_task_id: 100 }).useCase.execute({ taskId: 1, epicId: 5, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);

    await expect(
      setup().useCase.execute({ taskId: 1, epicId: 9, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
  });
});
