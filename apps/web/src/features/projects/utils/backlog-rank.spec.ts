import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOptimisticGroupOrder,
  computeNudgeNeighbors,
  computeRankDropNeighbors,
  sortTasksByRank,
} from './backlog-rank';

describe('backlog-rank helpers', () => {
  it('computes neighbour IDs for top, middle, bottom, and cross-group drops', () => {
    const ids = [10, 20, 30];

    // Drag bottom item 30 to top (index 0) -> before 10
    assert.deepEqual(computeRankDropNeighbors(ids, 30, 0), {
      after_task_id: null,
      before_task_id: 10,
    });

    // Drag top item 10 down into slot after 20 (peer index 1 -> between 20 and 30)
    assert.deepEqual(computeRankDropNeighbors(ids, 10, 1), {
      after_task_id: 20,
      before_task_id: 30,
    });

    // Drag item 10 to bottom (index 2 in peers [20, 30]) -> after 30
    assert.deepEqual(computeRankDropNeighbors(ids, 10, 2), {
      after_task_id: 30,
      before_task_id: null,
    });

    // Cross-group drop (item 99 not in list) inserted at index 1
    assert.deepEqual(computeRankDropNeighbors(ids, 99, 1), {
      after_task_id: 10,
      before_task_id: 20,
    });
  });

  it('computes boundary-safe keyboard nudge neighbours', () => {
    const ids = [1, 2, 3];
    assert.equal(computeNudgeNeighbors(ids, 1, 'up'), null);
    assert.equal(computeNudgeNeighbors(ids, 1, 'top'), null);
    assert.equal(computeNudgeNeighbors(ids, 3, 'down'), null);
    assert.equal(computeNudgeNeighbors(ids, 3, 'bottom'), null);

    assert.deepEqual(computeNudgeNeighbors(ids, 2, 'up'), {
      after_task_id: null,
      before_task_id: 1,
    });
    assert.deepEqual(computeNudgeNeighbors(ids, 2, 'down'), {
      after_task_id: 3,
      before_task_id: null,
    });
    assert.deepEqual(computeNudgeNeighbors(ids, 3, 'top'), {
      after_task_id: null,
      before_task_id: 1,
    });
  });

  it('sorts tasks by ASCII rank asc with nulls last, then newest', () => {
    const list = [
      { task_id: 1, rank: '000f00', created_at: '2026-01-01T00:00:00Z' },
      { task_id: 2, rank: null, created_at: '2026-01-05T00:00:00Z' },
      { task_id: 3, rank: '000200', created_at: '2026-01-02T00:00:00Z' },
    ];
    assert.deepEqual(
      sortTasksByRank(list).map((t) => t.task_id),
      [3, 1, 2],
    );
  });

  it('applies optimistic group ordering cleanly without duplicates', () => {
    const list = [{ task_id: 1 }, { task_id: 2 }, { task_id: 3 }];
    assert.deepEqual(
      applyOptimisticGroupOrder(list, { task_id: 3 }, null, 1).map((t) => t.task_id),
      [3, 1, 2],
    );
    assert.deepEqual(
      applyOptimisticGroupOrder(list, { task_id: 1 }, 3, null).map((t) => t.task_id),
      [2, 3, 1],
    );
  });
});
