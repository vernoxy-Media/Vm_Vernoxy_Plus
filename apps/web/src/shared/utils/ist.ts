/**
 * The company works in Indian time, so attendance is shown in it whatever the clock of the device says. Everything
 * here reads an instant in Asia/Kolkata, which has no daylight saving.
 */
const ZONE = 'Asia/Kolkata';
const OFFSET_MS = 330 * 60_000;

const valid = (at: string | Date): Date | null => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "07:15 AM" */
export function istTime(at?: string | Date | null): string | null {
  const d = at ? valid(at) : null;
  return d ? d.toLocaleTimeString('en-US', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: true }) : null;
}

/** Minutes after midnight in India. */
export function istMinutes(at: string | Date): number {
  const d = new Date(new Date(at).getTime() + OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Today in India as YYYY-MM-DD: the work date a punch made now belongs to. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** The digits of a running clock and its date, in India. */
export function istClock(now: Date): { hours: string; minutes: string; seconds: string; ampm: 'AM' | 'PM'; date: string } {
  const d = new Date(now.getTime() + OFFSET_MS);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = d.getUTCHours();
  return {
    hours: two(h % 12 || 12),
    minutes: two(d.getUTCMinutes()),
    seconds: two(d.getUTCSeconds()),
    ampm: h >= 12 ? 'PM' : 'AM',
    date: d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  };
}
