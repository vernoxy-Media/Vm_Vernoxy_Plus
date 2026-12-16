import type { ProjectTaskItem } from '../types';

/**
 * Computes `after_task_id` (item above drop slot) and `before_task_id` (item below drop slot)
 * when placing `draggedTaskId` at `targetIndex` within `orderedGroupTaskIds`.
 */
export function computeRankDropNeighbors(
  orderedGroupTaskIds: number[],
  draggedTaskId: number,
  targetIndex: number,
): { after_task_id: number | null; before_task_id: number | null } {
  const peers = orderedGroupTaskIds.filter((id) => id !== draggedTaskId);
  const idx = Math.max(0, Math.min(targetIndex, peers.length));
  return {
    after_task_id: idx > 0 ? peers[idx - 1] : null,
    before_task_id: idx < peers.length ? peers[idx] : null,
  };
}

/**
 * Computes neighbour IDs when nudging `taskId` up (-1), down (+1), to top ('top'), or to bottom ('bottom')
 * inside `orderedGroupTaskIds`. Returns null if the task is already at the boundary.
 */
export function computeNudgeNeighbors(
  orderedGroupTaskIds: number[],
  taskId: number,
  direction: 'up' | 'down' | 'top' | 'bottom',
): { after_task_id: number | null; before_task_id: number | null } | null {
  const currentIdx = orderedGroupTaskIds.indexOf(taskId);
  if (currentIdx === -1 || orderedGroupTaskIds.length < 2) return null;

  const peers = orderedGroupTaskIds.filter((id) => id !== taskId);
  let targetIdx = currentIdx;
  if (direction === 'top') targetIdx = 0;
  else if (direction === 'bottom') targetIdx = peers.length;
  else if (direction === 'up') targetIdx = Math.max(0, currentIdx - 1);
  else if (direction === 'down') targetIdx = Math.min(peers.length, currentIdx + 1);

  if (targetIdx === currentIdx) return null;

  return {
    after_task_id: targetIdx > 0 ? peers[targetIdx - 1] : null,
    before_task_id: targetIdx < peers.length ? peers[targetIdx] : null,
  };
}

/** Sort top-level tasks using backend LexoRank order: rank ASC (nulls last), created_at DESC, task_id DESC. */
export function sortTasksByRank<T extends Pick<ProjectTaskItem, 'task_id' | 'rank' | 'created_at'>>(
  list: T[],
): T[] {
  return [...list].sort((a, b) => {
    const ar = a.rank ?? null;
    const br = b.rank ?? null;
    if (ar !== br) {
      if (ar === null) return 1;
      if (br === null) return -1;
      return ar < br ? -1 : 1;
    }
    const at = a.created_at ? Date.parse(a.created_at) : 0;
    const bt = b.created_at ? Date.parse(b.created_at) : 0;
    if (at !== bt) return bt - at;
    return b.task_id - a.task_id;
  });
}

/**
 * Reorders `groupTasks` locally so the dragged task appears immediately between `after_task_id` and `before_task_id`.
 */
export function applyOptimisticGroupOrder<T extends Pick<ProjectTaskItem, 'task_id'>>(
  groupTasks: T[],
  movedTask: T,
  afterTaskId: number | null,
  beforeTaskId: number | null,
): T[] {
  const peers = groupTasks.filter((t) => t.task_id !== movedTask.task_id);
  let insertIdx = peers.length;
  if (beforeTaskId != null) {
    const bIdx = peers.findIndex((t) => t.task_id === beforeTaskId);
    if (bIdx !== -1) insertIdx = bIdx;
  } else if (afterTaskId != null) {
    const aIdx = peers.findIndex((t) => t.task_id === afterTaskId);
    if (aIdx !== -1) insertIdx = aIdx + 1;
  }
  return [...peers.slice(0, insertIdx), movedTask, ...peers.slice(insertIdx)];
}
