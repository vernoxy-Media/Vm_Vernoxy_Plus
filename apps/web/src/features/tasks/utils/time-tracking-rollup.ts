import { useCallback, useState } from 'react';

/** Estimate fields of a task or sub-task, as the task detail API returns them. */
export interface RollupTask {
  task_id: number;
  allocated_minutes?: number | null;
  remaining_estimate_minutes?: number | null;
  effective_remaining_minutes?: number | null;
  actual_minutes?: number | null;
}

export interface RollupEntry {
  task_id: number;
  category: string;
  duration_minutes: number;
}

export interface CategorySplit {
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
}

const remainingOf = (t: RollupTask): number | null => {
  if (t.effective_remaining_minutes != null) return Math.max(0, t.effective_remaining_minutes);
  if (t.remaining_estimate_minutes != null) return Math.max(0, t.remaining_estimate_minutes);
  if (t.allocated_minutes) return Math.max(0, t.allocated_minutes - Math.max(0, t.actual_minutes ?? 0));
  return null;
};

/**
 * Original and remaining estimate for the Jira time tracking bar, with or without sub-tasks.
 * - With sub-tasks included: the original estimate is the parent's own value or else the sum of its
 *   sub-tasks, and the remaining estimate is the sum of the sub-tasks' remaining estimates.
 * - Parent only: a parent with sub-tasks has no estimate of its own (it is the sum of the sub-tasks),
 *   so only its own remaining value, if any, is shown.
 * A task without sub-tasks shows its own values either way.
 */
export function rollupEstimates(
  task: RollupTask,
  subs: RollupTask[],
  includeSubTasks: boolean,
): { originalMinutes: number | null; remainingMinutes: number | null } {
  if (subs.length === 0) {
    return { originalMinutes: task.allocated_minutes || null, remainingMinutes: task.remaining_estimate_minutes ?? null };
  }
  if (!includeSubTasks) {
    return { originalMinutes: null, remainingMinutes: task.remaining_estimate_minutes ?? null };
  }
  const subOriginal = subs.reduce((n, s) => n + (s.allocated_minutes || 0), 0);
  const subRemaining = subs.map(remainingOf).filter((m): m is number => m != null);
  return {
    originalMinutes: task.allocated_minutes || subOriginal || null,
    remainingMinutes: subRemaining.length ? subRemaining.reduce((n, m) => n + m, 0) : (task.remaining_estimate_minutes ?? null),
  };
}

/** Logged minutes per work type, optionally only for one task (the parent's own logs). */
export function splitByCategory(entries: RollupEntry[], onlyTaskId?: number): CategorySplit {
  return entries.reduce<CategorySplit>(
    (acc, w) => {
      if (onlyTaskId != null && w.task_id !== onlyTaskId) return acc;
      if (w.category === 'qa') acc.qa_minutes += w.duration_minutes;
      else if (w.category === 'bug_fix') acc.bug_fix_minutes += w.duration_minutes;
      else acc.development_minutes += w.duration_minutes;
      return acc;
    },
    { development_minutes: 0, qa_minutes: 0, bug_fix_minutes: 0 },
  );
}

const STORAGE_KEY = 'pulse.timeTracking.includeSubTasks';

/** Jira's "Include sub-tasks" switch: on by default, remembered on this browser. */
export function useIncludeSubTasks(): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const update = useCallback((next: boolean) => {
    setValue(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // private mode: keep it for this session only
    }
  }, []);
  return [value, update];
}
