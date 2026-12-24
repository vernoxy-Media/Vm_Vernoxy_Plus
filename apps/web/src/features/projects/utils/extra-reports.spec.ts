import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeCfdStackedSeries, formatShortDay, type CfdDayPoint } from './extra-reports';

describe('extra-reports web helpers', () => {
  it('stacks 6 CFD bands monotonically from bottom (Done) to top (To Do)', () => {
    const days: CfdDayPoint[] = [
      { date: '2026-12-01', assigned: 3, in_progress: 2, hold: 1, in_qa: 1, requested: 0, completed: 1, total: 8 },
      { date: '2026-12-02', assigned: 2, in_progress: 2, hold: 0, in_qa: 1, requested: 1, completed: 2, total: 8 },
    ];
    const series = computeCfdStackedSeries(days);
    assert.equal(series.length, 6);
    assert.deepEqual(series[0]?.lower, [0, 0]);
    assert.deepEqual(series[0]?.upper, [1, 2]);
    const topBand = series[series.length - 1]!;
    assert.deepEqual(topBand.upper, [8, 8]);
  });

  it('formats short day labels consistently', () => {
    assert.equal(formatShortDay('2026-12-24'), '24 Dec');
  });
});
