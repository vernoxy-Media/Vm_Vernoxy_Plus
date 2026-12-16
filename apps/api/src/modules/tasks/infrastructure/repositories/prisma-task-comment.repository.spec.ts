import { PrismaTaskCommentRepository } from './prisma-task-comment.repository';

describe('PrismaTaskCommentRepository unit cases', () => {
  it('treats P2002 unique-index race in toggleReaction as idempotent added=true', async () => {
    const prisma = {
      task_comment_reactions: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockRejectedValue({ code: 'P2002' }),
        findMany: jest.fn().mockResolvedValue([{ employee_id: 5, emoji: '👍' }]),
      },
    } as any;

    const repo = new PrismaTaskCommentRepository(prisma);
    const res = await repo.toggleReaction(12, 5, '👍');

    expect(res).toEqual({
      added: true,
      comments_reactions: [
        { emoji: '👍', count: 1, reacted_by_me: true, employee_ids: [5] },
      ],
    });
  });

  it('shows deleted parent placeholder when soft-deleted parent still has visible replies', async () => {
    const createdParentAt = new Date('2026-12-01T10:00:00Z');
    const createdReplyAt = new Date('2026-12-01T10:05:00Z');

    const prisma = {
      task_comments: {
        findMany: jest
          .fn()
          // 1st call: active comments (reply only, parent #10 was soft-deleted)
          .mockResolvedValueOnce([
            {
              comment_id: 11,
              task_id: 9,
              parent_comment_id: 10,
              author_emp_id: 7,
              body: 'Helpful reply from someone else',
              mentioned_emp_ids: [],
              is_edited: false,
              edited_at: null,
              created_at: createdReplyAt,
              updated_at: null,
              employees_task_comments_author_emp_idToemployees: {
                emp_id: 7,
                name: 'Bob',
                profile_picture: null,
              },
              task_comment_reactions: [],
            },
          ])
          // 2nd call: missing soft-deleted parent #10
          .mockResolvedValueOnce([
            {
              comment_id: 10,
              task_id: 9,
              created_at: createdParentAt,
            },
          ]),
      },
      attachments: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as any;

    const repo = new PrismaTaskCommentRepository(prisma);
    const tree = await repo.listByTaskId(9, 7);

    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({
      comment_id: 10,
      is_deleted: true,
      body: 'This comment was deleted',
      author_emp_id: 0,
      attachments: [],
      reactions: [],
    });
    expect(tree[0].replies).toHaveLength(1);
    expect(tree[0].replies[0].comment_id).toBe(11);
  });
});
