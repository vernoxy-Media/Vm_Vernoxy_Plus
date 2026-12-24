/** Whole-day math for the project Timeline (day numbers since 1970-01-01, UTC, so a timezone never moves a date). */

export const DAY_MS = 86_400_000;

export interface DayBar {
  start: number;
  end: number;
}

/** What a drag does: move the whole bar, or pull its start or end edge. */
export type DragMode = 'move' | 'start' | 'end';

/** Day number to YYYY-MM-DD. */
export const dayToIso = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

/** Pixels dragged to whole days at the current zoom (a bar snaps to days, as in Jira). */
export const pxToDays = (dx: number, pxPerDay: number): number => (pxPerDay > 0 ? Math.round(dx / pxPerDay) || 0 : 0);

/**
 * The bar after a drag. Moving keeps the length; pulling an edge never lets the bar end before it starts
 * (a one-day bar is the shortest).
 */
export function applyDrag(bar: DayBar, mode: DragMode, deltaDays: number): DayBar {
  if (mode === 'move') return { start: bar.start + deltaDays, end: bar.end + deltaDays };
  if (mode === 'start') return { start: Math.min(bar.start + deltaDays, bar.end), end: bar.end };
  return { start: bar.start, end: Math.max(bar.end + deltaDays, bar.start) };
}

/** "blocks" links as arrows: from each blocker to the issue it blocks, only when both are on the timeline. */
export function dependencyPairs(
  issues: ReadonlyArray<{ task_id: number; task_code?: string | null; blocked_by_codes?: string[] | null }>,
): Array<{ from: number; to: number }> {
  const byCode = new Map<string, number>();
  for (const t of issues) if (t.task_code) byCode.set(t.task_code, t.task_id);
  const out: Array<{ from: number; to: number }> = [];
  for (const t of issues) {
    for (const code of t.blocked_by_codes ?? []) {
      const from = byCode.get(code);
      if (from !== undefined && from !== t.task_id) out.push({ from, to: t.task_id });
    }
  }
  return out;
}
