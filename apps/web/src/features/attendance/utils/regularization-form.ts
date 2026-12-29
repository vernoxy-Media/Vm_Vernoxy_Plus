/** The rules of the regularization form, without React so they can be tested. The company works in Indian time. */
const OFFSET = '+05:30';
const ZONE = 'Asia/Kolkata';

export const DEFAULT_REQUEST_TYPES = ['Missing Clock Out', 'Missing Clock In', 'Both Clock In & Out', 'Incorrect Time', 'Full Day Missed', 'On Duty / Field Work'];
export const DEFAULT_REASONS = ['Forgot to Punch', 'Device or Network Issue', 'Client Visit', 'Work From Home', 'Power Failure', 'Other'];
export const MAX_PROOF_MB = 5;

export type PunchNeed = 'required' | 'optional' | 'no';

/** Which times a request type asks for. The API applies the same rule. */
export function punchesFor(type: string): { checkIn: PunchNeed; checkOut: PunchNeed } {
  switch (type) {
    case 'Missing Clock In':
      return { checkIn: 'required', checkOut: 'no' };
    case 'Missing Clock Out':
      return { checkIn: 'no', checkOut: 'required' };
    case 'Both Clock In & Out':
    case 'Incorrect Time':
    case 'Full Day Missed':
    case 'On Duty / Field Work':
      return { checkIn: 'required', checkOut: 'required' };
    default:
      // A type the administrator added: either time, at least one
      return { checkIn: 'optional', checkOut: 'optional' };
  }
}

/** The type that fits what is missing. While somebody is still working today, only the check-in can be wrong. */
export function suggestType(hasIn: boolean, hasOut: boolean, isToday: boolean): string {
  if (!hasIn) return isToday ? 'Missing Clock In' : 'Both Clock In & Out';
  if (!hasOut) return isToday ? 'Missing Clock In' : 'Missing Clock Out';
  return 'Incorrect Time';
}

/** "2026-11-14" + "18:30" → the instant, on the next day for a night shift */
export function punchIso(date: string, time: string, nextDay = false): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) return null;
  const d = new Date(`${date}T${time.slice(0, 5)}:00${OFFSET}`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + (nextDay ? 24 * 60 * 60 * 1000 : 0)).toISOString();
}

/** An instant as the "HH:MM" a time input holds */
export const isoToTime = (iso: string): string => new Date(iso).toLocaleTimeString('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
export const isoToDate = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONE });
export const isoToLabel = (iso?: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString('en-US', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
};

export interface DayAfterApproval {
  checkIn: string | null;
  checkOut: string | null;
  /** null while one of the two times is still open */
  workedMinutes: number | null;
  breakMinutes: number;
}

/** The day as it will be once approved: breaks outside the new times fall away and a break left open ends at the check-out. */
export function dayAfterApproval(checkIn: string | null, checkOut: string | null, breaks: Array<{ start: string; end: string | null }>): DayAfterApproval {
  if (!checkIn || !checkOut) return { checkIn, checkOut, workedMinutes: null, breakMinutes: 0 };
  const from = Date.parse(checkIn);
  const to = Date.parse(checkOut);
  let pause = 0;
  for (const b of breaks) pause += Math.max(0, Math.min(b.end ? Date.parse(b.end) : to, to) - Math.max(Date.parse(b.start), from));
  const breakMinutes = Math.floor(pause / 60000);
  return { checkIn, checkOut, breakMinutes, workedMinutes: Math.max(0, Math.floor((to - from) / 60000) - breakMinutes) };
}

export interface FormValues {
  date: string;
  type: string;
  inTime: string;
  outTime: string;
  nextDay: boolean;
  recordedIn: string | null;
  recordedOut: string | null;
}

/** The two times to send, and the first thing wrong with them. */
export function readTimes(v: FormValues, now = Date.now()): { checkIn: string | null; checkOut: string | null; error: string | null } {
  const need = punchesFor(v.type);
  const checkIn = need.checkIn === 'no' || !v.inTime ? null : punchIso(v.date, v.inTime);
  const checkOut = need.checkOut === 'no' || !v.outTime ? null : punchIso(v.date, v.outTime, v.nextDay);
  const fail = (error: string) => ({ checkIn, checkOut, error });
  if (need.checkIn === 'required' && !checkIn) return fail('Enter the correct check-in time.');
  if (need.checkOut === 'required' && !checkOut) return fail('Enter the correct check-out time.');
  if (!checkIn && !checkOut) return fail('Enter the check-in or the check-out time.');
  const start = checkIn ?? v.recordedIn;
  const end = checkOut ?? v.recordedOut;
  if (!start) return fail('This day has no check-in. Choose "Both Clock In & Out" and give both times.');
  if (end && Date.parse(end) <= Date.parse(start)) return fail('The check-out must be later than the check-in. Tick "Next day" for a night shift.');
  if (end && Date.parse(end) - Date.parse(start) > 16 * 60 * 60 * 1000) return fail('These times are more than 16 hours apart. Please check them.');
  if ([checkIn, checkOut].some((t) => t && Date.parse(t) > now + 60 * 1000)) return fail('A time in the future cannot be requested.');
  return { checkIn, checkOut, error: null };
}

export function proofError(file: { size: number; type: string } | null): string | null {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) return 'The proof must be a JPG, PNG, WebP or PDF file.';
  return file.size > MAX_PROOF_MB * 1024 * 1024 ? `The proof can be at most ${MAX_PROOF_MB} MB.` : null;
}

export const minutesLabel = (m: number): string => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
