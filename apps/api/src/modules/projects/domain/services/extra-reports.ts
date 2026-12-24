export type TaskStageKey =
  | 'assigned'
  | 'in_progress'
  | 'hold'
  | 'in_qa'
  | 'requested'
  | 'completed';

export interface ExtraReportFilters {
  from?: string;
  to?: string;
  sprintId?: number;
  epicId?: number;
  cumulative?: boolean;
}

export interface CfdDayPoint {
  date: string;
  assigned: number;
  in_progress: number;
  hold: number;
  in_qa: number;
  requested: number;
  completed: number;
  total: number;
}

export interface CfdReportResult {
  project_id: number;
  from: string;
  to: string;
  days: CfdDayPoint[];
}

export interface CreatedVsResolvedPoint {
  bucket: string;
  label: string;
  created: number;
  resolved: number;
  cumulative_created: number;
  cumulative_resolved: number;
}

export interface CreatedVsResolvedReportResult {
  project_id: number;
  from: string;
  to: string;
  granularity: 'day' | 'week';
  points: CreatedVsResolvedPoint[];
  total_created: number;
  total_resolved: number;
}

export interface ControlChartIssuePoint {
  task_id: number;
  task_code: string;
  title: string;
  completed_date: string;
  cycle_days: number;
  rolling_avg_days: number;
}

export interface ControlChartReportResult {
  project_id: number;
  from: string;
  to: string;
  issues: ControlChartIssuePoint[];
  median_days: number | null;
  average_days: number | null;
  rolling_window: number;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val =
    sorted.length % 2 === 0
      ? (sorted[mid - 1]! + sorted[mid]!) / 2
      : sorted[mid]!;
  return Math.round(val * 100) / 100;
}

export function computeRollingAverages(values: number[], windowSize = 5): number[] {
  const w = Math.max(1, windowSize);
  return values.map((_, idx) => {
    const start = Math.max(0, idx - w + 1);
    const slice = values.slice(start, idx + 1);
    const avg = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    return Math.round(avg * 100) / 100;
  });
}

export function buildControlChartResult(
  projectId: number,
  from: string,
  to: string,
  rows: Array<{
    task_id: number;
    task_code: string;
    title: string;
    completed_date: string;
    cycle_days: number;
  }>,
  rollingWindow = 5,
): ControlChartReportResult {
  const cycles = rows.map((r) => Math.max(0, Number(r.cycle_days)));
  const rolling = computeRollingAverages(cycles, rollingWindow);
  const median_days = computeMedian(cycles);
  const average_days =
    cycles.length > 0
      ? Math.round((cycles.reduce((a, b) => a + b, 0) / cycles.length) * 100) / 100
      : null;

  return {
    project_id: projectId,
    from,
    to,
    issues: rows.map((r, i) => ({
      task_id: r.task_id,
      task_code: r.task_code,
      title: r.title,
      completed_date: r.completed_date,
      cycle_days: Math.round(Math.max(0, Number(r.cycle_days)) * 100) / 100,
      rolling_avg_days: rolling[i] ?? 0,
    })),
    median_days,
    average_days,
    rolling_window: rollingWindow,
  };
}

export function buildCreatedVsResolvedResult(
  projectId: number,
  from: string,
  to: string,
  granularity: 'day' | 'week',
  rows: Array<{ bucket: string; created: number; resolved: number }>,
): CreatedVsResolvedReportResult {
  let cumC = 0;
  let cumR = 0;
  const points: CreatedVsResolvedPoint[] = rows.map((r) => {
    const created = Number(r.created) || 0;
    const resolved = Number(r.resolved) || 0;
    cumC += created;
    cumR += resolved;
    return {
      bucket: r.bucket,
      label: r.bucket,
      created,
      resolved,
      cumulative_created: cumC,
      cumulative_resolved: cumR,
    };
  });

  return {
    project_id: projectId,
    from,
    to,
    granularity,
    points,
    total_created: cumC,
    total_resolved: cumR,
  };
}

export function resolveReportDateRange(from?: string, to?: string): { from: string; to: string; days: number } {
  const istNow = new Date(Date.now() + 330 * 60_000);
  const defaultTo = istNow.toISOString().slice(0, 10);
  const defaultFromDate = new Date(istNow.getTime() - 29 * 86_400_000);
  const defaultFrom = defaultFromDate.toISOString().slice(0, 10);

  const safeFrom = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : defaultFrom;
  const safeTo = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : defaultTo;
  const startMs = Date.parse(`${safeFrom}T00:00:00Z`);
  const endMs = Date.parse(`${safeTo}T00:00:00Z`);
  const diffDays = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
    ? Math.floor((endMs - startMs) / 86_400_000) + 1
    : 30;
  return {
    from: safeFrom <= safeTo ? safeFrom : safeTo,
    to: safeFrom <= safeTo ? safeTo : safeFrom,
    days: Math.max(1, diffDays),
  };
}
