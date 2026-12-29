/** What requests, rosters and device files mean on the screen. Pure, so it can be tested. */
import type { AttendanceRules, DayEdit, DayPart, NewWorkRequest, PartialKind, RequestKind, RequestPolicy, WorkRequest } from '../types/work-requests.types';

export const KIND_LABEL: Record<RequestKind, string> = {
  wfh: 'Work from home',
  remote: 'Remote work',
  on_duty: 'On duty',
  partial_day: 'Partial day',
  overtime: 'Overtime',
};
export const PART_LABEL: Record<DayPart, string> = { FULL_DAY: 'Full day', FIRST_HALF: 'First half', SECOND_HALF: 'Second half' };
export const PARTIAL_LABEL: Record<PartialKind, string> = { late_arrival: 'Late arrival', early_leaving: 'Early leaving', time_off: 'Time off in between' };

export type RequestView = 'regularization' | 'place' | 'partial' | 'overtime';
export const VIEW_KINDS: Record<Exclude<RequestView, 'regularization'>, RequestKind[]> = {
  place: ['wfh', 'remote', 'on_duty'],
  partial: ['partial_day'],
  overtime: ['overtime'],
};
export const viewOfKind = (k: RequestKind): Exclude<RequestView, 'regularization'> => (k === 'partial_day' ? 'partial' : k === 'overtime' ? 'overtime' : 'place');

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
export const startOfWeek = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** "2 h", "45 min", "1 h 30 min" */
export function sayMinutes(m: number): string {
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h ? `${h} h${rest ? ` ${rest} min` : ''}` : `${rest} min`;
}

