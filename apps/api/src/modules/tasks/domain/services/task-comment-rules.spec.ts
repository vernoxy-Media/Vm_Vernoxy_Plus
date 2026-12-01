import { TaskCommentValidationError } from '../errors/task.errors';
import {
  canDeleteComment,
  canEditComment,
  MAX_COMMENT_BODY_LENGTH,
  nestTaskComments,
  normalizeAttachmentIds,
  normalizeMentionedEmpIds,
  resolveCommentNotificationTargets,
  validateCommentBody,
  validateReactionEmoji,
  validateReplyParent,
} from './task-comment-rules';

describe('task-comment-rules', () => {
  describe('validateCommentBody', () => {
    it('accepts plain text and markdown and strips null bytes', () => {
      expect(validateCommentBody('Hello\0 **world**')).toBe('Hello **world**');
    });

    it('rejects empty or whitespace-only bodies', () => {
      expect(() => validateCommentBody('   \n\t  ')).toThrow(TaskCommentValidationError);
      expect(() => validateCommentBody('')).toThrow(TaskCommentValidationError);
    });

    it('rejects bodies longer than MAX_COMMENT_BODY_LENGTH', () => {
      expect(() => validateCommentBody('a'.repeat(MAX_COMMENT_BODY_LENGTH + 1))).toThrow(
        TaskCommentValidationError,
      );
    });
  });

  describe('normalizeMentionedEmpIds / normalizeAttachmentIds', () => {
    it('deduplicates valid positive IDs', () => {
      expect(normalizeMentionedEmpIds([3, 5, 3, 7])).toEqual([3, 5, 7]);
      expect(normalizeAttachmentIds([10, 10, 11])).toEqual([10, 11]);
    });

    it('rejects invalid IDs and >10 attachments', () => {
      expect(() => normalizeMentionedEmpIds([0])).toThrow(TaskCommentValidationError);
      expect(() => normalizeAttachmentIds([-1])).toThrow(TaskCommentValidationError);
      expect(() => normalizeAttachmentIds([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toThrow(
        TaskCommentValidationError,
      );
    });
  });

  describe('validateReactionEmoji', () => {
    it('accepts emoji and rejects HTML angle brackets or control chars', () => {
      expect(validateReactionEmoji(' 👍 ')).toBe('👍');
      expect(() => validateReactionEmoji('<script>')).toThrow(TaskCommentValidationError);
      expect(() => validateReactionEmoji('')).toThrow(TaskCommentValidationError);
    });
  });

  describe('validateReplyParent', () => {
    it('allows 1-level replies on the same task', () => {
      expect(() =>
        validateReplyParent({ comment_id: 1, task_id: 9, parent_comment_id: null }, 9),
      ).not.toThrow();
    });

    it('rejects 2-level nesting and cross-task parents', () => {
      expect(() =>
        validateReplyParent({ comment_id: 2, task_id: 9, parent_comment_id: 1 }, 9),
      ).toThrow(TaskCommentValidationError);
      expect(() =>
        validateReplyParent({ comment_id: 1, task_id: 10, parent_comment_id: null }, 9),
      ).toThrow(TaskCommentValidationError);
    });
  });

  describe('permissions', () => {
    it('restricts edit to author only and delete to author or admin', () => {
      expect(canEditComment(5, 5)).toBe(true);
      expect(canEditComment(5, 6)).toBe(false);
      expect(canDeleteComment(5, 6, false)).toBe(false);
      expect(canDeleteComment(5, 6, true)).toBe(true);
      expect(canDeleteComment(5, 5, false)).toBe(true);
    });
  });

  describe('resolveCommentNotificationTargets', () => {
    it('excludes actor and avoids notifying mentioned users twice', () => {
      expect(
        resolveCommentNotificationTargets({
          actorEmpId: 1,
          mentionedEmpIds: [1, 2, 3],
          taskParticipantIds: [1, 3, 4, 5],
        }),
      ).toEqual({
        mentionRecipientIds: [2, 3],
        commentRecipientIds: [4, 5],
      });
    });
  });

  describe('nestTaskComments', () => {
    it('groups replies under parent comments and omits replies to deleted parents', () => {
      const base = {
        task_id: 1,
        author_emp_id: 1,
        author_name: 'A',
        author_avatar: null,
        mentioned_emp_ids: [],
        mentioned_employees: [],
        attachments: [],
        reactions: [],
        is_edited: false,
        edited_at: null,
        created_at: new Date(),
        updated_at: null,
        replies: [],
      };
      const nested = nestTaskComments([
        { ...base, comment_id: 1, parent_comment_id: null, body: 'top' },
        { ...base, comment_id: 2, parent_comment_id: 1, body: 'reply' },
        { ...base, comment_id: 3, parent_comment_id: 999, body: 'orphan' },
      ]);
      expect(nested).toHaveLength(1);
      expect(nested[0].replies.map((r) => r.comment_id)).toEqual([2]);
    });
  });
});
