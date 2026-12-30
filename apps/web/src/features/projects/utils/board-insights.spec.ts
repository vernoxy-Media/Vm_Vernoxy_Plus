import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { boardInsights } from './board-insights';

const asha = { emp_id: 1, name: 'Asha' };
const ravi = { emp_id: 2, name: 'Ravi' };
const now = new Date(2026, 11, 30, 9, 0);

describe('boardInsights', () => {
  it('handles an empty board', () => {
    const d = boardInsights([], now);
    assert.equal(d.total, 0);
    assert.equal(d.donePct, 0);
    assert.deepEqual(d.workload, []);
  });

  it('counts open work per person, the busiest first, and leaves done work out', () => {
    const d = boardInsights(
      [
        { stage: 'assigned', assignees: [ravi], due_date: '2026-12-29' },
        { stage: 'in_progress', assignees: [ravi, asha], due_date: '2026-12-30' },
        { stage: 'completed', assignees: [asha], due_date: '2026-12-01', is_blocked: true },
        { stage: 'assigned', assignees: [], is_blocked: true },
      ] as never,
      now,
    );
    assert.deepEqual(d.workload.map((w) => [w.name, w.open]), [['Ravi', 2], ['Asha', 1]]);
    assert.equal(d.donePct, 25);
    assert.equal(d.overdue, 1); // due today is not overdue
    assert.equal(d.blocked, 1);
    assert.equal(d.unassigned, 1);
  });
});
