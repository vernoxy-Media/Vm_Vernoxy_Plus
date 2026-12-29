/** What a work-from-home, on-duty, partial-day or overtime request must look like. Pure. */
import type { AttendanceRules, RequestKind } from './attendance-rules';
import { addDays, eachDate, type DayPart } from './day-plan';

export const KIND_LABEL: Record<RequestKind, string> = {
  wfh: 'Work from home',
  remote: 'Remote work',
  on_duty: 'On duty',
  partial_day: 'Partial day',
  overtime: 'Overtime',
};
export const PLACE_KINDS: RequestKind[] = ['wfh', 'remote', 'on_duty'];
export const MODE_OF_KIND: Partial<Record<RequestKind, string>> = { wfh: 'Work From Home', remote: 'Remote', on_duty: 'On Duty' };

export type PartialKind = 'late_arrival' | 'early_leaving' | 'time_off';

export interface NewWorkRequest {
  kind: RequestKind;
  from: string;
  to: string;
  dayPart: DayPart;
  partialKind: PartialKind | null;
  /** "HH:MM", only for time off in the middle of the day */
  startTime: string | null;
  minutes: number | null;
  place: string | null;
  reason: string;
}

export interface OpenRequest {
  request_no: string;
  kind: RequestKind;
  from_date: string;
  to_date: string;
  day_part: DayPart;
  status: string;
}

type Problem = { code: string; message: string } | null;
const bad = (code: string, message: string): Problem => ({ code, message });
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

const MAX_DAYS = 31;

/** The first thing wrong with a request, before anything is looked up. */
export function checkRequest(r: NewWorkRequest, rules: AttendanceRules, today: string, forSelf: boolean): Problem {
  const label = KIND_LABEL[r.kind];
  if (!rules[r.kind].enabled) return bad('KIND_OFF', `${label} requests are switched off. Please ask HR.`);
  if (!isDate(r.from) || !isDate(r.to)) return bad('INVALID_DATE', 'Please choose a valid date.');
  if (r.to < r.from) return bad('INVALID_RANGE', 'The last day cannot be before the first day.');
  const days = eachDate(r.from, r.from > r.to ? r.from : r.to > addDays(r.from, MAX_DAYS) ? addDays(r.from, MAX_DAYS) : r.to).length;
  if (days > MAX_DAYS) return bad('TOO_LONG', `One request can cover at most ${MAX_DAYS} days.`);
  if (r.reason.trim().length < 3) return bad('REASON_REQUIRED', 'Please write a short reason for the approver.');
  if (forSelf && rules.past_days_limit && r.from < addDays(today, -rules.past_days_limit)) {
    return bad('TOO_OLD', `Only the last ${rules.past_days_limit} days can be requested. Please ask HR for an older day.`);
  }
  if (r.from > addDays(today, 180)) return bad('TOO_FAR', 'Please choose a day within the next 6 months.');

  if (r.dayPart !== 'FULL_DAY' && r.from !== r.to) return bad('HALF_OF_MANY', 'A half day is for one day only.');
  if (r.kind === 'partial_day') {
    const max = rules.partial_day.max_minutes;
    if (r.from !== r.to) return bad('ONE_DAY', 'A partial day is for one day only.');
    if (!r.partialKind) return bad('PARTIAL_KIND', 'Choose late arrival, early leaving or time off.');
    if (!r.minutes || !Number.isInteger(r.minutes) || r.minutes < 5) return bad('MINUTES', 'Say for how long, at least 5 minutes.');
    if (r.minutes > max) return bad('MINUTES_MAX', `A partial day can be at most ${max} minutes. For longer, please apply for a half-day leave.`);
    if (r.partialKind === 'time_off' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.startTime ?? '')) return bad('START_TIME', 'Say when the time off starts.');
  }
  if (r.kind === 'overtime') {
    if (r.from !== r.to) return bad('ONE_DAY', 'Overtime is requested one day at a time.');
    if (r.from >= today) return bad('NOT_FINISHED', 'Overtime can be requested once the day is over.');
    if (!r.minutes || !Number.isInteger(r.minutes)) return bad('MINUTES', 'Say how much overtime you worked.');
    if (r.minutes < rules.overtime.min_minutes) return bad('MINUTES_MIN', `Overtime counts from ${rules.overtime.min_minutes} minutes.`);
  }
  return null;
}

const partsTouch = (a: DayPart, b: DayPart) => a === 'FULL_DAY' || b === 'FULL_DAY' || a === b;

/** An open or approved request that covers the same time, or null. */
export function findClash(r: NewWorkRequest, others: OpenRequest[]): OpenRequest | null {
  return (
    others.find((o) => {
      if (o.status !== 'pending' && o.status !== 'approved') return false;
      if (o.to_date < r.from || o.from_date > r.to) return false;
      const bothPlaces = PLACE_KINDS.includes(o.kind) && PLACE_KINDS.includes(r.kind);
      return bothPlaces ? partsTouch(o.day_part, r.dayPart) : o.kind === r.kind;
    }) ?? null
  );
}

/** Whether one more request fits in the month. `used` counts days (partial day: times). */
export function checkMonthlyLimit(kind: RequestKind, wanted: number, used: number, rules: AttendanceRules): Problem {
  const limit = kind === 'overtime' ? 0 : rules[kind].monthly_limit;
  if (!limit || used + wanted <= limit) return null;
  const unit = kind === 'partial_day' ? (limit === 1 ? 'time' : 'times') : limit === 1 ? 'day' : 'days';
  const left = Math.max(0, limit - used);
  return bad('MONTHLY_LIMIT', `${KIND_LABEL[kind]} is allowed ${limit} ${unit} a month and you have ${left} left. Please ask HR.`);
}

/** "2 h", "45 min", "1 h 30 min" */
export function sayMinutes(m: number): string {
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h ? `${h} h${rest ? ` ${rest} min` : ''}` : `${rest} min`;
}
