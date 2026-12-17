export type RemainingEstimateMode = 'auto' | 'leave' | 'set';
export type EstimateField = 'original' | 'remaining' | 'qa';

export const MAX_ORIGINAL_ESTIMATE_MINUTES = 14400;
export const MAX_REMAINING_ESTIMATE_MINUTES = 144000;
export const MAX_QA_ESTIMATE_MINUTES = 14400;

/**
 * Computes effective remaining estimate in minutes.
 * When `remaining_estimate_minutes` is NULL, remaining automatically tracks
 * `max(original - actual, 0)`. Never returns below 0.
 */
export function computeEffectiveRemainingMinutes(params: {
  allocated_minutes: number | null | undefined;
  remaining_estimate_minutes: number | null | undefined;
  actual_minutes: number;
}): number {
  if (params.remaining_estimate_minutes != null) {
    return Math.max(0, Math.round(params.remaining_estimate_minutes));
  }
  if (params.allocated_minutes != null && params.allocated_minutes > 0) {
    return Math.max(0, params.allocated_minutes - Math.max(0, params.actual_minutes));
  }
  return 0;
}

/**
 * Computes the stored `tasks.remaining_estimate_minutes` after a work log delta.
 *
 * Rules:
 * - `leave`: if `remaining_estimate_minutes` is NULL, first freeze the current
 *   effective remaining (calculated BEFORE this log) so remaining does not shrink.
 * - `set`: stores `max(0, set_minutes)`.
 * - `auto`: if an explicit `remaining_estimate_minutes` is stored, adjusts by `-delta_minutes`
 *   (reducing on positive logs, adding back on delete/negative delta, floored at 0).
 *   If NULL, stays NULL so dynamic formula `max(original - actual, 0)` applies.
 */
export function applyRemainingEstimateChange(params: {
  allocated_minutes: number | null | undefined;
  current_remaining_minutes: number | null | undefined;
  current_actual_minutes: number;
  mode: RemainingEstimateMode;
  delta_minutes: number;
  set_minutes?: number | null;
}): number | null {
  if (params.mode === 'set') {
    const val = Math.round(params.set_minutes ?? 0);
    return Math.max(0, Math.min(MAX_REMAINING_ESTIMATE_MINUTES, val));
  }

  if (params.mode === 'leave') {
    if (params.current_remaining_minutes != null) {
      return Math.max(0, Math.round(params.current_remaining_minutes));
    }
    if (params.allocated_minutes != null && params.allocated_minutes > 0) {
      return Math.max(0, params.allocated_minutes - Math.max(0, params.current_actual_minutes));
    }
    return null;
  }

  // 'auto'
  if (params.current_remaining_minutes != null) {
    const next = Math.round(params.current_remaining_minutes - params.delta_minutes);
    return Math.max(0, Math.min(MAX_REMAINING_ESTIMATE_MINUTES, next));
  }

  return null;
}

export function isTaskOverEstimate(params: {
  allocated_minutes: number | null | undefined;
  actual_minutes: number;
}): boolean {
  return (
    params.allocated_minutes != null &&
    params.allocated_minutes > 0 &&
    params.actual_minutes > params.allocated_minutes
  );
}

export function shouldTriggerOverrunAlert(params: {
  allocated_minutes: number | null | undefined;
  actual_minutes: number;
  overrun_notified_at: Date | string | null | undefined;
}): boolean {
  return (
    isTaskOverEstimate({
      allocated_minutes: params.allocated_minutes,
      actual_minutes: params.actual_minutes,
    }) && params.overrun_notified_at == null
  );
}

/**
 * Checks whether an actor may edit Original, Remaining, or QA estimate.
 * Admin, project PM, lead, or assignees can edit Original, Remaining, and QA.
 * A QA assignee (who is not also dev/lead/PM/Admin) may only edit QA estimate.
 */
export function canEditTaskEstimates(params: {
  actorEmpId: number;
  isAdmin: boolean;
  projectManagerId: number | null;
  leadEmployeeId: number | null;
  assigneeIds: number[];
  qaAssigneeId: number | null;
  field: EstimateField;
}): boolean {
  const isCoreEditor =
    params.isAdmin ||
    (params.projectManagerId != null && params.projectManagerId === params.actorEmpId) ||
    (params.leadEmployeeId != null && params.leadEmployeeId === params.actorEmpId) ||
    params.assigneeIds.includes(params.actorEmpId);

  if (isCoreEditor) return true;
  if (params.field === 'qa' && params.qaAssigneeId != null && params.qaAssigneeId === params.actorEmpId) {
    return true;
  }
  return false;
}
