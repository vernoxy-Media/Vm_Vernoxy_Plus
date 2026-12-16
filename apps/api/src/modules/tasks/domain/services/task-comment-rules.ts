import { TaskCommentEntity } from '../entities/task-comment.entity';
import { TaskCommentValidationError } from '../errors/task.errors';

export const MAX_COMMENT_BODY_LENGTH = 10000;
export const MAX_COMMENT_ATTACHMENTS = 10;
export const MAX_COMMENT_MENTIONS = 50;
export const MAX_REACTION_EMOJI_LENGTH = 32;

/**
 * Validates and normalizes plain-text/markdown comment content without HTML transformation.
 * Display escaping happens at render time; we only reject empty/oversized input and strip null bytes.
 */
export function validateCommentBody(rawBody: unknown): string {
  if (typeof rawBody !== 'string') {
    throw new TaskCommentValidationError('Comment body must be a string');
  }
  const cleaned = rawBody.replace(/\0/g, '');
  if (cleaned.trim().length === 0) {
    throw new TaskCommentValidationError('Comment cannot be empty');
  }
  if (cleaned.length > MAX_COMMENT_BODY_LENGTH) {
    throw new TaskCommentValidationError(
      `Comment cannot exceed ${MAX_COMMENT_BODY_LENGTH} characters`,
    );
  }
  return cleaned;
}

export function normalizeMentionedEmpIds(rawIds: unknown): number[] {
  if (rawIds == null) return [];
  if (!Array.isArray(rawIds)) {
    throw new TaskCommentValidationError('mentioned_emp_ids must be an array');
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (const val of rawIds) {
    const id = Number(val);
    if (!Number.isInteger(id) || id <= 0) {
      throw new TaskCommentValidationError('mentioned_emp_ids must contain positive integers');
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_COMMENT_MENTIONS) break;
    }
  }
  return out;
}

export function normalizeAttachmentIds(rawIds: unknown): number[] {
  if (rawIds == null) return [];
  if (!Array.isArray(rawIds)) {
    throw new TaskCommentValidationError('attachment_ids must be an array');
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (const val of rawIds) {
    const id = Number(val);
    if (!Number.isInteger(id) || id <= 0) {
      throw new TaskCommentValidationError('attachment_ids must contain positive integers');
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  if (out.length > MAX_COMMENT_ATTACHMENTS) {
    throw new TaskCommentValidationError(
      `A comment can include at most ${MAX_COMMENT_ATTACHMENTS} attachments`,
    );
  }
  return out;
}

export function validateReactionEmoji(rawEmoji: unknown): string {
  if (typeof rawEmoji !== 'string') {
    throw new TaskCommentValidationError('Reaction emoji is required');
  }
  const trimmed = rawEmoji.trim();
  if (!trimmed || trimmed.length > MAX_REACTION_EMOJI_LENGTH) {
    throw new TaskCommentValidationError(
      `Reaction emoji must be between 1 and ${MAX_REACTION_EMOJI_LENGTH} characters`,
    );
  }
  if (/[<>]/.test(trimmed) || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new TaskCommentValidationError('Invalid reaction emoji');
  }
  return trimmed;
}

export function validateReplyParent(
  parentComment: { comment_id: number; task_id: number; parent_comment_id: number | null } | null,
  taskId: number,
): void {
  if (!parentComment) {
    throw new TaskCommentValidationError('Parent comment does not exist');
  }
  if (parentComment.task_id !== taskId) {
    throw new TaskCommentValidationError('Parent comment belongs to a different task');
  }
  if (parentComment.parent_comment_id !== null) {
    throw new TaskCommentValidationError('Replies can only be nested 1 level deep');
  }
}

export function canEditComment(authorEmpId: number, actorEmpId: number): boolean {
  return authorEmpId === actorEmpId;
}

export function canDeleteComment(authorEmpId: number, actorEmpId: number, isAdmin: boolean): boolean {
  return isAdmin || authorEmpId === actorEmpId;
}

export interface CommentNotificationTargets {
  mentionRecipientIds: number[];
  commentRecipientIds: number[];
}

export function resolveCommentNotificationTargets(input: {
  actorEmpId: number;
  mentionedEmpIds: number[];
  taskParticipantIds: number[];
  watcherIds?: number[];
}): CommentNotificationTargets {
  const mentionSet = new Set<number>();
  for (const id of input.mentionedEmpIds) {
    if (id !== input.actorEmpId && Number.isInteger(id) && id > 0) {
      mentionSet.add(id);
    }
  }

  const commentRecipientSet = new Set<number>();
  for (const id of [...input.taskParticipantIds, ...(input.watcherIds ?? [])]) {
    if (id !== input.actorEmpId && !mentionSet.has(id) && Number.isInteger(id) && id > 0) {
      commentRecipientSet.add(id);
    }
  }

  return {
    mentionRecipientIds: Array.from(mentionSet),
    commentRecipientIds: Array.from(commentRecipientSet),
  };
}

export function nestTaskComments(flatComments: TaskCommentEntity[]): TaskCommentEntity[] {
  const roots: TaskCommentEntity[] = [];
  const byId = new Map<number, TaskCommentEntity>();

  for (const c of flatComments) {
    const copy: TaskCommentEntity = {
      ...c,
      replies: [],
    };
    byId.set(copy.comment_id, copy);
    if (copy.parent_comment_id === null) {
      roots.push(copy);
    }
  }

  for (const c of flatComments) {
    if (c.parent_comment_id !== null) {
      const parent = byId.get(c.parent_comment_id);
      const child = byId.get(c.comment_id);
      if (parent && child) {
        parent.replies.push(child);
      }
    }
  }

  return roots;
}
