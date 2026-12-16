import { AssigneeValidationError } from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { UpdateTaskUseCase } from './update-task.use-case';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 71,
    task_code: 'TSK-2026-0071',
    title: 'Story points issue',
    description: null,
    priority: 'medium',
    stage: 'assigned',
    task_type_id: 1,
    task_type_label: 'Feature',
    other_task_type: null,
    start_date: '2026-12-01',
    due_date: '2026-12-10',
    allocated_minutes: 120,
    review_note: null,
    hold_reason: null,
    source: 'project',
    parent_task_id: null,
    parent_task_code: null,
    parent_task_title: null,
    has_sub_tasks: false,
    project_id: 7,
    project_no: 'PRJ-7',
    project_name: 'Pulse',
    project_manager_id: 20,
    qa_assignee_id: null,
    qa_assignee_name: null,
    lead_employee_id: null,
    lead_employee_name: null,
    story_points: 3,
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
    created_by: 1,
    created_by_name: 'Admin',
    created_at: new Date(),
    row_version: 1,
    assignees: [
      {
        task_assignee_id: 1,
        task_id: 71,
        employee_id: 12,
        name: 'Dev User',
        email: 'dev@x.com',
        avatar_url: null,
      },
    ],
    ...overrides,
  };
}

describe('UpdateTaskUseCase story_points', () => {
  it('validates story_points, formats history note, and sends NO notifications when story points change', async () => {
    const existing = makeTask({ story_points: 3 });
    const updated = makeTask({ story_points: 5 });

    const taskRepo = {
      findById: jest.fn().mockResolvedValue(existing),
      updateTask: jest.fn().mockResolvedValue(updated),
    } as unknown as TaskRepositoryPort;

    const employeeDirectory = {
      validateActiveEmployees: jest.fn().mockResolvedValue(true),
    } as any;

    const notifications = {
      execute: jest.fn().mockResolvedValue(undefined),
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    const watcherRepo = {
      listWatcherIds: jest.fn().mockResolvedValue([12, 30]),
      getEmployeeName: jest.fn().mockResolvedValue('PM'),
    } as any;

    const taskAudience = {
      filterViewableEmployeeIds: jest.fn().mockResolvedValue([30]),
    } as any;

    const uc = new UpdateTaskUseCase(
      taskRepo,
      employeeDirectory,
      notifications,
      watcherRepo,
      taskAudience,
    );

    const res = await uc.execute({
      taskId: 71,
      story_points: 5,
      actor_emp_id: 20,
    });

    expect(res.story_points).toBe(5);
    expect(taskRepo.updateTask).toHaveBeenCalledWith(
      71,
      expect.objectContaining({
        story_points: 5,
        story_points_history_note: 'Story points: 3 → 5',
      }),
    );
    expect(notifications.execute).not.toHaveBeenCalled();
    expect(notifications.executeMany).not.toHaveBeenCalled();

    await expect(
      uc.execute({ taskId: 71, story_points: -2, actor_emp_id: 20 }),
    ).rejects.toThrow(AssigneeValidationError);
  });
});
