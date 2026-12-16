/**
 * Pure domain rules for task watchers and watcher notification audiences.
 * Zero framework or persistence imports.
 */

export interface WatcherPermissionContext {
  actorEmpId: number;
  isAdmin: boolean;
  projectManagerId: number | null;
}

/** Only an Admin or the Project Manager of the task's project can add/remove other watchers. */
export function canManageOtherWatchers(ctx: WatcherPermissionContext): boolean {
  if (ctx.isAdmin) return true;
  return ctx.projectManagerId !== null && ctx.projectManagerId === ctx.actorEmpId;
}

/**
 * Computes deduplicated watcher recipients for an event:
 * - excludes actorEmpId
 * - excludes any employee already receiving a higher-priority/direct notification for the same event
 * - preserves insertion order and removes invalid IDs
 */
export function resolveWatcherNotificationRecipients(input: {
  actorEmpId: number;
  watcherIds: number[];
  alreadyNotifiedIds?: Iterable<number>;
}): number[] {
  const excluded = new Set<number>([input.actorEmpId]);
  if (input.alreadyNotifiedIds) {
    for (const id of input.alreadyNotifiedIds) {
      if (Number.isInteger(id) && id > 0) {
        excluded.add(id);
      }
    }
  }

  const out: number[] = [];
  const seen = new Set<number>();
  for (const id of input.watcherIds) {
    if (!Number.isInteger(id) || id <= 0) continue;
    if (excluded.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Collects auto-watch employee IDs for task creation or assignment updates.
 * Deduplicates and ignores null/undefined/invalid IDs.
 */
export function collectAutoWatcherIds(input: {
  createdBy?: number | null;
  assigneeIds?: Array<number | null | undefined>;
  leadEmployeeId?: number | null;
  qaAssigneeId?: number | null;
}): number[] {
  const set = new Set<number>();
  const add = (id: number | null | undefined) => {
    if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
      set.add(id);
    }
  };
  add(input.createdBy);
  add(input.leadEmployeeId);
  add(input.qaAssigneeId);
  for (const id of input.assigneeIds ?? []) {
    add(id);
  }
  return Array.from(set);
}
