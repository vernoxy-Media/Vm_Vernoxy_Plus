import {
  buildControlChartResult,
  buildCreatedVsResolvedResult,
  computeMedian,
  computeRollingAverages,
  resolveReportDateRange,
} from './extra-reports';

describe('extra-reports domain helpers', () => {
  it('computes median for odd and even counts', () => {
    expect(computeMedian([])).toBeNull();
    expect(computeMedian([3, 1, 2])).toBe(2);
    expect(computeMedian([1, 2, 3, 10])).toBe(2.5);
  });

  it('computes rolling averages with bounded window', () => {
    expect(computeRollingAverages([2, 4, 6, 8, 10, 12], 3)).toEqual([2, 3, 4, 6, 8, 10]);
  });

  it('builds control chart result with median, average, and rolling avg', () => {
    const res = buildControlChartResult(1, '2026-12-01', '2026-12-10', [
      { task_id: 1, task_code: 'PWA-1', title: 'A', completed_date: '2026-12-02', cycle_days: 2 },
      { task_id: 2, task_code: 'PWA-2', title: 'B', completed_date: '2026-12-04', cycle_days: 4 },
      { task_id: 3, task_code: 'PWA-3', title: 'C', completed_date: '2026-12-05', cycle_days: 6 },
    ]);
    expect(res.median_days).toBe(4);
    expect(res.average_days).toBe(4);
    expect(res.issues[2]?.rolling_avg_days).toBe(4);
  });

  it('builds created vs resolved cumulative series', () => {
    const res = buildCreatedVsResolvedResult(1, '2026-12-01', '2026-12-03', 'day', [
      { bucket: '2026-12-01', created: 3, resolved: 1 },
      { bucket: '2026-12-02', created: 1, resolved: 2 },
    ]);
    expect(res.total_created).toBe(4);
    expect(res.total_resolved).toBe(3);
    expect(res.points[1]).toMatchObject({ cumulative_created: 4, cumulative_resolved: 3 });
  });

  it('resolves date range and orders inverted bounds', () => {
    const r = resolveReportDateRange('2026-12-10', '2026-12-01');
    expect(r.from).toBe('2026-12-01');
    expect(r.to).toBe('2026-12-10');
  });
});
