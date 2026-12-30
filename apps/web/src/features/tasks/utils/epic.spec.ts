import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EPIC_COLORS,
  EPIC_STATUS_META,
  computeEpicProgressPct,
  epicBadgeColors,
  filterTasksByEpicId,
  readableOn,
} from './epic';

describe('epic utility', () => {
  it('computes safe epic progress percentage', () => {
    assert.equal(computeEpicProgressPct(0, 0), 0);
    assert.equal(computeEpicProgressPct(2, 5), 40);
    assert.equal(computeEpicProgressPct(5, 5), 100);
    assert.equal(computeEpicProgressPct(7, 5), 100);
  });

  it('filters tasks by all, none, or a numeric epic id', () => {
    const items = [
      { task_id: 1, epic_id: 10 },
      { task_id: 2, epic_id: 20 },
      { task_id: 3, epic_id: null },
    ];
    assert.equal(filterTasksByEpicId(items, 'all').length, 3);
    assert.deepEqual(
      filterTasksByEpicId(items, 'none').map((i) => i.task_id),
      [3],
    );
    assert.deepEqual(
      filterTasksByEpicId(items, '10').map((i) => i.task_id),
      [1],
    );
  });

  it('derives epic badge styles and exposes status metadata', () => {
    assert.ok(EPIC_COLORS.includes('#6554C0'));
    assert.equal(EPIC_STATUS_META.done.label, 'Done');
    assert.deepEqual(epicBadgeColors('#0052CC'), {
      bg: '#0052CC1A',
      border: '#0052CC4D',
      dot: '#0052CC',
    });
    assert.equal(epicBadgeColors(null).dot, '#6554C0');
  });

  it('writes on a filled epic label in a colour that can be read', () => {
    assert.equal(readableOn('#0C66E4'), '#FFFFFF');
    assert.equal(readableOn('#1F845A'), '#FFFFFF');
    assert.equal(readableOn('#F5CD47'), '#172B4D');
    assert.equal(readableOn('#FFFFFF'), '#172B4D');
  });
});
