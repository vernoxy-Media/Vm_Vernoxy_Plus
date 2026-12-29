/** What GET /api/v1/my-timer returns: the person's running timer (one at a time, Jira/Tempo style). */
export interface MyRunningTimer {
  /** What is being timed; `task_id` and `task_code` hold the bug's own when it is a bug. */
  kind: 'task' | 'bug';
  task_id: number;
  task_code: string | null;
  title: string;
  stage: string;
  project_id: number | null;
  timer_started_at: string;
  as_tester: boolean;
}

/** A timer the person may resume with one click after a break. */
export interface MyResumableTimer {
  kind: 'task' | 'bug';
  project_id?: number | null;
  task_id: number;
  task_code: string | null;
  title: string;
  paused_at: string;
  reason: string;
}

export interface MyTimerState {
  running: MyRunningTimer[];
  resumable: MyResumableTimer | null;
  server_time: string;
}

interface BugTimer {
  bug_id: number;
  bug_code: string;
  title: string;
  project_id: number;
}

/** The answer of GET /my-timer: tasks and bugs come separately. */
export interface MyTimerResponse {
  running?: Array<Omit<MyRunningTimer, 'kind'>>;
  resumable?: Omit<MyResumableTimer, 'kind'> | null;
  running_bugs?: Array<BugTimer & { status: string; timer_started_at: string }>;
  resumable_bug?: (BugTimer & { paused_at: string; reason: string }) | null;
  server_time?: string;
}

/** One list for the top bar, whatever is being timed. */
export function mergeTimers(res: MyTimerResponse | undefined): Pick<MyTimerState, 'running' | 'resumable'> {
  const asTask = ({ bug_id, bug_code, title, project_id }: BugTimer) => ({ kind: 'bug' as const, task_id: bug_id, task_code: bug_code, title, project_id });
  const bugs = (res?.running_bugs ?? []).map((b) => ({ ...asTask(b), stage: b.status, timer_started_at: b.timer_started_at, as_tester: b.status === 'qa_in_progress' }));
  const bug = res?.resumable_bug;
  return {
    running: [...(res?.running ?? []).map((t) => ({ ...t, kind: 'task' as const })), ...bugs],
    resumable: res?.resumable ? { ...res.resumable, kind: 'task' } : bug ? { ...asTask(bug), paused_at: bug.paused_at, reason: bug.reason } : null,
  };
}

/** Where the task or bug opens. */
export function timerLink(t: { kind: 'task' | 'bug'; task_id: number; project_id?: number | null }): string {
  return t.kind === 'bug' ? `/projects/${t.project_id}?bug=${t.task_id}` : `/my-tasks?task=${t.task_id}`;
}

export interface PausedOtherTask {
  task_id: number;
  task_code: string | null;
  title: string;
  logged_minutes: number;
}

/** Unwraps the API envelope (`{ data }`) when there is one. */
export function unwrap<T>(res: unknown): T {
  if (res && typeof res === 'object' && 'data' in (res as Record<string, unknown>) && !('running' in (res as Record<string, unknown>))) {
    return (res as { data: T }).data;
  }
  return res as T;
}

/** "1:05:09" under a day; the chip ticks every second like Jira's timer. */
export function formatTimerClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Seconds the timer has run, using the server's clock so a wrong PC clock does not skew it. */
export function elapsedSeconds(startedAt: string, nowMs: number, serverOffsetMs = 0): number {
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((nowMs + serverOffsetMs - started) / 1000));
}

/** Server time minus local time when the state was fetched. */
export function serverOffset(serverTime: string | undefined, fetchedAtMs: number): number {
  const t = serverTime ? new Date(serverTime).getTime() : NaN;
  return Number.isFinite(t) ? t - fetchedAtMs : 0;
}

/** The message shown when starting one task paused others: "TASK-12 paused (25m logged)". */
export function pausedOthersMessage(paused: PausedOtherTask[] | null | undefined): string | null {
  if (!paused || paused.length === 0) return null;
  const label = (p: PausedOtherTask) => p.task_code || `#${p.task_id}`;
  const logged = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
  if (paused.length === 1) {
    const p = paused[0];
    return `${label(p)} paused${p.logged_minutes > 0 ? ` (${logged(p.logged_minutes)} logged)` : ''}. Only one timer runs at a time.`;
  }
  return `${paused.map(label).join(', ')} paused. Only one timer runs at a time.`;
}

export function pausedReasonText(reason: string): string {
  switch (reason) {
    case 'break':
      return 'paused for your break';
    case 'punch_out':
      return 'paused at clock-out';
    default:
      return 'paused';
  }
}
