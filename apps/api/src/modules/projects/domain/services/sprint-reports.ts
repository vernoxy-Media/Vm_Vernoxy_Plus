export type SprintReportMetric = 'points' | 'count';

export interface ScopeEventInput {
  event_id: number;
  task_id: number;
  parent_task_id: number | null;
  event_type: 'added' | 'removed' | 'completed' | 'reopened' | 'points_changed';
  old_points: number | null;
  new_points: number | null;
  occurred_at: string;
}

export interface SprintReportTaskInput {
  task_id: number;
  task_code: string;
  title: string;
  priority: string;
  stage: string;
  story_points: number | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  assignees: Array<{
    emp_id: number;
    name: string;
    email: string;
    profile_picture?: string | null;
  }>;
  parent_task_id: number | null;
}

export interface HolidayDateInput {
  date: string; // YYYY-MM-DD
  name: string;
}

export interface SprintReportSprintInput {
  sprint_id: number;
  project_id: number;
  sprint_name: string;
  sprint_goal: string | null;
  status: 'planned' | 'active' | 'completed';
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  started_at: string | null;
  completed_at: string | null;
}

export interface SprintReportIssueItem {
  task_id: number;
  task_code: string;
  title: string;
  priority: string;
  stage: string;
  story_points: number | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  assignees: Array<{
    emp_id: number;
    name: string;
    email: string;
    profile_picture?: string | null;
  }>;
  added_after_start: boolean;
}

export interface BurndownPoint {
  date: string;
  label: string;
  is_non_working: boolean;
  non_working_reason: string | null;
  ideal_remaining: number;
  actual_remaining: number | null;
  scope_change: number;
  completed_on_day: number;
}

export interface SprintReportResult {
  sprint: SprintReportSprintInput;
  metric: SprintReportMetric;
  has_historical_events: boolean;
  reports_available_from: string | null;
  summary: {
    committed_points: number;
    completed_points: number;
    not_completed_points: number;
    removed_points: number;
    added_points: number;
    committed_count: number;
    completed_count: number;
    not_completed_count: number;
    removed_count: number;
    added_count: number;
    completion_pct: number;
  };
  burndown: BurndownPoint[];
  buckets: {
    completed: SprintReportIssueItem[];
    not_completed: SprintReportIssueItem[];
    removed: SprintReportIssueItem[];
  };
}

export interface VelocitySprintEntry {
  sprint_id: number;
  sprint_name: string;
  start_date: string;
  end_date: string;
  completed_at: string | null;
  committed_points: number;
  completed_points: number;
  committed_count: number;
  completed_count: number;
  has_historical_events: boolean;
}

