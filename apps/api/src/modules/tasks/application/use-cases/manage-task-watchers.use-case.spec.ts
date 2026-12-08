import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import {
  TaskPermissionDeniedError,
  TaskWatcherValidationError,
} from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import {
  AddTaskWatcherUseCase,
  ListTaskWatchersUseCase,
  ListWatcherCandidatesUseCase,
  RemoveTaskWatcherUseCase,
  UnwatchTaskSelfUseCase,
  WatchTaskSelfUseCase,
} from './manage-task-watchers.use-case';
import { MoveTaskStageUseCase } from './move-task-stage.use-case';
import { UpdateTaskUseCase } from './update-task.use-case';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 50,
    task_code: 'TSK-2026-0050',
    title: 'Implement watchers',
    description: null,
    priority: 'medium',
    stage: 'in_progress',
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
    qa_assignee_id: 11,
    qa_assignee_name: 'QA User',
    lead_employee_id: 12,
    lead_employee_name: 'Dev User',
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
      { task_assignee_id: 1, task_id: 50, employee_id: 12, name: 'Dev User', email: 'dev@x.com', avatar_url: null },
    ],
    ...overrides,
  };
}

describe('TaskWatchers use cases & notifications', () => {
  function makeMocks(taskOverride: Partial<TaskEntity> = {}) {
    const task = makeTask(taskOverride);
    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({ task, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const watcherRepo: jest.Mocked<TaskWatcherRepositoryPort> = {
      listByTaskId: jest.fn().mockResolvedValue([
        {
          employee_id: 12,
          name: 'Dev User',
          role_name: 'Developer',
          profile_picture: null,
          added_by: 1,
          created_at: new Date(),
        },
      ]),
      listWatcherIds: jest.fn().mockResolvedValue([12, 30, 99]),
      isWatching: jest.fn().mockResolvedValue(true),
      addWatcher: jest.fn().mockResolvedValue({
        added: true,
        watchers: [
          {
            employee_id: 12,
            name: 'Dev User',
            role_name: 'Developer',
            profile_picture: null,
            added_by: 1,
            created_at: new Date(),
          },
          {
            employee_id: 30,
            name: 'PM Watcher',
            role_name: 'Member',
            profile_picture: null,
            added_by: 20,
            created_at: new Date(),
          },
        ],
      }),
      addWatchersBulk: jest.fn().mockResolvedValue(undefined),
      removeWatcher: jest.fn().mockResolvedValue({ removed: true, watchers: [] }),
      listProjectEligibleWatcherCandidates: jest.fn().mockResolvedValue([
        { emp_id: 20, name: 'PM', role_name: 'Manager', profile_picture: null },
        { emp_id: 30, name: 'Member', role_name: 'Dev', profile_picture: null },
      ]),
      isActiveEmployee: jest.fn().mockResolvedValue(true),
      isEmployeeInProject: jest.fn().mockResolvedValue(true),
      getEmployeeName: jest.fn().mockResolvedValue('Actor Name'),
    };

    const taskAudience = {
      filterViewableEmployeeIds: jest
        .fn()
        .mockImplementation(async (_tid: number, ids: number[]) => ids.filter((id) => id !== 99)),
      getTaskProjectAndViewers: jest.fn().mockResolvedValue({
        project_id: task.project_id,
        viewer_emp_ids: [1, 11, 12, 20, 30],
      }),
      getMentionableEmployees: jest.fn().mockResolvedValue([
        { emp_id: 12, name: 'Dev User', role_name: 'Developer', profile_picture: null },
      ]),
    } as unknown as jest.Mocked<TaskAudienceService>;

    return { task, getTaskDetail, watcherRepo, taskAudience };
  }

  it('returns watchers, is_watching, and can_manage=true only for Admin or project PM', async () => {
    const { getTaskDetail, watcherRepo } = makeMocks();
    const uc = new ListTaskWatchersUseCase(getTaskDetail, watcherRepo);

    const asMember = await uc.execute(50, 12, false);
    expect(asMember.is_watching).toBe(true);
    expect(asMember.can_manage).toBe(false);

    const asPm = await uc.execute(50, 20, false);
    expect(asPm.can_manage).toBe(true);

    const asAdmin = await uc.execute(50, 999, true);
    expect(asAdmin.can_manage).toBe(true);
  });

  it('restricts candidate lookup and add/remove watcher to Admin or project PM and enforces visibility', async () => {
    const { getTaskDetail, watcherRepo, taskAudience } = makeMocks();

    const candidatesUc = new ListWatcherCandidatesUseCase(getTaskDetail, watcherRepo, taskAudience);
    await expect(candidatesUc.execute(50, 12, false)).rejects.toThrow(TaskPermissionDeniedError);
    await expect(candidatesUc.execute(50, 20, false)).resolves.toHaveLength(2);

    const addUc = new AddTaskWatcherUseCase(getTaskDetail, watcherRepo, taskAudience);
    await expect(
      addUc.execute({ taskId: 50, employeeId: 30, actorEmpId: 12, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    watcherRepo.isEmployeeInProject.mockResolvedValueOnce(false);
    await expect(
      addUc.execute({ taskId: 50, employeeId: 88, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(TaskWatcherValidationError);

    const added = await addUc.execute({ taskId: 50, employeeId: 30, actorEmpId: 20, isAdmin: false });
    expect(added.watchers).toHaveLength(2);

    const removeUc = new RemoveTaskWatcherUseCase(getTaskDetail, watcherRepo, taskAudience);
    await expect(
      removeUc.execute({ taskId: 50, employeeId: 30, actorEmpId: 12, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);
    await removeUc.execute({ taskId: 50, employeeId: 30, actorEmpId: 20, isAdmin: false });
    expect(watcherRepo.removeWatcher).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 50, employeeId: 30, actorEmpId: 20 }),
    );
  });

  it('allows any viewer to watch/unwatch themselves idempotently with task history note', async () => {
    const { getTaskDetail, watcherRepo, taskAudience } = makeMocks();
    const watchSelf = new WatchTaskSelfUseCase(getTaskDetail, watcherRepo, taskAudience);
    const unwatchSelf = new UnwatchTaskSelfUseCase(getTaskDetail, watcherRepo, taskAudience);

    await watchSelf.execute(50, 12, false);
    expect(watcherRepo.addWatcher).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 50,
        employeeId: 12,
        addedBy: 12,
        historyNote: 'Actor Name started watching',
      }),
    );

    await unwatchSelf.execute(50, 12, false);
    expect(watcherRepo.removeWatcher).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 50,
        employeeId: 12,
        historyNote: 'Actor Name stopped watching',
      }),
    );
  });

  it('notifies viewable watchers on stage change excluding actor, unviewable users, and already-notified users', async () => {
    const { task, watcherRepo, taskAudience } = makeMocks({ stage: 'in_progress' });
    // Watchers: 12 (actor), 11 (QA already notified via task_qa_ready), 30 (viewable watcher), 99 (lost access)
    watcherRepo.listWatcherIds.mockResolvedValue([12, 11, 30, 99]);

    const taskRepo = {
      findById: jest.fn().mockResolvedValue(task),
      getTaskProjectManagerId: jest.fn().mockResolvedValue(20),
      moveStage: jest.fn().mockResolvedValue({ ...task, stage: 'in_qa' }),
    } as unknown as TaskRepositoryPort;

    const approverResolver = {
      getAdminApproverIds: jest.fn().mockResolvedValue([1]),
    } as any;

    const notifications = {
      execute: jest.fn().mockResolvedValue(undefined),
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    const moveUc = new MoveTaskStageUseCase(
      taskRepo,
      approverResolver,
      notifications,
      watcherRepo,
      taskAudience,
    );

    await moveUc.execute({
      taskId: 50,
      targetStage: 'requested',
      actorEmpId: 12,
      actorName: 'Dev User',
      isAdmin: false,
    });
    await new Promise((r) => setTimeout(r, 15));

    const watcherCall = notifications.executeMany.mock.calls.find(
      (call: any[]) => call[0]?.[0]?.kind === 'task_stage_changed',
    );
    expect(watcherCall).toBeDefined();
    expect(watcherCall[0].map((n: any) => n.recipient_id)).toEqual([30]);
  });

  it('notifies viewable watchers on due-date or assignee updates deduplicating newly assigned users and actor', async () => {
    const { task, watcherRepo, taskAudience } = makeMocks({ stage: 'assigned', due_date: '2026-12-10' });
    // Watchers: 20 (actor PM), 31 (newly added assignee), 30 (viewable watcher), 99 (lost access)
    watcherRepo.listWatcherIds.mockResolvedValue([20, 31, 30, 99]);

    const updatedTask = makeTask({
      stage: 'assigned',
      due_date: '2026-12-15',
      assignees: [
        { task_assignee_id: 1, task_id: 50, employee_id: 12, name: 'Dev User', email: 'dev@x.com', avatar_url: null },
        { task_assignee_id: 2, task_id: 50, employee_id: 31, name: 'New Dev', email: 'new@x.com', avatar_url: null },
      ],
    });

    const taskRepo = {
      findById: jest.fn().mockResolvedValue({ ...task, has_sub_tasks: true }),
      updateTask: jest.fn().mockResolvedValue(updatedTask),
    } as unknown as TaskRepositoryPort;

    const employeeDirectory = {
      validateActiveEmployees: jest.fn().mockResolvedValue(true),
    } as any;

    const notifications = {
      execute: jest.fn().mockResolvedValue(undefined),
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    const updateUc = new UpdateTaskUseCase(
      taskRepo,
      employeeDirectory,
      notifications,
      watcherRepo,
      taskAudience,
    );

    await updateUc.execute({
      taskId: 50,
      due_date: '2026-12-15',
      assignee_ids: [12, 31],
      actor_emp_id: 20,
    });

    const watcherCall = notifications.executeMany.mock.calls.find(
      (call: any[]) => call[0]?.[0]?.kind === 'task_updated',
    );
    expect(watcherCall).toBeDefined();
    expect(watcherCall[0].map((n: any) => n.recipient_id)).toEqual([30]);
  });
});
