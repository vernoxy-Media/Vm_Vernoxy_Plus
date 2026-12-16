export const STORY_POINTS_MIN = 0;
export const STORY_POINTS_MAX = 999.9;
export const STORY_POINT_SUGGESTIONS = [1, 2, 3, 5, 8, 13, 21] as const;

export interface StoryPointsSummary {
  todo: number;
  in_progress: number;
  done: number;
  total: number;
}

export interface ParsedStoryPointsResult {
  valid: boolean;
  value: number | null;
  error?: string;
}

function roundTenth(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Parses and validates story points from form/inline input.
 * Accepts empty string / null / undefined -> null; otherwise 0..999.9 with at most 1 decimal place.
 */
export function parseStoryPointsInput(
  raw: string | number | null | undefined,
): ParsedStoryPointsResult {
  if (raw === null || raw === undefined) return { valid: true, value: null };
  const str = String(raw).trim();
  if (str === '') return { valid: true, value: null };

  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, error: 'Story points must be a valid number' };
  }
  if (num < STORY_POINTS_MIN || num > STORY_POINTS_MAX) {
    return {
      valid: false,
      value: null,
      error: `Story points must be between ${STORY_POINTS_MIN} and ${STORY_POINTS_MAX}`,
    };
  }
  if (Math.round(num * 10) !== num * 10) {
    return {
      valid: false,
      value: null,
      error: 'Story points can have at most 1 decimal place',
    };
  }

  return { valid: true, value: roundTenth(num) };
}

/** Formats story points cleanly (e.g., 3 -> "3", 3.5 -> "3.5", null -> ""). */
export function formatStoryPoints(points: number | string | null | undefined): string {
  if (points === null || points === undefined || points === '') return '';
  const num = typeof points === 'number' ? points : Number(points);
  if (!Number.isFinite(num)) return '';
  return Number.isInteger(num) ? String(num) : String(roundTenth(num));
}

/** Maps a task stage into Jira's 3-bucket summary (To Do / In Progress / Done). */
export function storyPointBucket(
  stage: string | null | undefined,
): 'todo' | 'in_progress' | 'done' {
  if (stage === 'completed') return 'done';
  if (stage === 'in_progress' || stage === 'in_qa' || stage === 'requested') {
    return 'in_progress';
  }
  return 'todo';
}

/**
 * Aggregates story points across To Do / In Progress / Done.
 * Counts PARENT tasks only (`parent_task_id == null`) so sub-tasks never inflate sprint/backlog totals.
 */
export function computeStoryPointsSummary(
  tasks: ReadonlyArray<{
    story_points?: number | string | null;
    stage?: string | null;
    parent_task_id?: number | null;
  }>,
): StoryPointsSummary {
  let todoTenths = 0;
  let inProgressTenths = 0;
  let doneTenths = 0;

  for (const t of tasks) {
    if (t.parent_task_id != null) continue;
    if (t.story_points === null || t.story_points === undefined || t.story_points === '') {
      continue;
    }
    const num = typeof t.story_points === 'number' ? t.story_points : Number(t.story_points);
    if (!Number.isFinite(num) || num < 0) continue;

    const tenths = Math.round(num * 10);
    const bucket = storyPointBucket(t.stage);
    if (bucket === 'done') doneTenths += tenths;
    else if (bucket === 'in_progress') inProgressTenths += tenths;
    else todoTenths += tenths;
  }

  const todo = todoTenths / 10;
  const in_progress = inProgressTenths / 10;
  const done = doneTenths / 10;
  return {
    todo,
    in_progress,
    done,
    total: (todoTenths + inProgressTenths + doneTenths) / 10,
  };
}

/**
 * Who may set the story point estimate (mirrors the API policy, Jira-style: the team on the issue estimates it):
 * Admin, the project's PM, assignees, the lead and the QA assignee. Approved tasks are locked.
 */
export function canEditStoryPointsRole(opts: {
  isAdmin?: boolean;
  isProjectManager?: boolean;
  currentEmpId?: number | null;
  assigneeIds?: number[];
  leadEmployeeId?: number | null;
  qaAssigneeId?: number | null;
  stage?: string | null;
}): boolean {
  if (opts.stage === 'completed') return false;
  if (opts.isAdmin || opts.isProjectManager) return true;
  const me = opts.currentEmpId;
  if (me == null) return false;
  return Boolean(opts.leadEmployeeId === me || opts.qaAssigneeId === me || opts.assigneeIds?.includes(me));
}
