import { UpdateTaskEstimatesUseCase } from './update-task-estimates.use-case';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 1,
    task_code: 'TSK-2026-0001',
    title: 'Sample task',
    description: null,
    priority: 'medium',
    task_type_id: 1,
    task_type_label: null,
    start_date: null,
    due_date: null,
    allocated_minutes: 120,
    remaining_estimate_minutes: null,
    effective_remaining_minutes: 90,
    qa_estimate_minutes: null,
    overrun_notified_at: null,
    is_over_estimate: false,
    stage: 'in_progress',
    review_note: null,
    hold_reason: null,
    source: 'project',
    parent_task_id: null,
    project_id: 5,
    project_manager_id: 10,
    lead_employee_id: 20,
    qa_assignee_id: 40,
    has_sub_tasks: false,
    other_task_type: null,
    sub_tasks_count: 0,
    started_at: null,
    actual_minutes: 30,
    is_timer_running: false,
    timer_started_at: null,
    work_logs: [],
    requested_at: null,
    completed_at: null,
    completed_by: null,
    completed_by_name: null,
    self_approved: false,
    row_version: 1,
    created_at: new Date(),
    created_by: 10,
    created_by_name: 'PM',
    assignees: [
      {
        task_assignee_id: 1,
        task_id: 1,
        employee_id: 30,
        name: 'Dev One',
        email: 'dev@test.local',
        avatar_url: null,
      },
    ],
    ...overrides,
  };
}

describe('UpdateTaskEstimatesUseCase', () => {
  it('allows assignee to update Original and Remaining estimates with history notes', async () => {
    const task = makeTask();
    const updatedTask = makeTask({ allocated_minutes: 180, remaining_estimate_minutes: 100 });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task, history: [] }) } as any;
    const taskRepo = {
      updateTaskEstimates: jest.fn().mockResolvedValue({ task: updatedTask, updatedParent: null }),
    } as any;

    const uc = new UpdateTaskEstimatesUseCase(getDetail, taskRepo);
    const res = await uc.execute({
      taskId: 1,
      allocated_minutes: 180,
      remaining_estimate_minutes: 100,
      actorEmpId: 30,
      isAdmin: false,
    });

    expect(res.task.allocated_minutes).toBe(180);
    expect(taskRepo.updateTaskEstimates).toHaveBeenCalledWith(1, {
      allocated_minutes: 180,
      remaining_estimate_minutes: 100,
      qa_estimate_minutes: undefined,
      overrun_notified_at: undefined,
      actor_emp_id: 30,
      history_notes: [
        'Original estimate updated from 2h to 3h',
        'Remaining estimate updated from None to 1h 40m',
      ],
    });
  });

  it('rejects Original estimate edits on a task with sub-tasks', async () => {
    const parent = makeTask({ has_sub_tasks: true, sub_tasks_count: 2 });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task: parent, history: [] }) } as any;
    const taskRepo = { updateTaskEstimates: jest.fn() } as any;
    const uc = new UpdateTaskEstimatesUseCase(getDetail, taskRepo);

    await expect(
      uc.execute({ taskId: 1, allocated_minutes: 240, actorEmpId: 10, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
    expect(taskRepo.updateTaskEstimates).not.toHaveBeenCalled();
  });

  it('allows QA assignee to edit QA estimate but rejects Original/Remaining for QA-only role', async () => {
    const task = makeTask();
    const getDetail = { execute: jest.fn().mockResolvedValue({ task, history: [] }) } as any;
    const taskRepo = {
      updateTaskEstimates: jest.fn().mockResolvedValue({
        task: makeTask({ qa_estimate_minutes: 60 }),
        updatedParent: null,
      }),
    } as any;
    const uc = new UpdateTaskEstimatesUseCase(getDetail, taskRepo);

    await expect(
      uc.execute({ taskId: 1, qa_estimate_minutes: 60, actorEmpId: 40, isAdmin: false }),
    ).resolves.toBeTruthy();

    await expect(
      uc.execute({ taskId: 1, allocated_minutes: 200, actorEmpId: 40, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);
    await expect(
      uc.execute({ taskId: 1, remaining_estimate_minutes: 50, actorEmpId: 40, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('blocks all estimate edits on completed tasks', async () => {
    const task = makeTask({ stage: 'completed' });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task, history: [] }) } as any;
    const taskRepo = { updateTaskEstimates: jest.fn() } as any;
    const uc = new UpdateTaskEstimatesUseCase(getDetail, taskRepo);

    await expect(
      uc.execute({ taskId: 1, allocated_minutes: 180, actorEmpId: 1, isAdmin: true }),
    ).rejects.toThrow(TaskCompletedLockedError);
  });

  it('clears overrun_notified_at when raising Original estimate above actual_minutes', async () => {
    const task = makeTask({
      allocated_minutes: 60,
      actual_minutes: 90,
      overrun_notified_at: new Date('2026-12-10T10:00:00Z'),
    });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task, history: [] }) } as any;
    const taskRepo = {
      updateTaskEstimates: jest.fn().mockResolvedValue({
        task: makeTask({ allocated_minutes: 120, overrun_notified_at: null }),
        updatedParent: null,
      }),
    } as any;
    const uc = new UpdateTaskEstimatesUseCase(getDetail, taskRepo);

    await uc.execute({ taskId: 1, allocated_minutes: 120, actorEmpId: 10, isAdmin: false });
    expect(taskRepo.updateTaskEstimates).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ overrun_notified_at: null }),
    );
  });
});
