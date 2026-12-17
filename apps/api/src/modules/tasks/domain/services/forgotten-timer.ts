import type { TimerPauseReason } from '../ports/task-timer.repository.port';

/** A punch-out is left to the attendance hook for this long before the job acts on it. */
export const PUNCH_OUT_GRACE_MS = 5 * 60_000;

/** YYYY-MM-DD of an instant in a time zone. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** The last millisecond of the local day that contains `at`. */
export function endOfLocalDay(at: Date, timeZone: string): Date {
  const day = localDate(at, timeZone);
  // Walk forward in 15-minute steps (time zones are whole quarter hours) to the first instant of the next day
  let t = at.getTime() - (at.getTime() % 900_000);
  while (localDate(new Date(t), timeZone) === day) t += 900_000;
  return new Date(t - 1);
}

/**
 * Decides whether a running timer was forgotten, and when to stop it:
 *  1. the person punched out after starting it → stop at the punch-out;
 *  2. it has run a full working day (`maxMinutes`) → stop at start + maxMinutes;
 *  3. it is still running on a later day than it started → stop at the end of that day.
 * Returns null while it can keep running.
 */
export function decideForgottenTimer(input: {
  startedAt: Date;
  punchOutAt: Date | null;
  now: Date;
  maxMinutes: number;
  timeZone: string;
}): { endAt: Date; reason: TimerPauseReason } | null {
  const { startedAt, punchOutAt, now, timeZone } = input;
  const maxMs = Math.max(30, input.maxMinutes) * 60_000;
  const cap = new Date(startedAt.getTime() + maxMs);

  if (punchOutAt && punchOutAt.getTime() > startedAt.getTime() && now.getTime() - punchOutAt.getTime() >= PUNCH_OUT_GRACE_MS) {
    return { endAt: new Date(Math.min(punchOutAt.getTime(), cap.getTime())), reason: 'punch_out' };
  }
  if (now.getTime() >= cap.getTime()) {
    return { endAt: cap, reason: 'max_session' };
  }
  if (localDate(now, timeZone) !== localDate(startedAt, timeZone)) {
    return { endAt: endOfLocalDay(startedAt, timeZone), reason: 'day_end' };
  }
  return null;
}
