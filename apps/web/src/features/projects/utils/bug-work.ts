/** What a bug's clock is doing, for the badge in lists and on the bug itself. */
export type BugWorkState = 'running' | 'paused' | 'on_hold' | null;

export interface BugWorkFields {
  status: string;
  is_timer_running?: boolean;
  on_hold_at?: string | null;
}

export function bugWorkState(b: BugWorkFields): BugWorkState {
  if (b.status === 'done' || b.status === 'not_a_bug') return null;
  if (b.on_hold_at) return 'on_hold';
  if (b.status !== 'dev_in_progress' && b.status !== 'qa_in_progress') return null;
  return b.is_timer_running ? 'running' : 'paused';
}

/** Sentence for a history entry that is not a status change; null when it is one. */
export function bugEventText(event: string): string | null {
  switch (event) {
    case 'timer_paused':
      return 'paused the timer';
    case 'timer_resumed':
      return 'resumed the timer';
    case 'on_hold':
      return 'put the bug on hold';
    case 'qa_assignee_changed':
      return 'changed the QA person';
    case 'hold_removed':
      return 'took the bug off hold';
    default:
      return null;
  }
}

/** The person who verifies the fix: the chosen QA person, or whoever reported the bug. Same rule as the API. */
export const bugTesterId = (b: { reported_by: number | null; qa_assignee_id?: number | null }): number | null => b.qa_assignee_id ?? b.reported_by;

/** Where a closed bug goes when it is opened again; null while it is open. A rejected bug is triaged again first. */
export const reopenStatus = (status: string): 'ready_for_dev' | 'open' | null => (status === 'done' ? 'ready_for_dev' : status === 'not_a_bug' ? 'open' : null);

const AUTO_PAUSE: Record<string, string> = {
  break: 'Paused for your break',
  punch_out: 'Paused at punch out',
  switched: 'Paused because other work was started',
  max_session: 'Paused after a full working day',
  day_end: 'Paused at the end of the day',
};
export const pauseReasonText = (reason?: string | null): string => (reason && AUTO_PAUSE[reason]) || 'Paused';

/** 5400 -> "1h 30m", 40 -> "less than 1m" */
export function workDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'less than 1m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
}

/** Date to the value of a datetime-local input, in the browser's own time zone. */
export function toLocalInput(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
