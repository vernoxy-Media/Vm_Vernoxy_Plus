import { AssigneeValidationError } from '../errors/task.errors';

export const STORY_POINTS_MIN = 0;
export const STORY_POINTS_MAX = 999.9;
export const STORY_POINT_SUGGESTIONS = [1, 2, 3, 5, 8, 13, 21] as const;

export interface StoryPointsSummary {
  points_total: number;
  points_todo: number;
  points_in_progress: number;
  points_done: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Validates optional story points (0..999.9, up to 1 decimal place).
 * Returns `undefined` if field omitted, `null` to clear, or rounded numeric value.
 */
export function parseStoryPoints(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  if (typeof raw === 'boolean') {
    throw new AssigneeValidationError('Story points must be a number between 0 and 999.9.');
  }

  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) {
    throw new AssigneeValidationError('Story points must be a valid number.');
  }
  if (num < STORY_POINTS_MIN || num > STORY_POINTS_MAX) {
    throw new AssigneeValidationError(
      `Story points must be between ${STORY_POINTS_MIN} and ${STORY_POINTS_MAX}.`,
    );
  }
  if (Math.abs(num * 10 - Math.round(num * 10)) > 1e-6) {
    throw new AssigneeValidationError('Story points can have at most 1 decimal place.');
  }
  return round1(num);
}

/** Formats "Story points: X → Y" history note (using "None" when empty), or null if unchanged. */
export function formatStoryPointsHistory(
  prev: number | null | undefined,
  next: number | null | undefined,
): string | null {
  const prevNorm = prev == null ? null : round1(Number(prev));
  const nextNorm = next == null ? null : round1(Number(next));
  if (prevNorm === nextNorm) return null;
  const fromLabel = prevNorm === null ? 'None' : String(prevNorm);
  const toLabel = nextNorm === null ? 'None' : String(nextNorm);
  return `Story points: ${fromLabel} → ${toLabel}`;
}

/**
 * Computes To Do / In Progress / Done / Total story points across PARENT tasks only
 * (`parent_task_id == null`), avoiding double-counting sub-tasks under a parent.
 */
export function computeStoryPointsSummary(
  tasks: Array<{
    parent_task_id?: number | null;
    stage: string;
    story_points?: number | null;
  }>,
): StoryPointsSummary {
  let todo = 0;
  let inProgress = 0;
  let done = 0;

  for (const t of tasks) {
    if (t.parent_task_id != null) continue;
    if (t.story_points == null) continue;
    const pts = Number(t.story_points);
    if (!Number.isFinite(pts) || pts < 0) continue;

    if (t.stage === 'completed') {
      done += pts;
    } else if (t.stage === 'in_progress' || t.stage === 'in_qa' || t.stage === 'requested') {
      inProgress += pts;
    } else {
      todo += pts;
    }
  }

  return {
    points_total: round1(todo + inProgress + done),
    points_todo: round1(todo),
    points_in_progress: round1(inProgress),
    points_done: round1(done),
  };
}
