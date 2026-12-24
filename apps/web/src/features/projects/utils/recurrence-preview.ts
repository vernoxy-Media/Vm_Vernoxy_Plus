import type { RecurrenceEndType, RecurrenceFrequency } from '../api/task-recurrence.api';

export interface RecurrencePreviewInput {
  frequency: RecurrenceFrequency;
  interval_count: number;
  days_of_week: number[] | null;
  day_of_month: number | null;
  is_last_day_of_month: boolean;
  start_date: string;
  end_type: RecurrenceEndType;
  end_date: string | null;
  max_occurrences: number | null;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseUtc(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return dt;
}

function addDays(iso: string, days: number): string {
  const dt = parseUtc(iso)!;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDays(aIso: string, bIso: string): number {
  return Math.round((parseUtc(bIso)!.getTime() - parseUtc(aIso)!.getTime()) / 86_400_000);
}

export function formatRecurrenceSummaryText(input: RecurrencePreviewInput): string {
  const n = Math.max(1, input.interval_count || 1);
  let freqPart = '';
  if (input.frequency === 'daily') {
    freqPart = n === 1 ? 'Every day' : `Every ${n} days`;
  } else if (input.frequency === 'weekly') {
    const days = (input.days_of_week ?? [])
      .slice()
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_NAMES[d] ?? '')
      .filter(Boolean);
    const dayStr = days.join(' and ');
    freqPart = n === 1 ? `Every ${dayStr || 'week'}` : `Every ${n} weeks${dayStr ? ` on ${dayStr}` : ''}`;
  } else {
    const domStr = input.is_last_day_of_month ? 'on the last day' : `on day ${input.day_of_month ?? 1}`;
    freqPart = n === 1 ? `Monthly ${domStr}` : `Every ${n} months ${domStr}`;
  }

  const startDt = parseUtc(input.start_date);
  const startLabel = startDt
    ? startDt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : input.start_date;

  let endPart = '';
  if (input.end_type === 'on_date' && input.end_date) {
    const endDt = parseUtc(input.end_date);
    const endLabel = endDt
      ? endDt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      : input.end_date;
    endPart = `, until ${endLabel}`;
  } else if (input.end_type === 'after_count' && input.max_occurrences != null) {
    endPart = `, ${input.max_occurrences} time${input.max_occurrences === 1 ? '' : 's'}`;
  }

  return `${freqPart}, from ${startLabel}${endPart}`;
}

export function previewNextRecurrenceDates(input: RecurrencePreviewInput, count = 3): string[] {
  const startDt = parseUtc(input.start_date);
  if (!startDt) return [];
  const limit =
    input.end_type === 'after_count' && input.max_occurrences != null
      ? Math.min(count, input.max_occurrences)
      : count;
  const interval = Math.max(1, input.interval_count || 1);
  const out: string[] = [];

  let cursor = input.start_date;
  for (let i = 0; i < limit; i++) {
    let next: string | null = null;
    if (input.frequency === 'daily') {
      const delta = diffDays(input.start_date, cursor);
      const rem = delta % interval;
      next = addDays(cursor, rem === 0 ? 0 : interval - rem);
    } else if (input.frequency === 'weekly') {
      const days =
        input.days_of_week && input.days_of_week.length > 0
          ? input.days_of_week
          : [startDt.getUTCDay()];
      const daySet = new Set(days);
      const sunday = addDays(input.start_date, -startDt.getUTCDay());
      let scan = cursor;
      for (let g = 0; g < 366 * interval + 14; g++) {
        const dt = parseUtc(scan)!;
        const weeks = Math.floor(diffDays(sunday, scan) / 7);
        if (weeks >= 0 && weeks % interval === 0 && daySet.has(dt.getUTCDay())) {
          next = scan;
          break;
        }
        scan = addDays(scan, 1);
      }
    } else {
      const cDt = parseUtc(cursor)!;
      const startMonths = startDt.getUTCFullYear() * 12 + startDt.getUTCMonth();
      const curMonths = cDt.getUTCFullYear() * 12 + cDt.getUTCMonth();
      let mOff = Math.max(0, curMonths - startMonths);
      if (mOff % interval !== 0) mOff += interval - (mOff % interval);
      for (let g = 0; g < 120; g++) {
        const tot = startMonths + mOff;
        const y = Math.floor(tot / 12);
        const m0 = tot % 12;
        const maxD = new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
        const targetD = input.is_last_day_of_month
          ? maxD
          : Math.min(input.day_of_month ?? startDt.getUTCDate(), maxD);
        const cand = new Date(Date.UTC(y, m0, targetD)).toISOString().slice(0, 10);
        if (cand >= cursor) {
          next = cand;
          break;
        }
        mOff += interval;
      }
    }

    if (!next) break;
    if (input.end_type === 'on_date' && input.end_date && next > input.end_date) break;
    out.push(next);
    cursor = addDays(next, 1);
  }

  return out;
}
