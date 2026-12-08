import {
  TaskLinkConflictError,
  TaskLinkNotFoundError,
  TaskLinkValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { TaskLinkRepositoryPort } from '../../domain/ports/task-link.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import {
  CreateTaskLinkUseCase,
  ListTaskLinksUseCase,
  ListTaskLinkTypesUseCase,
  RemoveTaskLinkUseCase,
  SearchLinkableTasksUseCase,
} from './manage-task-links.use-case';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 10,
    task_code: 'TSK-2026-0010',
    title: 'Source issue',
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
    qa_assignee_id: null,
    qa_assignee_name: null,
    lead_employee_id: 12,
    lead_employee_name: 'Dev',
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
      { task_assignee_id: 1, task_id: 10, employee_id: 12, name: 'Dev', email: 'dev@x.com', avatar_url: null },
    ],
    ...overrides,
  };
}

describe('TaskLinks use cases', () => {
  function makeMocks(taskOverride: Partial<TaskEntity> = {}) {
    const task = makeTask(taskOverride);
    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({ task, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const blocksType = {
      link_type_id: 1,
      code: 'blocks',
      label: 'blocks',
      label_inward: 'is blocked by',
      is_symmetric: false,
    };
    const relatesType = {
      link_type_id: 2,
      code: 'relates_to',
      label: 'relates to',
      label_inward: null,
      is_symmetric: true,
    };

    const linkRepo: jest.Mocked<TaskLinkRepositoryPort> = {
      listLinkTypes: jest.fn().mockResolvedValue([blocksType, relatesType]),
      findLinkTypeById: jest.fn().mockImplementation(async (id: number) =>
        id === 1 ? blocksType : id === 2 ? relatesType : null,
      ),
      findById: jest.fn().mockResolvedValue({
        task_link_id: 55,
        source_task_id: 10,
        target_task_id: 25,
        link_type_id: 1,
        link_type_code: 'blocks',
        label: 'blocks',
        label_inward: 'is blocked by',
      }),
      hasDuplicateLink: jest.fn().mockResolvedValue(false),
      getTaskMeta: jest.fn().mockResolvedValue({
        task_id: 25,
        task_code: 'TSK-2026-0025',
        title: 'Target issue',
        project_id: 8,
        project_manager_id: 20,
        participant_ids: [31, 41],
      }),
      canUserSeeTask: jest.fn().mockResolvedValue(true),
      listByTaskId: jest.fn().mockResolvedValue([]),
      createLink: jest.fn().mockResolvedValue(55),
      softDeleteLink: jest.fn().mockResolvedValue(undefined),
      searchVisibleTasks: jest.fn().mockResolvedValue([]),
      getEmployeeName: jest.fn().mockResolvedValue('PM User'),
    };

    const watcherRepo = {
      listWatcherIds: jest.fn().mockImplementation(async (tid: number) =>
        tid === 10 ? [20, 30, 99] : [30, 41],
      ),
    } as unknown as jest.Mocked<TaskWatcherRepositoryPort>;

    const taskAudience = {
      filterViewableEmployeeIds: jest
        .fn()
        .mockImplementation(async (_tid: number, ids: number[]) => ids.filter((id) => id !== 99)),
      getTaskProjectAndViewers: jest.fn().mockImplementation(async (tid: number) =>
        tid === 10
          ? { project_id: 7, viewer_emp_ids: [1, 12, 20, 30] }
          : { project_id: 8, viewer_emp_ids: [1, 20, 30, 41] },
      ),
    } as unknown as jest.Mocked<TaskAudienceService>;

    const notifications = {
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    return { task, getTaskDetail, linkRepo, watcherRepo, taskAudience, notifications };
  }

  it('lists link types and searches visible issues capped at 20', async () => {
    const { linkRepo } = makeMocks();
    const listTypes = new ListTaskLinkTypesUseCase(linkRepo);
    expect(await listTypes.execute()).toHaveLength(2);

    const searchUc = new SearchLinkableTasksUseCase(linkRepo);
    await searchUc.execute({
      query: '  auth bug  ',
      projectId: 7,
      excludeId: 10,
      actorEmpId: 12,
      isAdmin: false,
    });
    expect(linkRepo.searchVisibleTasks).toHaveBeenCalledWith({
      query: 'auth bug',
      projectId: 7,
      excludeId: 10,
      actorEmpId: 12,
      isAdmin: false,
      limit: 20,
    });
  });

  it('enforces edit permission, counterpart visibility, duplicate checks, dual history, and watcher notifications', async () => {
    const { getTaskDetail, linkRepo, watcherRepo, taskAudience, notifications } = makeMocks();

    const listUc = new ListTaskLinksUseCase(getTaskDetail, linkRepo);
    expect((await listUc.execute(10, 12, false)).can_manage).toBe(false);
    expect((await listUc.execute(10, 20, false)).can_manage).toBe(true);

    const createUc = new CreateTaskLinkUseCase(
      getTaskDetail,
      linkRepo,
      taskAudience,
      notifications,
      watcherRepo,
    );

    // Regular member cannot link
    await expect(
      createUc.execute({
        taskId: 10,
        targetTaskId: 25,
        linkTypeId: 1,
        direction: 'outward',
        actorEmpId: 12,
        isAdmin: false,
      }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    // Self-link rejected
    await expect(
      createUc.execute({
        taskId: 10,
        targetTaskId: 10,
        linkTypeId: 1,
        direction: 'outward',
        actorEmpId: 20,
        isAdmin: false,
      }),
    ).rejects.toThrow(TaskLinkValidationError);

    // Target in invisible project rejected
    linkRepo.canUserSeeTask.mockResolvedValueOnce(false);
    await expect(
      createUc.execute({
        taskId: 10,
        targetTaskId: 25,
        linkTypeId: 1,
        direction: 'outward',
        actorEmpId: 20,
        isAdmin: false,
      }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    // Duplicate (or symmetric reverse duplicate) rejected
    linkRepo.hasDuplicateLink.mockResolvedValueOnce(true);
    await expect(
      createUc.execute({
        taskId: 10,
        targetTaskId: 25,
        linkTypeId: 2,
        direction: 'inward',
        actorEmpId: 20,
        isAdmin: false,
      }),
    ).rejects.toThrow(TaskLinkConflictError);

    // Happy path inward link ("10 is blocked by 25" => source=25, target=10)
    const created = await createUc.execute({
      taskId: 10,
      targetTaskId: 25,
      linkTypeId: 1,
      direction: 'inward',
      actorEmpId: 20,
      isAdmin: false,
    });

    expect(linkRepo.createLink).toHaveBeenCalledWith({
      sourceTaskId: 25,
      targetTaskId: 10,
      linkTypeId: 1,
      actorEmpId: 20,
      sourceHistoryNote: 'Linked "blocks" TSK-2026-0010',
      targetHistoryNote: 'Linked "is blocked by" TSK-2026-0025',
    });
    expect(created.audiences.map((a) => a.task_id)).toEqual([25, 10]);

    // Watcher notifications: 20 (actor) excluded, 99 (unviewable) excluded, 30 & 41 notified once total
    expect(notifications.executeMany).toHaveBeenCalledTimes(1);
    const sent = notifications.executeMany.mock.calls[0][0] as Array<{
      recipient_id: number;
      entity_id: number;
      kind: string;
    }>;
    expect(sent.map((n) => n.recipient_id).sort((a, b) => a - b)).toEqual([30, 41]);
    expect(sent.every((n) => n.kind === 'task_linked')).toBe(true);
  });

  it('soft-deletes links and writes history on both tasks while validating ownership and permissions', async () => {
    const { getTaskDetail, linkRepo, taskAudience } = makeMocks();
    const removeUc = new RemoveTaskLinkUseCase(getTaskDetail, linkRepo, taskAudience);

    await expect(
      removeUc.execute({ taskId: 10, linkId: 55, actorEmpId: 12, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    linkRepo.findById.mockResolvedValueOnce({
      task_link_id: 55,
      source_task_id: 999,
      target_task_id: 888,
      link_type_id: 1,
      link_type_code: 'blocks',
      label: 'blocks',
      label_inward: 'is blocked by',
    });
    await expect(
      removeUc.execute({ taskId: 10, linkId: 55, actorEmpId: 20, isAdmin: false }),
    ).rejects.toThrow(TaskLinkNotFoundError);

    const res = await removeUc.execute({ taskId: 10, linkId: 55, actorEmpId: 20, isAdmin: false });
    expect(linkRepo.softDeleteLink).toHaveBeenCalledWith({
      taskLinkId: 55,
      sourceTaskId: 10,
      targetTaskId: 25,
      actorEmpId: 20,
      sourceHistoryNote: 'Removed link "blocks" TSK-2026-0025',
      targetHistoryNote: 'Removed link "is blocked by" TSK-2026-0010',
    });
    expect(res.audiences.map((a) => a.task_id)).toEqual([10, 25]);
  });
});