export interface VelocityReportResult {
  sprints: VelocitySprintEntry[];
  average_velocity_points: number;
  has_partial_history: boolean;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function addDaysUtc(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function enumerateDaysInclusive(startStr: string, endStr: string): string[] {
  if (startStr > endStr) return [startStr];
  const out: string[] = [];
  let cur = startStr;
  let guard = 0;
  while (cur <= endStr && guard < 366) {
    out.push(cur);
    cur = addDaysUtc(cur, 1);
    guard += 1;
  }
  return out;
}

function getDayOfWeekUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun, 6=Sat
}

function nonWorkingReason(
  dateStr: string,
  holidayMap: Map<string, string>,
): string | null {
  const dow = getDayOfWeekUtc(dateStr);
  if (dow === 6) return 'Saturday';
  if (dow === 0) return 'Sunday';
  return holidayMap.get(dateStr) ?? null;
}

function formatDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

interface SimState {
  inSprint: boolean;
  completed: boolean;
  points: number;
  addedAtStart: boolean;
  everInSprint: boolean;
  addedAfterStart: boolean;
}

function applyScopeEvent(
  map: Map<number, SimState>,
  ev: ScopeEventInput,
  fallbackPoints: Map<number, number>,
  afterStart: boolean,
): { scopeDeltaPts: number; scopeDeltaCnt: number; completedPts: number; completedCnt: number } {
  const cur: SimState = map.get(ev.task_id) ?? {
    inSprint: false,
    completed: false,
    points: fallbackPoints.get(ev.task_id) ?? 0,
    addedAtStart: false,
    everInSprint: false,
    addedAfterStart: false,
  };

  let scopeDeltaPts = 0;
  let scopeDeltaCnt = 0;
  let completedPts = 0;
  let completedCnt = 0;

  if (ev.event_type === 'added') {
    const pts = ev.new_points ?? cur.points ?? 0;
    if (!cur.inSprint) {
      scopeDeltaPts += pts;
      scopeDeltaCnt += 1;
    }
    cur.inSprint = true;
    cur.points = pts;
    cur.everInSprint = true;
    if (!afterStart) {
      cur.addedAtStart = true;
    } else if (!cur.addedAtStart) {
      cur.addedAfterStart = true;
    }
  } else if (ev.event_type === 'removed') {
    const pts = ev.old_points ?? cur.points ?? 0;
    if (cur.inSprint) {
      scopeDeltaPts -= cur.completed ? 0 : pts;
      scopeDeltaCnt -= cur.completed ? 0 : 1;
    }
    cur.inSprint = false;
  } else if (ev.event_type === 'completed') {
    if (!cur.completed) {
      completedPts += cur.points;
      completedCnt += 1;
    }
    cur.completed = true;
  } else if (ev.event_type === 'reopened') {
    if (cur.completed) {
      completedPts -= cur.points;
      completedCnt -= 1;
    }
    cur.completed = false;
  } else if (ev.event_type === 'points_changed') {
    const oldP = ev.old_points ?? cur.points;
    const newP = ev.new_points ?? 0;
    if (cur.inSprint && !cur.completed) {
      scopeDeltaPts += newP - oldP;
    }
    cur.points = newP;
  }

  map.set(ev.task_id, cur);
  return { scopeDeltaPts, scopeDeltaCnt, completedPts, completedCnt };
}

function toIssueItem(task: SprintReportTaskInput, addedAfterStart: boolean): SprintReportIssueItem {
  return {
    task_id: task.task_id,
    task_code: task.task_code,
    title: task.title,
    priority: task.priority,
    stage: task.stage,
    story_points: task.story_points,
    issue_type_id: task.issue_type_id,
    issue_type_code: task.issue_type_code,
    issue_type_label: task.issue_type_label,
    epic_id: task.epic_id,
    epic_key: task.epic_key,
    epic_name: task.epic_name,
    epic_color: task.epic_color,
    assignees: task.assignees,
    added_after_start: addedAfterStart,
  };
}

export function buildSprintReport(params: {
  sprint: SprintReportSprintInput;
  metric: SprintReportMetric;
  scopeEvents: ScopeEventInput[];
  currentTasks: SprintReportTaskInput[];
  removedTasks: SprintReportTaskInput[];
  holidays: HolidayDateInput[];
  todayStr?: string;
}): SprintReportResult {
  const { sprint, metric, holidays } = params;
  const todayStr = params.todayStr ?? new Date().toISOString().slice(0, 10);

  // Filter strictly to parent tasks (`parent_task_id === null`)
  const currentParents = params.currentTasks.filter((t) => t.parent_task_id == null);
  const removedParents = params.removedTasks.filter((t) => t.parent_task_id == null);
  const events = params.scopeEvents
    .filter((e) => e.parent_task_id == null)
    .sort((a, b) => {
      if (a.occurred_at !== b.occurred_at) return a.occurred_at < b.occurred_at ? -1 : 1;
      return a.event_id - b.event_id;
    });

  const taskById = new Map<number, SprintReportTaskInput>();
  const fallbackPoints = new Map<number, number>();
  for (const t of [...removedParents, ...currentParents]) {
    taskById.set(t.task_id, t);
    fallbackPoints.set(t.task_id, t.story_points ?? 0);
  }

  const holidayMap = new Map<string, string>();
  holidays.forEach((h) => holidayMap.set(h.date.slice(0, 10), h.name));

  const hasHistorical = Boolean(sprint.started_at) && events.length > 0;
  const reportsAvailableFrom = sprint.started_at ?? sprint.completed_at ?? null;

  if (!hasHistorical) {
    // Pre-migration / unstarted sprint honesty fallback: current snapshot only
    const completed = currentParents
      .filter((t) => t.stage === 'completed')
      .map((t) => toIssueItem(t, false));
    const notCompleted = currentParents
      .filter((t) => t.stage !== 'completed')
      .map((t) => toIssueItem(t, false));
    const completedPts = round1(completed.reduce((s, t) => s + (t.story_points ?? 0), 0));
    const notCompletedPts = round1(notCompleted.reduce((s, t) => s + (t.story_points ?? 0), 0));
    const totalPts = round1(completedPts + notCompletedPts);
    const totalCnt = completed.length + notCompleted.length;

    return {
      sprint,
      metric,
      has_historical_events: false,
      reports_available_from: reportsAvailableFrom,
      summary: {
        committed_points: totalPts,
        completed_points: completedPts,
        not_completed_points: notCompletedPts,
        removed_points: 0,
        added_points: 0,
        committed_count: totalCnt,
        completed_count: completed.length,
        not_completed_count: notCompleted.length,
        removed_count: 0,
        added_count: 0,
        completion_pct:
          totalPts > 0
            ? Math.round((completedPts / totalPts) * 100)
            : totalCnt > 0
              ? Math.round((completed.length / totalCnt) * 100)
              : 0,
      },
      burndown: [],
      buckets: {
        completed,
        not_completed: notCompleted,
        removed: [],
      },
    };
  }

  const startIso = sprint.started_at!;
  const sim = new Map<number, SimState>();

  // 1. Apply initial commitment events at/before sprint start
  let idx = 0;
  while (idx < events.length && events[idx]!.occurred_at <= startIso) {
    applyScopeEvent(sim, events[idx]!, fallbackPoints, false);
    idx += 1;
  }

  // Initial baseline right at sprint start
  let committedPts = 0;
  let committedCnt = 0;
  for (const st of sim.values()) {
    if (st.inSprint && !st.completed) {
      committedPts += st.points;
      committedCnt += 1;
    }
  }
  committedPts = round1(committedPts);

  // 2. Daily Burndown series across sprint window (with working-day guideline)
  const startedDay = startIso.slice(0, 10);
  const windowStart = startedDay < sprint.start_date ? startedDay : sprint.start_date;
  const completedDay = sprint.completed_at ? sprint.completed_at.slice(0, 10) : sprint.end_date;
  const windowEnd = completedDay > sprint.end_date ? completedDay : sprint.end_date;
  const days = enumerateDaysInclusive(windowStart, windowEnd);

  const initialMetricValue = metric === 'points' ? committedPts : committedCnt;
  const workingDayCount = days.filter((d) => nonWorkingReason(d, holidayMap) === null).length;
  const stepPerWorkingDay = workingDayCount > 0 ? initialMetricValue / workingDayCount : initialMetricValue / Math.max(1, days.length);

  let remainingIdeal = initialMetricValue;
  const burndown: BurndownPoint[] = [
    {
      date: windowStart,
      label: 'Start',
      is_non_working: false,
      non_working_reason: null,
      ideal_remaining: round1(initialMetricValue),
      actual_remaining: round1(initialMetricValue),
      scope_change: 0,
      completed_on_day: 0,
    },
  ];

  // If events exist on the day(s) strictly after startIso, advance per day
  const cutoffDate = sprint.status === 'completed' ? completedDay : todayStr;
  let evCursor = idx;

  for (const day of days) {
    const nwReason = nonWorkingReason(day, holidayMap);
    const isNw = nwReason !== null;
    if (workingDayCount === 0 || !isNw) {
      remainingIdeal = Math.max(0, remainingIdeal - stepPerWorkingDay);
    }

    let dayScopeDelta = 0;
    let dayCompleted = 0;
    const dayEndIso = `${day}T23:59:59.999Z`;

    while (evCursor < events.length && events[evCursor]!.occurred_at <= dayEndIso) {
      const res = applyScopeEvent(sim, events[evCursor]!, fallbackPoints, true);
      dayScopeDelta += metric === 'points' ? res.scopeDeltaPts : res.scopeDeltaCnt;
      dayCompleted += metric === 'points' ? res.completedPts : res.completedCnt;
      evCursor += 1;
    }

    let actualRemaining: number | null = null;
    if (day <= cutoffDate) {
      let rem = 0;
      for (const st of sim.values()) {
        if (st.inSprint && !st.completed) {
          rem += metric === 'points' ? st.points : 1;
        }
      }
      actualRemaining = round1(rem);
    }

    burndown.push({
      date: day,
      label: formatDayLabel(day),
      is_non_working: isNw,
      non_working_reason: nwReason,
      ideal_remaining: round1(remainingIdeal),
      actual_remaining: actualRemaining,
      scope_change: round1(dayScopeDelta),
      completed_on_day: round1(dayCompleted),
    });
  }

  // Drain any trailing events after windowEnd into final state
  while (evCursor < events.length) {
    applyScopeEvent(sim, events[evCursor]!, fallbackPoints, true);
    evCursor += 1;
  }

  // 3. Build final Sprint Report buckets from replayed sprint membership + completion state
  const currentParentIdSet = new Set(currentParents.map((t) => t.task_id));
  const completedBucket: SprintReportIssueItem[] = [];
  const notCompletedBucket: SprintReportIssueItem[] = [];
  const removedBucket: SprintReportIssueItem[] = [];

  for (const [taskId, st] of sim.entries()) {
    const t = taskById.get(taskId);
    if (!t) continue;
    if (st.inSprint) {
      const effectiveTask: SprintReportTaskInput =
        st.points !== (t.story_points ?? 0) && sprint.status === 'completed'
          ? { ...t, story_points: st.points }
          : t;
      const isDone = st.completed || (currentParentIdSet.has(taskId) && t.stage === 'completed');
      if (isDone) {
        completedBucket.push(toIssueItem(effectiveTask, st.addedAfterStart));
      } else {
        notCompletedBucket.push(toIssueItem(effectiveTask, st.addedAfterStart));
      }
    } else if (st.everInSprint) {
      removedBucket.push(toIssueItem(t, st.addedAfterStart));
    }
  }

  // Compute added totals from events after start
  let addedPts = 0;
  let addedCnt = 0;
  for (const t of [...completedBucket, ...notCompletedBucket]) {
    if (t.added_after_start) {
      addedPts += t.story_points ?? 0;
      addedCnt += 1;
    }
  }

  const completedPts = round1(completedBucket.reduce((s, t) => s + (t.story_points ?? 0), 0));
  const notCompletedPts = round1(notCompletedBucket.reduce((s, t) => s + (t.story_points ?? 0), 0));
  const removedPts = round1(removedBucket.reduce((s, t) => s + (t.story_points ?? 0), 0));
  const totalInReportPts = round1(completedPts + notCompletedPts);
  const totalInReportCnt = completedBucket.length + notCompletedBucket.length;

  return {
    sprint,
    metric,
    has_historical_events: true,
    reports_available_from: reportsAvailableFrom,
    summary: {
      committed_points: committedPts,
      completed_points: completedPts,
      not_completed_points: notCompletedPts,
      removed_points: removedPts,
      added_points: round1(addedPts),
      committed_count: committedCnt,
      completed_count: completedBucket.length,
      not_completed_count: notCompletedBucket.length,
      removed_count: removedBucket.length,
      added_count: addedCnt,
      completion_pct:
        totalInReportPts > 0
          ? Math.round((completedPts / totalInReportPts) * 100)
          : totalInReportCnt > 0
            ? Math.round((completedBucket.length / totalInReportCnt) * 100)
            : 0,
    },
    burndown,
    buckets: {
      completed: completedBucket,
      not_completed: notCompletedBucket,
      removed: removedBucket,
    },
  };
}

export function buildVelocityReport(
  completedSprints: Array<{
    sprint: SprintReportSprintInput;
    scopeEvents: ScopeEventInput[];
    currentTasks: SprintReportTaskInput[];
    removedTasks: SprintReportTaskInput[];
  }>,
): VelocityReportResult {
  const recent = completedSprints.slice(-7);
  const entries: VelocitySprintEntry[] = recent.map((item) => {
    const report = buildSprintReport({
      sprint: item.sprint,
      metric: 'points',
      scopeEvents: item.scopeEvents,
      currentTasks: item.currentTasks,
      removedTasks: item.removedTasks,
      holidays: [],
    });
    return {
      sprint_id: item.sprint.sprint_id,
      sprint_name: item.sprint.sprint_name,
      start_date: item.sprint.start_date,
      end_date: item.sprint.end_date,
      completed_at: item.sprint.completed_at,
      committed_points: report.summary.committed_points,
      completed_points: report.summary.completed_points,
      committed_count: report.summary.committed_count,
      completed_count: report.summary.completed_count,
      has_historical_events: report.has_historical_events,
    };
  });

  const avg =
    entries.length > 0
      ? round1(entries.reduce((s, e) => s + e.completed_points, 0) / entries.length)
      : 0;

  return {
    sprints: entries,
    average_velocity_points: avg,
    has_partial_history: entries.some((e) => !e.has_historical_events),
  };
}
