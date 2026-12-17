import { customFetch } from '@vernoxy-pulse/api-client';
import type { WorkLogCategory } from './task-work-logs.api';

const unwrap = <T,>(res: T | { data?: T }): T => ((res as { data?: T })?.data ?? res) as T;

const qs = (params: Record<string, string | number | null | undefined>) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') q.set(k, String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : '';
};

/* ---------------- Weekly timesheet ---------------- */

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
  people: Array<{ emp_id: number; name: string }>;
  scoped_to_managed_projects: boolean;
  working_hours_per_day: number;
}

export interface TimesheetQuery {
  week_start: string;
  employee_id?: number | null;
}

export const timesheetUrl = (q: TimesheetQuery, exportFile = false) =>
  `/api/v1/time-tracking/timesheet${exportFile ? '/export' : ''}${qs({ week_start: q.week_start, employee_id: q.employee_id })}`;

export async function fetchTimesheet(q: TimesheetQuery): Promise<Timesheet> {
  return unwrap(await customFetch<Timesheet>(timesheetUrl(q)));
}

/* ---------------- Project time report ---------------- */

export interface TimeSplit {
  estimate_minutes: number;
  logged_minutes: number;
  remaining_minutes: number;
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
}

export interface TimeReportIssueRow extends TimeSplit {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  sprint_id: number | null;
  sprint_name: string | null;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  /** All-time logged on the issue (estimate comparison ignores report filters). */
  total_logged_minutes: number;
  over_by_minutes: number;
}

export interface TimeReportGroupRow extends TimeSplit {
  id: number | null;
  key: string | null;
  name: string;
  color?: string | null;
  issues: number;
}

export interface TimeReportPersonRow {
  employee_id: number;
  name: string;
  logged_minutes: number;
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
}

export interface ProjectTimeReport {
  project_id: number;
  totals: TimeSplit & { issues: number; over_estimate_issues: number };
  by_epic: TimeReportGroupRow[];
  by_sprint: TimeReportGroupRow[];
  by_person: TimeReportPersonRow[];
  issues: TimeReportIssueRow[];
  top_over_estimate: TimeReportIssueRow[];
}

export interface TimeReportQuery {
  from?: string | null;
  to?: string | null;
  employee_id?: number | null;
  category?: WorkLogCategory | null;
  sprint_id?: number | null;
}

export const projectTimeReportUrl = (projectId: number, q: TimeReportQuery, exportFile = false) =>
  `/api/v1/projects/${projectId}/reports/time${exportFile ? '/export' : ''}${qs({ ...q })}`;

export async function fetchProjectTimeReport(projectId: number, q: TimeReportQuery): Promise<ProjectTimeReport> {
  return unwrap(await customFetch<ProjectTimeReport>(projectTimeReportUrl(projectId, q)));
}

/** Open issues the current user can log time on (their board), for the timesheet's "Log time" picker. */
export async function fetchMyLoggableIssues(): Promise<Array<{ task_id: number; task_code: string; title: string; stage: string }>> {
  const res = unwrap(await customFetch<{ columns: Record<string, Array<{ task_id: number; task_code: string; title: string; stage: string }>> }>(
    '/api/v1/my-tasks/board',
  ));
  return Object.values(res?.columns ?? {})
    .flat()
    .filter((t) => t.stage !== 'completed');
}
