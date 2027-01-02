/**
 * Project time report (Jira time tracking report + Tempo-style split): estimate vs logged per
 * issue, rolled up to epics, sprints and the project, with the Development / QA / Bug-fix split.
 * Issues are top-level tasks; a sub-task's time counts on its parent (Jira "include sub-tasks").
 */

import type { ReturnsReport } from './returns-report';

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

/** Time on one bug: fixing it, testing the fix, and how much of the fixing came after a failed QA. */
export interface TimeReportBugRow {
  bug_id: number;
  bug_code: string;
  title: string;
  status: string;
  logged_minutes: number;
  fix_minutes: number;
  rework_minutes: number;
  qa_minutes: number;
  rework_count: number;
}

/** One person's finished work on one bug. */
export interface TimeReportBugEntry {
  bug_id: number;
  bug_code: string;
  title: string;
  status: string;
  rework_count: number;
  employee_id: number;
  employee_name: string;
  kind: 'development' | 'qa';
  rework: boolean;
  seconds: number;
  started_at: Date;
}

export interface ProjectTimeReport {
  project_id: number;
  filters: { from: string | null; to: string | null; employee_id: number | null; category: TimeCategory | null; sprint_id: number | null };
  /** Time spent includes the work on bugs; `bug_work_minutes` is that part. Estimates are those of the issues. */
  totals: TimeSplit & { issues: number; over_estimate_issues: number; bug_work_minutes: number };
  by_epic: TimeReportGroupRow[];
  by_sprint: TimeReportGroupRow[];
  by_person: TimeReportPersonRow[];
  issues: TimeReportIssueRow[];
  bugs: TimeReportBugRow[];
  top_over_estimate: TimeReportIssueRow[];
  /** How often work came back, for the same dates, person and sprint (the work type filter does not apply). */
  returns?: ReturnsReport;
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

/**
 * Work on bugs, filtered like the task logs. Fixing a bug is "Bug-fix" and testing the fix is "QA". Bugs are not
 * planned into sprints, so a sprint's report leaves them out.
 */
function bugWork(filters: TimeReportFilters, entries: TimeReportBugEntry[]) {
  const bugs = new Map<number, TimeReportBugRow>();
  const people = new Map<number, { name: string; fix: number; qa: number }>();
  const split = new Map<string, { entry: TimeReportBugEntry; seconds: number }>();
  for (const e of entries) {
    if (filters.sprintId) continue;
    if (filters.from && e.started_at < filters.from) continue;
    if (filters.to && e.started_at >= filters.to) continue;
    if (filters.employeeId && e.employee_id !== filters.employeeId) continue;
    const category: TimeCategory = e.kind === 'qa' ? 'qa' : 'bug_fix';
    if (filters.category && filters.category !== category) continue;
    const key = `${e.bug_id}|${e.employee_id}|${e.kind}|${e.rework}`;
    const cell = split.get(key) ?? { entry: e, seconds: 0 };
    cell.seconds += e.seconds;
    split.set(key, cell);
  }
  // Rounded once, here, so the bugs and the people add up to the same total
  for (const { entry: e, seconds } of split.values()) {
    const minutes = Math.round(seconds / 60);
    if (!minutes) continue;
    const bug = bugs.get(e.bug_id) ?? {
      bug_id: e.bug_id, bug_code: e.bug_code, title: e.title, status: e.status,
      logged_minutes: 0, fix_minutes: 0, rework_minutes: 0, qa_minutes: 0, rework_count: e.rework_count,
    };
    const person = people.get(e.employee_id) ?? { name: e.employee_name, fix: 0, qa: 0 };
    bug.logged_minutes += minutes;
    if (e.kind === 'qa') {
      bug.qa_minutes += minutes;
      person.qa += minutes;
    } else {
      bug.fix_minutes += minutes;
      if (e.rework) bug.rework_minutes += minutes;
      person.fix += minutes;
    }
    bugs.set(e.bug_id, bug);
    people.set(e.employee_id, person);
  }
  return { bugs: [...bugs.values()], people };
}

/** Groups issue rows (already aggregated per issue in SQL) into epics and sprints. */
export function buildProjectTimeReport(
  projectId: number,
  filters: TimeReportFilters,
  issues: TimeReportIssueRow[],
  taskPeople: TimeReportPersonRow[],
  bugEntries: TimeReportBugEntry[] = [],
): ProjectTimeReport {
  const totals = { ...emptySplit(), issues: issues.length, over_estimate_issues: 0, bug_work_minutes: 0 };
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

  const work = bugWork(filters, bugEntries);
  const people = new Map(taskPeople.map((p) => [p.employee_id, { ...p }]));
  for (const [id, w] of work.people) {
    const p = people.get(id) ?? { employee_id: id, name: w.name, logged_minutes: 0, development_minutes: 0, qa_minutes: 0, bug_fix_minutes: 0 };
    p.logged_minutes += w.fix + w.qa;
    p.bug_fix_minutes += w.fix;
    p.qa_minutes += w.qa;
    people.set(id, p);
  }
  for (const b of work.bugs) {
    totals.logged_minutes += b.logged_minutes;
    totals.bug_fix_minutes += b.fix_minutes;
    totals.qa_minutes += b.qa_minutes;
    totals.bug_work_minutes += b.logged_minutes;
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
    by_person: [...people.values()].sort((a, b) => b.logged_minutes - a.logged_minutes),
    issues: [...issues].sort((a, b) => b.logged_minutes - a.logged_minutes || a.task_code.localeCompare(b.task_code)),
    bugs: work.bugs.sort((a, b) => b.logged_minutes - a.logged_minutes || a.bug_code.localeCompare(b.bug_code)),
    top_over_estimate: issues
      .filter((i) => i.over_by_minutes > 0)
      .sort((a, b) => b.over_by_minutes - a.over_by_minutes)
      .slice(0, 5),
  };
}
