import { TaskLinkDirection, TaskLinkTypeEntity } from '../entities/task-link.entity';
import { TaskLinkValidationError } from '../errors/task.errors';

/** A link type is symmetric when `label_inward` is null/blank or matches `label`. */
export function isSymmetricLinkType(linkType: {
  label: string;
  label_inward: string | null;
}): boolean {
  if (linkType.label_inward === null) return true;
  const inward = linkType.label_inward.trim().toLowerCase();
  if (!inward) return true;
  return inward === linkType.label.trim().toLowerCase();
}

/**
 * Resolves the canonical `(source_task_id, target_task_id)` pair for storage.
 * A link row is stored ONCE: `'outward'` means currentTask -> targetTask,
 * `'inward'` means targetTask -> currentTask.
 */
export function resolveStoredLinkPair(input: {
  currentTaskId: number;
  targetTaskId: number;
  direction: TaskLinkDirection;
}): { sourceTaskId: number; targetTaskId: number } {
  if (!Number.isInteger(input.currentTaskId) || input.currentTaskId <= 0) {
    throw new TaskLinkValidationError('Source task ID is invalid');
  }
  if (!Number.isInteger(input.targetTaskId) || input.targetTaskId <= 0) {
    throw new TaskLinkValidationError('target_task_id must be a positive integer');
  }
  if (input.currentTaskId === input.targetTaskId) {
    throw new TaskLinkValidationError('An issue cannot be linked to itself');
  }
  if (input.direction !== 'outward' && input.direction !== 'inward') {
    throw new TaskLinkValidationError("direction must be 'outward' or 'inward'");
  }

  return input.direction === 'outward'
    ? { sourceTaskId: input.currentTaskId, targetTaskId: input.targetTaskId }
    : { sourceTaskId: input.targetTaskId, targetTaskId: input.currentTaskId };
}

/** Picks the human label shown on a task for either outward (`source`) or inward (`target`) side. */
export function resolveLinkDirectionLabel(
  linkType: Pick<TaskLinkTypeEntity, 'label' | 'label_inward'>,
  isOutward: boolean,
): string {
  if (isSymmetricLinkType(linkType)) {
    return linkType.label;
  }
  return isOutward ? linkType.label : linkType.label_inward ?? linkType.label;
}

/**
 * Only an Admin or the Project Manager of a project task may edit links on that task
 * (matching existing task edit permissions via TaskManagementGuard / ManagerScope).
 */
export function canManageTaskLinks(input: {
  actorEmpId: number;
  isAdmin: boolean;
  projectManagerId: number | null;
}): boolean {
  if (input.isAdmin) return true;
  return input.projectManagerId !== null && input.projectManagerId === input.actorEmpId;
}

export function formatCreatedLinkHistoryNotes(input: {
  linkType: Pick<TaskLinkTypeEntity, 'label' | 'label_inward'>;
  sourceTaskCode: string;
  targetTaskCode: string;
}): { sourceNote: string; targetNote: string } {
  const outwardLabel = resolveLinkDirectionLabel(input.linkType, true);
  const inwardLabel = resolveLinkDirectionLabel(input.linkType, false);
  return {
    sourceNote: `Linked "${outwardLabel}" ${input.targetTaskCode}`.slice(0, 500),
    targetNote: `Linked "${inwardLabel}" ${input.sourceTaskCode}`.slice(0, 500),
  };
}

export function formatRemovedLinkHistoryNotes(input: {
  linkType: Pick<TaskLinkTypeEntity, 'label' | 'label_inward'>;
  sourceTaskCode: string;
  targetTaskCode: string;
}): { sourceNote: string; targetNote: string } {
  const outwardLabel = resolveLinkDirectionLabel(input.linkType, true);
  const inwardLabel = resolveLinkDirectionLabel(input.linkType, false);
  return {
    sourceNote: `Removed link "${outwardLabel}" ${input.targetTaskCode}`.slice(0, 500),
    targetNote: `Removed link "${inwardLabel}" ${input.sourceTaskCode}`.slice(0, 500),
  };
}
