import { TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { TaskCommentEntity } from '../../domain/entities/task-comment.entity';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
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

  function makeMocks() {
    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({ task: completedTask, history: [] }),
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
        makeComment({ body: input.body, mentioned_emp_ids: input.mentioned_emp_ids, is_edited: true }),
      ),
      softDeleteComment: jest.fn().mockResolvedValue(undefined),
      toggleReaction: jest.fn().mockResolvedValue({ added: true, comments_reactions: [] }),
      filterViewableEmployeeIds: jest.fn().mockImplementation(async (_tid, ids: number[]) =>
        ids.filter((id) => id !== 99),
      ),
      getMentionableEmployees: jest.fn().mockResolvedValue([]),
      getEmployeeName: jest.fn().mockResolvedValue('Dev'),
    };

    const notifications = {
      execute: jest.fn(),
      executeMany: jest.fn().mockResolvedValue([]),
    } as any;

    return { getTaskDetail, repo, notifications };
  }

  it('allows commenting on a completed task, skips unviewable recipients, and deduplicates notifications', async () => {
    const { getTaskDetail, repo, notifications } = makeMocks();
    const uc = new CreateTaskCommentUseCase(getTaskDetail, repo, notifications);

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
    // 10 gets mention only (not also comment_added); 99 filtered out as unviewable; 11 gets comment_added; actor 12 skipped
    expect(notifications.executeMany).toHaveBeenCalledTimes(1);
    const sent = notifications.executeMany.mock.calls[0][0];
    expect(sent.map((n: any) => [n.recipient_id, n.kind])).toEqual([
      [10, 'task_comment_mention'],
      [11, 'task_comment_added'],
    ]);
  });

  it('rejects editing another user comment even if admin', async () => {
    const { getTaskDetail, repo, notifications } = makeMocks();
    const uc = new UpdateTaskCommentUseCase(getTaskDetail, repo, notifications);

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

  it('allows an admin to delete another user comment, but rejects non-author non-admin', async () => {
    const { getTaskDetail, repo } = makeMocks();
    const uc = new DeleteTaskCommentUseCase(getTaskDetail, repo);

    await expect(uc.execute(42, 1, 99, false)).rejects.toThrow(TaskPermissionDeniedError);
    await expect(uc.execute(42, 1, 99, true)).resolves.toEqual({
      comment_id: 1,
      task_id: 42,
      project_id: 7,
    });
  });
});