/** "14:00" → "02:00 PM" */
export function clock12(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** The part of a request that is not its kind and its dates */
export function detailOf(r: Pick<WorkRequest, 'kind' | 'from_date' | 'to_date' | 'day_part' | 'partial_kind' | 'start_time' | 'minutes' | 'place'>): string {
  if (r.kind === 'overtime') return sayMinutes(r.minutes ?? 0);
  if (r.kind === 'partial_day') {
    const what = r.partial_kind ? PARTIAL_LABEL[r.partial_kind] : 'Partial day';
    return `${what}, ${sayMinutes(r.minutes ?? 0)}${r.start_time ? ` from ${clock12(r.start_time)}` : ''}`;
  }
  const n = daysBetween(r.from_date, r.to_date);
  return [n > 1 ? `${n} days` : PART_LABEL[r.day_part], r.place].filter(Boolean).join(', ');
}

/** What is left this month, or null without a limit */
export function leftThisMonth(kind: RequestKind, p: RequestPolicy): { left: number; limit: number } | null {
  const limit = kind === 'overtime' ? 0 : p.rules[kind].monthly_limit;
  return limit ? { left: Math.max(0, limit - (p.used[kind] ?? 0)), limit } : null;
}

export interface RequestFields {
  kind: RequestKind;
  from: string;
  to: string;
  part: DayPart;
  partial: PartialKind;
  start: string;
  minutes: number;
  place: string;
  reason: string;
}

/** The first thing to correct before the request can be sent, or null. The server checks everything again. */
export function requestError(f: RequestFields, rules: AttendanceRules): string | null {
  if (!f.from) return 'Choose the date.';
  if (f.kind === 'overtime') {
    if (!(f.minutes >= rules.overtime.min_minutes)) return `Overtime counts from ${rules.overtime.min_minutes} minutes.`;
  } else if (f.kind === 'partial_day') {
    if (!(f.minutes >= 5)) return 'Say for how long, at least 5 minutes.';
    if (f.minutes > rules.partial_day.max_minutes) return `A partial day can be at most ${sayMinutes(rules.partial_day.max_minutes)}. For longer, apply for a half-day leave.`;
    if (f.partial === 'time_off' && !f.start) return 'Say when the time off starts.';
  } else {
    if (!f.to) return 'Choose the last day.';
    if (f.to < f.from) return 'The last day cannot be before the first day.';
    if (daysBetween(f.from, f.to) > 31) return 'One request can cover at most 31 days.';
    if (f.kind === 'on_duty' && !f.place.trim()) return 'Say where you will be on duty.';
  }
  return f.reason.trim().length < 3 ? 'Write a short reason for the approver.' : null;
}

/** Only the fields that belong to that kind of request */
export function toPayload(f: RequestFields, empId?: number): NewWorkRequest {
  const base = { kind: f.kind, from_date: f.from, reason: f.reason.trim(), ...(empId ? { emp_id: empId } : {}) };
  if (f.kind === 'overtime') return { ...base, minutes: f.minutes };
  if (f.kind === 'partial_day') return { ...base, partial_kind: f.partial, minutes: f.minutes, ...(f.partial === 'time_off' ? { start_time: f.start } : {}) };
  return { ...base, to_date: f.to, day_part: f.from === f.to ? f.part : 'FULL_DAY', ...(f.place.trim() ? { place: f.place.trim() } : {}) };
}

export function requestDecided(r: WorkRequest): string {
  const what = `${KIND_LABEL[r.kind]} for ${r.employee_name}`;
  if (r.status === 'approved') return `${what} is approved.`;
  if (r.status === 'rejected') return `${what} is rejected. The employee has been told why.`;
  return `${what} is approved by you${r.pending_with ? ` and now waits for ${r.pending_with}` : ''}.`;
}

// ---------------------------------------------------------------- editing a day

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function dayEditError(d: DayEdit, isToday: boolean): string | null {
  if (d.check_in) {
    if (!d.check_out && !isToday) return 'Enter the check-out time: this day is over.';
    if (d.check_out && mins(d.check_out) <= mins(d.check_in)) return 'The check-out must be later than the check-in.';
    const list = [...d.breaks].sort((a, b) => a.start.localeCompare(b.start));
    for (const [i, b] of list.entries()) {
      if (!b.start || !b.end) return 'Fill in both times of every break.';
      if (mins(b.end) <= mins(b.start)) return 'A break must end after it starts.';
      if (mins(b.start) < mins(d.check_in) || (d.check_out && mins(b.end) > mins(d.check_out))) return 'Every break must be between the check-in and the check-out.';
      if (i && mins(b.start) < mins(list[i - 1].end)) return 'Two breaks overlap.';
    }
  } else if (d.check_out || d.breaks.length) return 'Enter the check-in time.';
  return d.reason.trim().length < 3 ? 'Say why the day is changed.' : null;
}

/** Worked minutes of the day being edited, or null while it is not complete */
export function workedMinutes(d: Pick<DayEdit, 'check_in' | 'check_out' | 'breaks'>): number | null {
  if (!d.check_in || !d.check_out) return null;
  const breaks = d.breaks.reduce((n, b) => n + (b.start && b.end ? Math.max(0, mins(b.end) - mins(b.start)) : 0), 0);
  return Math.max(0, mins(d.check_out) - mins(d.check_in) - breaks);
}

// ---------------------------------------------------------------- punches from a file

/** The most punches the server takes in one call */
export const PUNCHES_PER_CALL = 2000;

/** "1042,2026-11-14 09:31:05" lines, as devices export them; date and time may be two columns. A header line is left out. */
export function parsePunchFile(text: string): Array<{ code: string; time: string }> {
  const out: Array<{ code: string; time: string }> = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const cells = raw.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, '').trim());
    const at = cells.findIndex((c) => /^(\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4})/.test(c));
    if (at < 1 || !cells[0]) continue;
    const time = /\d{1,2}:\d{2}/.test(cells[at]) ? cells[at] : `${cells[at]} ${cells[at + 1] ?? ''}`.trim();
    out.push({ code: cells[0], time });
  }
  return out;
}

const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

export function penaltyRuleText(p: AttendanceRules['penalty']): string {
  if (!p.enabled) return 'Late penalties are switched off.';
  const free = p.free_lates ? `The first ${p.free_lates} late ${p.free_lates === 1 ? 'arrival' : 'arrivals'} of a month cost nothing. After that, ` : '';
  const each = p.every === 1 ? 'every late arrival' : `every ${nth(p.every)} late arrival`;
  const cost = p.days === 1 ? 'a full day' : 'half a day';
  return `${free}${free ? each : each[0].toUpperCase() + each.slice(1)} costs ${cost}${p.affects_pay ? ' of pay' : ', shown to the employee but not taken off the pay'}.`;
}
