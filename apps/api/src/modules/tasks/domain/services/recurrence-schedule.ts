import type {
  RecurrenceEndType,
  RecurrenceFrequency,
} from '../entities/task-recurrence.entity';
import { TaskRecurrenceValidationError } from '../errors/task.errors';

export interface RecurrenceRuleSpec {
  frequency: RecurrenceFrequency;
  interval_count: number;
  days_of_week: number[] | null;
  day_of_month: number | null;
  is_last_day_of_month: boolean;
  start_date: string;
  end_type: RecurrenceEndType;
  end_date: string | null;
  max_occurrences: number | null;
  occurrences_created: number;
  next_run_date: string | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Returns YYYY-MM-DD in Asia/Kolkata calendar time. */
export function toIstDateString(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  const d = parts.find((p) => p.type === 'day')!.value;
  return `${y}-${m}-${d}`;
}

export function parseIsoDateUtc(iso: string): Date {
  if (!ISO_DATE_RE.test(iso)) {
    throw new TaskRecurrenceValidationError(`Invalid date "${iso}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    throw new TaskRecurrenceValidationError(`Invalid calendar date "${iso}".`);
  }
  return dt;
}

export function formatUtcDateIso(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDaysToIso(iso: string, days: number): string {
  const dt = parseIsoDateUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDateIso(dt);
}

export function daysInMonthUtc(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function diffCalendarDays(aIso: string, bIso: string): number {
  const a = parseIsoDateUtc(aIso).getTime();
  const b = parseIsoDateUtc(bIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Checks if `candidateIso` is a valid occurrence on or after `start_date` for the given rule,
 * and returns the next occurrence >= `fromIso` (ignoring `occurrences_created` cap unless checked by caller).
 */
export function findNextOccurrenceOnOrAfter(
  rule: Pick<
    RecurrenceRuleSpec,
    | 'frequency'
    | 'interval_count'
    | 'days_of_week'
    | 'day_of_month'
    | 'is_last_day_of_month'
    | 'start_date'
    | 'end_type'
    | 'end_date'
  >,
  fromIso: string,
): string | null {
  const startIso = rule.start_date;
  const effectiveFrom = fromIso < startIso ? startIso : fromIso;
  const interval = Math.max(1, rule.interval_count);

  let candidate: string | null = null;

  if (rule.frequency === 'daily') {
    const delta = diffCalendarDays(startIso, effectiveFrom);
    const rem = delta % interval;
    const step = rem === 0 ? 0 : interval - rem;
    candidate = addDaysToIso(effectiveFrom, step);
  } else if (rule.frequency === 'weekly') {
    const days = (rule.days_of_week && rule.days_of_week.length > 0
      ? rule.days_of_week
      : [parseIsoDateUtc(startIso).getUTCDay()]
    ).slice().sort((a, b) => a - b);
    const daySet = new Set(days);

    // Anchor weeks to the Sunday of start_date's week
    const startDt = parseIsoDateUtc(startIso);
    const startWeekSunday = addDaysToIso(startIso, -startDt.getUTCDay());

    let cursor = effectiveFrom;
    for (let guard = 0; guard < 366 * interval + 14; guard++) {
      const dt = parseIsoDateUtc(cursor);
      const weeksSinceStart = Math.floor(diffCalendarDays(startWeekSunday, cursor) / 7);
      if (weeksSinceStart >= 0 && weeksSinceStart % interval === 0 && daySet.has(dt.getUTCDay())) {
        candidate = cursor;
        break;
      }
      cursor = addDaysToIso(cursor, 1);
    }
  } else {
    // monthly
    const startDt = parseIsoDateUtc(startIso);
    const fromDt = parseIsoDateUtc(effectiveFrom);
    const startMonths = startDt.getUTCFullYear() * 12 + startDt.getUTCMonth();
    const fromMonths = fromDt.getUTCFullYear() * 12 + fromDt.getUTCMonth();
    let monthOffset = Math.max(0, fromMonths - startMonths);
    const rem = monthOffset % interval;
    if (rem !== 0) monthOffset += interval - rem;

    for (let guard = 0; guard < 240; guard++) {
      const totalMonths = startMonths + monthOffset;
      const year = Math.floor(totalMonths / 12);
      const month0 = totalMonths % 12;
      const maxD = daysInMonthUtc(year, month0);
      const targetDay = rule.is_last_day_of_month
        ? maxD
        : Math.min(rule.day_of_month ?? startDt.getUTCDate(), maxD);
      const cand = formatUtcDateIso(new Date(Date.UTC(year, month0, targetDay)));
      if (cand >= effectiveFrom) {
        candidate = cand;
        break;
      }
      monthOffset += interval;
    }
  }

  if (!candidate) return null;
  if (rule.end_type === 'on_date' && rule.end_date && candidate > rule.end_date) {
    return null;
  }
  return candidate;
}

export function computeNextNDates(rule: RecurrenceRuleSpec, n = 3): string[] {
  const out: string[] = [];
  if (rule.end_type === 'after_count' && rule.max_occurrences != null) {
    const remaining = rule.max_occurrences - rule.occurrences_created;
    if (remaining <= 0) return out;
    n = Math.min(n, remaining);
  }
  let cursor = rule.next_run_date ?? rule.start_date;
  for (let i = 0; i < n; i++) {
    const next = findNextOccurrenceOnOrAfter(rule, cursor);
    if (!next) break;
    out.push(next);
    cursor = addDaysToIso(next, 1);
  }
  return out;
}

/**
 * Anti-flood rule: if multiple occurrences were missed while the server was down,
 * return ONLY the latest missed occurrence date (<= todayIso), and advance next_run_date
 * to the next scheduled occurrence strictly after todayIso.
 */
export function pickLatestMissedAndNextRun(
  rule: RecurrenceRuleSpec,
  todayIso: string,
): {
  latestMissedDate: string | null;
  nextRunDate: string | null;
  completed: boolean;
} {
  if (!rule.next_run_date || rule.next_run_date > todayIso) {
    return {
      latestMissedDate: null,
      nextRunDate: rule.next_run_date,
      completed: false,
    };
  }

  if (
    rule.end_type === 'after_count' &&
    rule.max_occurrences != null &&
    rule.occurrences_created >= rule.max_occurrences
  ) {
    return { latestMissedDate: null, nextRunDate: null, completed: true };
  }

  let latestMissed: string | null = null;
  let cursor = rule.next_run_date;

  for (let guard = 0; guard < 1000; guard++) {
    const occ = findNextOccurrenceOnOrAfter(rule, cursor);
    if (!occ || occ > todayIso) break;
    latestMissed = occ;
    cursor = addDaysToIso(occ, 1);
  }

  if (!latestMissed) {
    // Next occurrence was pushed past end_date
    return { latestMissedDate: null, nextRunDate: null, completed: true };
  }

  const nextAfterCreateCount = rule.occurrences_created + 1;
  if (
    rule.end_type === 'after_count' &&
    rule.max_occurrences != null &&
    nextAfterCreateCount >= rule.max_occurrences
  ) {
    return { latestMissedDate: latestMissed, nextRunDate: null, completed: true };
  }

  const nextRunDate = findNextOccurrenceOnOrAfter(rule, addDaysToIso(todayIso, 1));
  return {
    latestMissedDate: latestMissed,
    nextRunDate,
    completed: nextRunDate === null,
  };
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatRecurrenceSummary(
  rule: Pick<
    RecurrenceRuleSpec,
    | 'frequency'
    | 'interval_count'
    | 'days_of_week'
    | 'day_of_month'
    | 'is_last_day_of_month'
    | 'start_date'
    | 'end_type'
    | 'end_date'
    | 'max_occurrences'
  >,
): string {
  const n = rule.interval_count;
  let freqPart = '';
  if (rule.frequency === 'daily') {
    freqPart = n === 1 ? 'Every day' : `Every ${n} days`;
  } else if (rule.frequency === 'weekly') {
    const days = (rule.days_of_week ?? [])
      .slice()
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_NAMES[d] ?? '')
      .filter(Boolean);
    const dayStr = days.length ? days.join(' and ') : '';
    freqPart = n === 1 ? `Every ${dayStr || 'week'}` : `Every ${n} weeks${dayStr ? ` on ${dayStr}` : ''}`;
  } else {
    const domStr = rule.is_last_day_of_month ? 'on the last day' : `on day ${rule.day_of_month ?? 1}`;
    freqPart = n === 1 ? `Monthly ${domStr}` : `Every ${n} months ${domStr}`;
  }

  const startDt = parseIsoDateUtc(rule.start_date);
  const startLabel = startDt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  let endPart = '';
  if (rule.end_type === 'on_date' && rule.end_date) {
    const endLabel = parseIsoDateUtc(rule.end_date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    endPart = `, until ${endLabel}`;
  } else if (rule.end_type === 'after_count' && rule.max_occurrences != null) {
    endPart = `, ${rule.max_occurrences} time${rule.max_occurrences === 1 ? '' : 's'}`;
  }

  return `${freqPart}, from ${startLabel}${endPart}`;
}
