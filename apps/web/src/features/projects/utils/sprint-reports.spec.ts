import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChartYScale,
  formatMetricValue,
  pickDefaultReportSprint,
} from './sprint-reports';
import type { SprintItem } from '../types';

const makeSprint = (id: number, status: 'planned' | 'active' | 'completed'): SprintItem => ({
  sprint_id: id,
  project_id: 1,
  sprint_name: `Sprint ${id}`,
  start_date: '2026-08-01',
  end_date: '2026-08-14',
  status,
  total_tasks_count: 3,
  completed_tasks_count: status === 'completed' ? 3 : 1,
  progress_percentage: status === 'completed' ? 100 : 33,
  created_at: '2026-08-01T00:00:00Z',
});

describe('sprint-reports helpers', () => {
  it('picks active sprint first, otherwise latest completed sprint, otherwise first', () => {
    assert.equal(pickDefaultReportSprint([]), null);
    assert.equal(
      pickDefaultReportSprint([makeSprint(1, 'completed'), makeSprint(2, 'active'), makeSprint(3, 'planned')])?.sprint_id,
      2,
    );
    assert.equal(
      pickDefaultReportSprint([makeSprint(1, 'completed'), makeSprint(2, 'completed'), makeSprint(3, 'planned')])?.sprint_id,
      2,
    );
    assert.equal(pickDefaultReportSprint([makeSprint(4, 'planned')])?.sprint_id, 4);
  });

  it('computes clean non-NaN Y axis ticks for empty and non-empty charts', () => {
    assert.deepEqual(computeChartYScale([0, 0]), { maxY: 4, ticks: [0, 1, 2, 3, 4] });
    const s = computeChartYScale([0, 14, 18]);
    assert.equal(s.maxY >= 18, true);
    assert.equal(s.ticks[0], 0);
    assert.equal(s.ticks[s.ticks.length - 1], s.maxY);
  });

  it('formats metric labels for points and counts without trailing .0', () => {
    assert.equal(formatMetricValue(5, 'points'), '5 SP');
    assert.equal(formatMetricValue(3.5, 'points'), '3.5 SP');
    assert.equal(formatMetricValue(4, 'count'), '4');
  });
});
