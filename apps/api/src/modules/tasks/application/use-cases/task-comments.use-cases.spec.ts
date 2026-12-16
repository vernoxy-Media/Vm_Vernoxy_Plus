import { TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { TaskCommentEntity } from '../../domain/entities/task-comment.entity';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { TaskAudienceService } from '../services/task-audience.service';
import { CreateTaskCommentUseCase } from './create-task-comment.use-case';
import { DeleteTaskCommentUseCase } from './delete-task-comment.use-case';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import { UpdateTaskCommentUseCase } from './update-task-comment.use-case';

describe('TaskComments use cases', () => {
  const completedTask = {
    task_id: 42,
    task_code: 'TSK-2026-0042',
    title: 'Completed API task',
    stage: 'completed',
    project_id: 7,
    lead_employee_id: 10,
    qa_assignee_id: 11,
    assignees: [{ employee_id: 12, name: 'Dev', email: 'dev@x.com', avatar_url: null }],
  };

  function makeComment(overrides: Partial<TaskCommentEntity> = {}): TaskCommentEntity {
    return {
      comment_id: 1,
      task_id: 42,
      parent_comment_id: null,
      author_emp_id: 12,
      author_name: 'Dev',
      author_avatar: null,
      body: 'Looks good',
      mentioned_emp_ids: [10],
      mentioned_employees: [{ emp_id: 10, name: 'Lead' }],
      attachments: [],
      reactions: [],
      is_edited: false,
      edited_at: null,
      created_at: new Date(),
      updated_at: null,
      replies: [],
      ...overrides,
    };
  }

  function makeMocks(taskOverride: Record<string, unknown> = {}) {
    const getTaskDetail = {
      execute: jest
        .fn()
        .mockResolvedValue({ task: { ...completedTask, ...taskOverride }, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const repo: jest.Mocked<TaskCommentRepositoryPort> = {
      listByTaskId: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(makeComment()),
      createComment: jest.fn().mockImplementation(async (input) =>
        makeComment({
          comment_id: 101,
          author_emp_id: input.author_emp_id,
          body: input.body,
          mentioned_emp_ids: input.mentioned_emp_ids,
          parent_comment_id: input.parent_comment_id,
        }),
      ),
      updateComment: jest.fn().mockImplementation(async (_id, input) =>
        makeComment({
          body: input.body,
          mentioned_emp_ids: input.mentioned_emp_ids,
          is_edited: true,
        }),
      ),
      softDeleteComment: jest.fn().mockResolvedValue(undefined),
      toggleReaction: jest.fn().mockResolvedValue({ added: true, comments_reactions: [] }),
      getTaskViewerContext: jest.fn().mockResolvedValue({
        task_id: 42,
        project_id: 7,
        participant_ids: [10, 11, 12],
      }),
      getActiveEmployeesByIds: jest.fn().mockResolvedValue([]),
      getEmployeeName: jest.fn().mockResolvedValue('Dev'),
    };

    const taskAudience = {
      filterViewableEmployeeIds: jest
        .fn()
        .mockImplementation(async (_tid: number, ids: number[]) => ids.filter((id) => id !== 99)),
      getTaskProjectAndViewers: jest.fn().mockResolvedValue({
        project_id: (taskOverride.project_id as number | null | undefined) ?? 7,
        viewer_emp_ids: [10, 11, 12],
      }),
      getMentionableEmployees: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<TaskAudienceService>;

    const notifications = {
      execute: jest.fn(),
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    const watcherRepo: jest.Mocked<TaskWatcherRepositoryPort> = {
      listByTaskId: jest.fn().mockResolvedValue([]),
      listWatcherIds: jest.fn().mockResolvedValue([10, 11, 12, 25]),
      isWatching: jest.fn().mockResolvedValue(false),
      addWatcher: jest.fn().mockResolvedValue({ added: true, watchers: [] }),
      addWatchersBulk: jest.fn().mockResolvedValue(undefined),
      removeWatcher: jest.fn().mockResolvedValue({ removed: true, watchers: [] }),
      listProjectEligibleWatcherCandidates: jest.fn().mockResolvedValue([]),
      isActiveEmployee: jest.fn().mockResolvedValue(true),
      isEmployeeInProject: jest.fn().mockResolvedValue(true),
      getEmployeeName: jest.fn().mockResolvedValue('Dev'),
    };

    return { getTaskDetail, repo, taskAudience, notifications, watcherRepo };
  }

  it('allows commenting on a completed task, skips unviewable recipients, and deduplicates notifications', async () => {
    const { getTaskDetail, repo, taskAudience, notifications } = makeMocks();
    const uc = new CreateTaskCommentUseCase(getTaskDetail, repo, taskAudience, notifications);

    const res = await uc.execute({
      taskId: 42,
      body: 'Post-completion note for @Lead',
      mentioned_emp_ids: [10, 99],
      actor_emp_id: 12,
      is_admin: false,
    });

    expect(res.comment.comment_id).toBe(101);
    expect(res.project_id).toBe(7);
    expect(getTaskDetail.execute).toHaveBeenCalledWith(42, 12, false);
    expect(notifications.executeMany).toHaveBeenCalledTimes(1);
    const sent = notifications.executeMany.mock.calls[0][0];
    expect(sent.map((n: any) => [n.recipient_id, n.kind])).toEqual([
      [10, 'task_comment_mention'],
      [11, 'task_comment_added'],
    ]);
  });

  it('resolves viewer_emp_ids for personal/quick tasks so socket notifications target viewers only', async () => {
    const { getTaskDetail, repo, taskAudience, notifications } = makeMocks({ project_id: null });
    const uc = new CreateTaskCommentUseCase(getTaskDetail, repo, taskAudience, notifications);

    const res = await uc.execute({
      taskId: 42,
      body: 'Private quick task update',
      actor_emp_id: 12,
      is_admin: false,
    });

    expect(res.project_id).toBeNull();
    expect(res.viewer_emp_ids).toEqual([10, 11, 12]);
  });

  it('rejects editing another user comment even if admin', async () => {
    const { getTaskDetail, repo, taskAudience, notifications } = makeMocks();
    const uc = new UpdateTaskCommentUseCase(getTaskDetail, repo, taskAudience, notifications);

    await expect(
      uc.execute({
        taskId: 42,
        commentId: 1,
        body: 'Edited by someone else',
        actor_emp_id: 99,
        is_admin: true,
      }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('author delete preserves replies (cascade=false), while admin delete may cascade', async () => {
    const { getTaskDetail, repo, taskAudience } = makeMocks();
    const uc = new DeleteTaskCommentUseCase(getTaskDetail, repo, taskAudience);

    await expect(uc.execute(42, 1, 99, false)).rejects.toThrow(TaskPermissionDeniedError);

    await expect(uc.execute(42, 1, 12, false)).resolves.toEqual({
      comment_id: 1,
      task_id: 42,
      project_id: 7,
      viewer_emp_ids: [10, 11, 12],
    });
    expect(repo.softDeleteComment).toHaveBeenLastCalledWith(1, 12, false);

    await expect(uc.execute(42, 1, 99, true)).resolves.toEqual({
      comment_id: 1,
      task_id: 42,
      project_id: 7,
      viewer_emp_ids: [10, 11, 12],
    });
    expect(repo.softDeleteComment).toHaveBeenLastCalledWith(1, 99, true);
  });

  it('deduplicates when one person is assignee + watcher + mentioned (gets ONE mention notification) and never notifies actor', async () => {
    const { getTaskDetail, repo, taskAudience, notifications, watcherRepo } = makeMocks();
    // emp 12 is assignee (actor), watcher, AND mentioned in the same comment -> must get 0 notifications
    // emp 10 is lead, watcher, AND mentioned -> must get exactly ONE notification (task_comment_mention)
    // emp 11 is QA & watcher -> gets ONE task_comment_added
    // emp 25 is watcher only -> gets ONE task_comment_added
    watcherRepo.listWatcherIds.mockResolvedValue([10, 11, 12, 25]);
    const uc = new CreateTaskCommentUseCase(
      getTaskDetail,
      repo,
      taskAudience,
      notifications,
      watcherRepo,
    );

    await uc.execute({
      taskId: 42,
      body: 'Checking @Lead and @Self',
      mentioned_emp_ids: [10, 12, 99],
      actor_emp_id: 12,
      is_admin: false,
    });

    expect(notifications.executeMany).toHaveBeenCalledTimes(1);
    const sent = notifications.executeMany.mock.calls[0][0] as Array<{
      recipient_id: number;
      kind: string;
    }>;
    expect(sent.find((n) => n.recipient_id === 12)).toBeUndefined();
    expect(sent.filter((n) => n.recipient_id === 10)).toEqual([
      expect.objectContaining({ recipient_id: 10, kind: 'task_comment_mention' }),
    ]);
    expect(sent.map((n) => [n.recipient_id, n.kind])).toEqual([
      [10, 'task_comment_mention'],
      [11, 'task_comment_added'],
      [25, 'task_comment_added'],
    ]);
    expect(watcherRepo.addWatchersBulk).toHaveBeenCalledWith({
      taskId: 42,
      employeeIds: [12, 10],
      addedBy: 12,
    });
  });
});
