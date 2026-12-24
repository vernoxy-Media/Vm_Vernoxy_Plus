import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyDrag, dayToIso, dependencyPairs, pxToDays } from './timeline';

describe('timeline drag', () => {
  const bar = { start: 100, end: 104 };

  it('moves a bar and keeps its length', () => {
    assert.deepEqual(applyDrag(bar, 'move', 3), { start: 103, end: 107 });
    assert.deepEqual(applyDrag(bar, 'move', -2), { start: 98, end: 102 });
  });

  it('pulls an edge but never past the other one', () => {
    assert.deepEqual(applyDrag(bar, 'end', 2), { start: 100, end: 106 });
    assert.deepEqual(applyDrag(bar, 'end', -10), { start: 100, end: 100 });
    assert.deepEqual(applyDrag(bar, 'start', -1), { start: 99, end: 104 });
    assert.deepEqual(applyDrag(bar, 'start', 9), { start: 104, end: 104 });
  });

  it('snaps pixels to whole days and formats dates', () => {
    assert.equal(pxToDays(41, 28), 1);
    assert.equal(pxToDays(-13, 28), 0);
    assert.equal(pxToDays(30, 12), 3);
    assert.equal(dayToIso(Date.UTC(2027, 1, 1) / 86_400_000), '2027-02-01');
  });
});

describe('timeline dependencies', () => {
  it('draws an arrow from each blocker that is on the timeline', () => {
    const pairs = dependencyPairs([
      { task_id: 1, task_code: 'PWA-1' },
      { task_id: 2, task_code: 'PWA-2', blocked_by_codes: ['PWA-1', 'OTHER-9'] },
      { task_id: 3, task_code: 'PWA-3', blocked_by_codes: ['PWA-3'] },
    ]);
    assert.deepEqual(pairs, [{ from: 1, to: 2 }]);
  });
});
