export type SprintScopeEventType =
  | 'added'
  | 'removed'
  | 'completed'
  | 'reopened'
  | 'points_changed';

export interface RecordSprintScopeEventParams {
  sprintId: number | null | undefined;
  taskId: number;
  parentTaskId?: number | null;
  eventType: SprintScopeEventType;
  oldPoints?: number | null;
  newPoints?: number | null;
  actorEmpId?: number | null;
  occurredAt?: Date;
  assumeActiveSprint?: boolean;
}

/**
 * Appends an immutable sprint scope event for top-level tasks inside an active sprint.
 * Sub-tasks never emit scope events (story point & burndown totals count parent tasks only).
 */
export async function recordActiveSprintScopeEventTx(
  tx: any,
  params: RecordSprintScopeEventParams,
): Promise<void> {
  if (!params.sprintId || params.parentTaskId != null) {
    return;
  }

  if (!params.assumeActiveSprint) {
    const sprint = await tx.project_sprints.findUnique({
      where: { sprint_id: params.sprintId },
      select: { status: true, deleted_at: true },
    });
    if (!sprint || sprint.deleted_at || sprint.status !== 'active') {
      return;
    }
  }

  await tx.sprint_scope_events.create({
    data: {
      sprint_id: params.sprintId,
      task_id: params.taskId,
      event_type: params.eventType,
      old_points: params.oldPoints ?? null,
      new_points: params.newPoints ?? null,
      occurred_at: params.occurredAt ?? new Date(),
      actor_emp_id: params.actorEmpId ?? null,
    },
  });
}
