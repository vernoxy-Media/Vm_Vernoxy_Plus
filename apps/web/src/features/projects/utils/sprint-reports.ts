import type { SprintItem } from '../types';

/** Picks the best default sprint to inspect in Reports: active -> latest completed -> first. */
export function pickDefaultReportSprint(sprints: SprintItem[]): SprintItem | null {
  if (!sprints.length) return null;
  const active = sprints.find((s) => s.status === 'active');
  if (active) return active;
  const completed = sprints.filter((s) => s.status === 'completed');
  if (completed.length) return completed[completed.length - 1] ?? null;
  return sprints[0] ?? null;
}

/** Computes clean integer/rounded Y-axis ceiling and 4–5 evenly spaced ticks for SVG charts. */
export function computeChartYScale(values: number[]): { maxY: number; ticks: number[] } {
  const finite = values.filter((v) => Number.isFinite(v) && v >= 0);
  const peak = finite.length ? Math.max(...finite) : 0;
  if (peak <= 0) {
    return { maxY: 4, ticks: [0, 1, 2, 3, 4] };
  }
  const rawStep = peak / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / magnitude;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = Math.max(1, niceNorm * magnitude);
  const maxY = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let y = 0; y <= maxY + 1e-6; y += step) {
    ticks.push(Math.round(y * 10) / 10);
  }
  return { maxY, ticks };
}

/** Formats decimal story points cleanly ("5" instead of "5.0", "2.5" stays "2.5"). */
export function formatMetricValue(value: number, metric: 'points' | 'count'): string {
  const clean = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return metric === 'points' ? `${clean} SP` : `${clean}`;
}
