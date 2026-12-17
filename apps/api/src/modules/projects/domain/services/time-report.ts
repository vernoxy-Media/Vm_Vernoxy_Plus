/**
 * Project time report (Jira time tracking report + Tempo-style split): estimate vs logged per
 * issue, rolled up to epics, sprints and the project, with the Development / QA / Bug-fix split.
 * Issues are top-level tasks; a sub-task's time counts on its parent (Jira "include sub-tasks").
 */

export type TimeCategory = 'development' | 'qa' | 'bug_fix';

export interface TimeReportFilters {
  from?: Date | null;
  to?: Date | null;
  employeeId?: number | null;
  category?: TimeCategory | null;
  sprintId?: number | null;
}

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
  /** All time ever logged (unfiltered): what the estimate is compared with. */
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
  filters: { from: string | null; to: string | null; employee_id: number | null; category: TimeCategory | null; sprint_id: number | null };
  totals: TimeSplit & { issues: number; over_estimate_issues: number };
  by_epic: TimeReportGroupRow[];
  by_sprint: TimeReportGroupRow[];
  by_person: TimeReportPersonRow[];
  issues: TimeReportIssueRow[];
  top_over_estimate: TimeReportIssueRow[];
}

const emptySplit = (): TimeSplit => ({
  estimate_minutes: 0,
  logged_minutes: 0,
  remaining_minutes: 0,
  development_minutes: 0,
  qa_minutes: 0,
  bug_fix_minutes: 0,
});

function add(into: TimeSplit, r: TimeSplit): void {
  into.estimate_minutes += r.estimate_minutes;
  into.logged_minutes += r.logged_minutes;
  into.remaining_minutes += r.remaining_minutes;
  into.development_minutes += r.development_minutes;
  into.qa_minutes += r.qa_minutes;
  into.bug_fix_minutes += r.bug_fix_minutes;
}

/** Groups issue rows (already aggregated per issue in SQL) into epics and sprints. */
export function buildProjectTimeReport(
  projectId: number,
  filters: TimeReportFilters,
  issues: TimeReportIssueRow[],
  people: TimeReportPersonRow[],
): ProjectTimeReport {
  const totals = { ...emptySplit(), issues: issues.length, over_estimate_issues: 0 };
  const epics = new Map<string, TimeReportGroupRow>();
  const sprints = new Map<string, TimeReportGroupRow>();

  for (const i of issues) {
    add(totals, i);
    if (i.over_by_minutes > 0) totals.over_estimate_issues += 1;

    const ek = String(i.epic_id ?? 'none');
    if (!epics.has(ek)) {
      epics.set(ek, { id: i.epic_id, key: i.epic_key, name: i.epic_name ?? 'Issues without epic', color: i.epic_color, issues: 0, ...emptySplit() });
    }
    const e = epics.get(ek)!;
    e.issues += 1;
    add(e, i);

    const sk = String(i.sprint_id ?? 'backlog');
    if (!sprints.has(sk)) {
      sprints.set(sk, { id: i.sprint_id, key: null, name: i.sprint_name ?? 'Backlog', issues: 0, ...emptySplit() });
    }
    const s = sprints.get(sk)!;
    s.issues += 1;
    add(s, i);
  }

  // Named groups first (by logged time), "without epic" / "Backlog" last.
  const order = (a: TimeReportGroupRow, b: TimeReportGroupRow) =>
    (a.id == null ? 1 : 0) - (b.id == null ? 1 : 0) || b.logged_minutes - a.logged_minutes;

  return {
    project_id: projectId,
    filters: {
      from: filters.from ? filters.from.toISOString() : null,
      to: filters.to ? filters.to.toISOString() : null,
      employee_id: filters.employeeId ?? null,
      category: filters.category ?? null,
      sprint_id: filters.sprintId ?? null,
    },
    totals,
    by_epic: [...epics.values()].sort(order),
    by_sprint: [...sprints.values()].sort(order),
    by_person: [...people].sort((a, b) => b.logged_minutes - a.logged_minutes),
    issues: [...issues].sort((a, b) => b.logged_minutes - a.logged_minutes || a.task_code.localeCompare(b.task_code)),
    top_over_estimate: issues
      .filter((i) => i.over_by_minutes > 0)
      .sort((a, b) => b.over_by_minutes - a.over_by_minutes)
      .slice(0, 5),
  };
}
