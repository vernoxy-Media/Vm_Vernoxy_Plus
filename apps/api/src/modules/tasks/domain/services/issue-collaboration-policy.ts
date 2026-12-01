import { TaskLabelValidationError } from '../errors/task.errors';

export const MAX_LABEL_NAME_LENGTH = 40;
export const MAX_LABEL_DESCRIPTION_LENGTH = 200;
export const MAX_LABELS_PER_TASK = 20;

export const LABEL_COLOR_PALETTE = [
  '#0052CC', // Blue
  '#00875A', // Green
  '#FF991F', // Amber
  '#DE350B', // Red
  '#6554C0', // Purple
  '#00B8D9', // Teal
  '#42526E', // Neutral
  '#974F0C', // Orange/Brown
] as const;

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export interface IssueCollaborationContext {
  actorEmpId: number;
  isAdmin: boolean;
  projectManagerId: number | null;
  assigneeIds: number[];
  leadEmployeeId: number | null;
  qaAssigneeId: number | null;
}

/**
 * Shared policy for editing issue collaboration fields (labels, issue links, story points):
 * Admin, the project's PM, task assignees, task lead, and qa_assignee.
 */
export function canEditIssueCollaborationFields(ctx: IssueCollaborationContext): boolean {
  if (ctx.isAdmin) return true;
  if (ctx.projectManagerId !== null && ctx.projectManagerId === ctx.actorEmpId) return true;
  if (ctx.leadEmployeeId !== null && ctx.leadEmployeeId === ctx.actorEmpId) return true;
  if (ctx.qaAssigneeId !== null && ctx.qaAssigneeId === ctx.actorEmpId) return true;
  return ctx.assigneeIds.includes(ctx.actorEmpId);
}

export function validateLabelName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new TaskLabelValidationError('Label name must be a string');
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (!trimmed) {
    throw new TaskLabelValidationError('Label name is required');
  }
  if (trimmed.length > MAX_LABEL_NAME_LENGTH) {
    throw new TaskLabelValidationError(
      `Label name cannot exceed ${MAX_LABEL_NAME_LENGTH} characters`,
    );
  }
  return trimmed;
}

export function validateLabelColor(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new TaskLabelValidationError('Label color is required');
  }
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) {
    throw new TaskLabelValidationError('Label color must be a valid 6-digit hex color like #0052CC');
  }
  return trimmed.toUpperCase();
}

export function validateLabelDescription(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw !== 'string') {
    throw new TaskLabelValidationError('Label description must be a string');
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_LABEL_DESCRIPTION_LENGTH) {
    throw new TaskLabelValidationError(
      `Label description cannot exceed ${MAX_LABEL_DESCRIPTION_LENGTH} characters`,
    );
  }
  return trimmed;
}
