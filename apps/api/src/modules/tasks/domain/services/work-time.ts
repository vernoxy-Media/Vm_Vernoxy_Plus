import type { WorkLogCategory } from '../entities/task-work-log.entity';

/**
 * Time-tracking arithmetic for tasks and work logs. Pure functions, so the rules are easy to test.
 */

export interface WorkLogLike {
  employee_id?: number;
  employee_name?: string;
  action?: string;
  duration_seconds?: number | null;
  /** 'qa' for time the tester logged while the task was In QA; missing means development time. */
  phase?: string | null;
}

export interface WorkLogMinuteRow {
  employee_id: number;
  employee_name?: string | null;
  category?: string | null;
  duration_minutes: number;
}

const asLogs = (logs: unknown): WorkLogLike[] => (Array.isArray(logs) ? (logs as WorkLogLike[]) : []);

/**
 * Rounding rule for stopping/pausing a timer:
 * - Under 30 seconds -> 0 minutes (no task_work_logs row created).
 * - 30 seconds and up -> nearest whole minute, minimum 1m.
 */
export function roundTimerSecondsToMinutes(elapsedSeconds: number): number {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 30) return 0;
  return Math.max(1, Math.round(elapsedSeconds / 60));
}

export interface DefaultWorkLogCategoryInput {
  stage?: string | null;
  qaAssigneeId?: number | null;
  actorEmpId: number;
  assigneeIds?: number[];
  leadEmployeeId?: number | null;
  issueTypeCode?: string | null;
  /** Master Data task type, such as `development` or `testing`. */
  taskTypeCode?: string | null;
  hasQaFailHistory?: boolean;
  hasReopenHistory?: boolean;
}

/**
 * Default category order (Correction E):
 * 1) actor is the task's QA assignee and stage is in_qa -> qa
 * 2) actor is the QA assignee and NOT an assignee or lead -> qa
 * 3) a task whose type is Testing -> qa, whoever works on it
 * 4) issue type Bug, or task has a QA fail or reopen in history -> bug_fix
 * 5) otherwise development
 */
export function defaultWorkLogCategory(input: DefaultWorkLogCategoryInput): WorkLogCategory {
  const isQaAssignee = input.qaAssigneeId != null && input.qaAssigneeId === input.actorEmpId;
  if (isQaAssignee && input.stage === 'in_qa') {
    return 'qa';
  }
  const isDev =
    Boolean(input.assigneeIds?.includes(input.actorEmpId)) ||
    (input.leadEmployeeId != null && input.leadEmployeeId === input.actorEmpId);
  if (isQaAssignee && !isDev) {
    return 'qa';
  }
  if (input.taskTypeCode?.toLowerCase() === 'testing') {
    return 'qa';
  }
  if (
    input.issueTypeCode?.toLowerCase() === 'bug' ||
    Boolean(input.hasQaFailHistory) ||
    Boolean(input.hasReopenHistory)
  ) {
    return 'bug_fix';
  }
  return 'development';
}

/** Aggregate per-employee seconds from relational task_work_logs rows. */
export function timeByEmployeeFromRows(rows: WorkLogMinuteRow[]): EmployeeTime[] {
  const map = new Map<number, EmployeeTime>();
  for (const r of rows) {
    if (!Number.isInteger(r.employee_id) || !(r.duration_minutes > 0)) continue;
    const row = map.get(r.employee_id) ?? {
      employee_id: r.employee_id,
      employee_name: r.employee_name ?? '',
      seconds: 0,
    };
    row.seconds += r.duration_minutes * 60;
    map.set(r.employee_id, row);
  }
  return [...map.values()];
}

/** Exact seconds recorded in the log so far. */
export function loggedSeconds(logs: unknown): number {
  return asLogs(logs).reduce((n, l) => n + (typeof l?.duration_seconds === 'number' && l.duration_seconds > 0 ? l.duration_seconds : 0), 0);
}

/** Exact seconds the tester logged while the task was In QA. */
export function qaSeconds(logs: unknown): number {
  return asLogs(logs).reduce((n, l) => n + (l?.phase === 'qa' && typeof l.duration_seconds === 'number' && l.duration_seconds > 0 ? l.duration_seconds : 0), 0);
}

/** The log phase for work done while a task is in `stage`. */
export const phaseOf = (stage: string | null | undefined): 'qa' | undefined => (stage === 'in_qa' ? 'qa' : undefined);

/**
 * Whole minutes worked after adding a session of `addSeconds`. Uses the exact seconds of the log, not
 * a minute rounded up per session. Tasks that have minutes but no log (older data) start from those minutes.
 */
export function minutesAfter(logs: unknown, storedMinutes: number | null | undefined, addSeconds: number): number {
  const logged = loggedSeconds(logs);
  const base = logged > 0 ? logged : (storedMinutes || 0) * 60;
  return Math.max(0, Math.round((base + Math.max(0, addSeconds)) / 60));
}

/** The employee who started the timer that is running now, the one to credit for the session. */
export function timerRunner(logs: unknown): { id: number; name: string } | null {
  const list = asLogs(logs);
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    if ((l?.action === 'start' || l?.action === 'resume') && typeof l.employee_id === 'number') {
      return { id: l.employee_id, name: l.employee_name ?? '' };
    }
  }
  return null;
}

/** Note for a stop entry: says who actually pressed the button when it was not the person who started the timer. */
export function stoppedNote(note: string | null | undefined, runner: { id: number; name: string } | null, actor: { id: number; name: string }): string | null {
  const text = note?.trim() || null;
  if (runner && runner.id !== actor.id) return `Stopped by ${actor.name}${text ? ` — ${text}` : ''}`;
  return text;
}

export interface EmployeeTime {
  employee_id: number;
  employee_name: string;
  seconds: number;
}

/** Seconds each employee worked on a task, from the sessions that ended. */
export function timeByEmployee(logs: unknown): EmployeeTime[] {
  const map = new Map<number, EmployeeTime>();
  for (const l of asLogs(logs)) {
    if (typeof l?.employee_id !== 'number' || typeof l.duration_seconds !== 'number' || l.duration_seconds <= 0) continue;
    const row = map.get(l.employee_id) ?? { employee_id: l.employee_id, employee_name: l.employee_name ?? '', seconds: 0 };
    row.seconds += l.duration_seconds;
    map.set(l.employee_id, row);
  }
  return [...map.values()];
}
