/**
 * Tempo-style weekly timesheet: rows = issues, columns = the 7 days from Monday, minutes per cell,
 * with row, day and grand totals. Days past the working week and company holidays are flagged.
 */

export interface TimesheetLogRow {
  task_id: number;
  task_code: string;
  title: string;
  project_id: number | null;
  project_name: string | null;
  /** YYYY-MM-DD of the log's start, in the server's time zone. */
  day: string;
  minutes: number;
}

export interface TimesheetDay {
  date: string;
  weekday: string;
  is_non_working: boolean;
  holiday_name: string | null;
  total_minutes: number;
}

export interface TimesheetRow {
  task_id: number;
  task_code: string;
  title: string;
  project_id: number | null;
  project_name: string | null;
  /** Minutes per day, same order as `days`. */
  minutes: number[];
  total_minutes: number;
}

export interface Timesheet {
  employee_id: number;
  employee_name: string;
  week_start: string;
  week_end: string;
  days: TimesheetDay[];
  rows: TimesheetRow[];
  total_minutes: number;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function toYmd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Monday of the week that contains `ymd` (or today). Throws on a malformed date. */
export function mondayOf(ymd?: string | null): Date {
  let d: Date;
  if (ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) throw new Error('week_start must be YYYY-MM-DD');
    d = new Date(`${ymd}T00:00:00`);
    if (Number.isNaN(d.getTime())) throw new Error('week_start is not a valid date');
  } else {
    d = new Date();
    d.setHours(0, 0, 0, 0);
  }
  const shift = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - shift);
  return d;
}

export function buildTimesheet(input: {
  employeeId: number;
  employeeName: string;
  weekStart: Date;
  logs: TimesheetLogRow[];
  holidays: Array<{ date: string; name: string }>;
  workingDaysPerWeek: number;
}): Timesheet {
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(input.weekStart);
    d.setDate(d.getDate() + i);
    return toYmd(d);
  });
  const index = new Map(dates.map((d, i) => [d, i]));
  const holidayByDate = new Map(input.holidays.map((h) => [h.date, h.name]));

  const rows = new Map<number, TimesheetRow>();
  for (const l of input.logs) {
    const i = index.get(l.day);
    if (i === undefined || l.minutes <= 0) continue;
    if (!rows.has(l.task_id)) {
      rows.set(l.task_id, {
        task_id: l.task_id,
        task_code: l.task_code,
        title: l.title,
        project_id: l.project_id,
        project_name: l.project_name,
        minutes: [0, 0, 0, 0, 0, 0, 0],
        total_minutes: 0,
      });
    }
    const r = rows.get(l.task_id)!;
    r.minutes[i] += l.minutes;
    r.total_minutes += l.minutes;
  }

  const sorted = [...rows.values()].sort((a, b) => b.total_minutes - a.total_minutes || a.task_code.localeCompare(b.task_code));
  const workingDays = Math.min(7, Math.max(1, Math.round(input.workingDaysPerWeek)));
  const days: TimesheetDay[] = dates.map((date, i) => ({
    date,
    weekday: WEEKDAYS[i],
    is_non_working: i >= workingDays || holidayByDate.has(date),
    holiday_name: holidayByDate.get(date) ?? null,
    total_minutes: sorted.reduce((n, r) => n + r.minutes[i], 0),
  }));

  return {
    employee_id: input.employeeId,
    employee_name: input.employeeName,
    week_start: dates[0],
    week_end: dates[6],
    days,
    rows: sorted,
    total_minutes: sorted.reduce((n, r) => n + r.total_minutes, 0),
  };
}
