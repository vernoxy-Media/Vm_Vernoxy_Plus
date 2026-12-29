/**
 * Time spent on a bug, Jira style: the sum of every stretch the bug was worked on in "In development" (dev) or
 * "In QA" (qa). A bug can go back to development after a failed QA, so each round counts, not just the first one.
 * The stretches come from the bug's history: a move into a working status starts one, Pause or the next move ends
 * it, Resume starts the next. The stretch that is still open is reported as `*_running_since` so the screen can
 * keep counting up.
 */
export const BUG_TIMER_PAUSED = 'timer_paused';
export const BUG_TIMER_RESUMED = 'timer_resumed';

export interface BugStatusMove {
  at: Date;
  /** The status moved to, or BUG_TIMER_PAUSED / BUG_TIMER_RESUMED. */
  to: string;
  by?: number | null;
}

export type BugWorkKind = 'development' | 'qa';

/** One finished stretch of work, for the work log. */
export interface BugWorkSession {
  kind: BugWorkKind;
  from: Date;
  to: Date;
  seconds: number;
  by: number | null;
}

export interface BugTimes {
  dev_closed_seconds: number;
  qa_closed_seconds: number;
  dev_running_since: Date | null;
  qa_running_since: Date | null;
  sessions: BugWorkSession[];
}

const WORK: Record<string, BugWorkKind | undefined> = { dev_in_progress: 'development', qa_in_progress: 'qa' };

export const isBugWorkStatus = (status: string): boolean => WORK[status] !== undefined;

export function computeBugTimes(moves: BugStatusMove[]): BugTimes {
  const sorted = [...moves].sort((a, b) => a.at.getTime() - b.at.getTime());
  const sessions: BugWorkSession[] = [];
  let status: string | null = null;
  let open: { kind: BugWorkKind; from: Date; by: number | null } | null = null;

  const close = (at: Date) => {
    if (!open) return;
    const seconds = Math.max(0, Math.round((at.getTime() - open.from.getTime()) / 1000));
    sessions.push({ ...open, to: at, seconds });
    open = null;
  };
  const start = (m: BugStatusMove) => {
    const kind = status ? WORK[status] : undefined;
    if (kind && !open) open = { kind, from: m.at, by: m.by ?? null };
  };

  for (const m of sorted) {
    if (m.to === BUG_TIMER_PAUSED) close(m.at);
    else if (m.to === BUG_TIMER_RESUMED) start(m);
    else if (m.to !== status) {
      close(m.at);
      status = m.to;
      start(m);
    } // a repeated status is not a move
  }

  const total = (kind: BugWorkKind) => sessions.filter((s) => s.kind === kind).reduce((sum, s) => sum + s.seconds, 0);
  const running = open as { kind: BugWorkKind; from: Date } | null;
  return {
    dev_closed_seconds: total('development'),
    qa_closed_seconds: total('qa'),
    dev_running_since: running?.kind === 'development' ? running.from : null,
    qa_running_since: running?.kind === 'qa' ? running.from : null,
    sessions,
  };
}

/** Total seconds as of `now`, counting the open stretch. */
export function totalBugSeconds(t: BugTimes, now: Date): number {
  const running = (s: Date | null) => (s ? Math.max(0, Math.round((now.getTime() - s.getTime()) / 1000)) : 0);
  return t.dev_closed_seconds + t.qa_closed_seconds + running(t.dev_running_since) + running(t.qa_running_since);
}
