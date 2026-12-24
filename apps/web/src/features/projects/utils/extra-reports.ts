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

export const CFD_BANDS: Array<{
  key: keyof Pick<CfdDayPoint, 'completed' | 'requested' | 'in_qa' | 'hold' | 'in_progress' | 'assigned'>;
  label: string;
  color: string;
}> = [
  { key: 'completed', label: 'Done', color: '#36B37E' },
  { key: 'requested', label: 'In Review', color: '#6554C0' },
  { key: 'in_qa', label: 'In QA', color: '#FF991F' },
  { key: 'hold', label: 'On Hold', color: '#FFC400' },
  { key: 'in_progress', label: 'In Progress', color: '#0052CC' },
  { key: 'assigned', label: 'To Do', color: '#97A0AF' },
];

export interface StackedBandSeries {
  key: string;
  label: string;
  color: string;
  upper: number[];
  lower: number[];
}

export function computeCfdStackedSeries(days: CfdDayPoint[]): StackedBandSeries[] {
  const running = days.map(() => 0);
  return CFD_BANDS.map((band) => {
    const lower = [...running];
    const upper = days.map((d, idx) => {
      const next = running[idx]! + (d[band.key] || 0);
      running[idx] = next;
      return next;
    });
    return {
      key: band.key,
      label: band.label,
      color: band.color,
      lower,
      upper,
    };
  });
}

export function defaultReportRangeIst(daysBack = 30): { from: string; to: string } {
  const istNow = new Date(Date.now() + 330 * 60_000);
  const to = istNow.toISOString().slice(0, 10);
  const from = new Date(istNow.getTime() - (daysBack - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

export function formatShortDay(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
