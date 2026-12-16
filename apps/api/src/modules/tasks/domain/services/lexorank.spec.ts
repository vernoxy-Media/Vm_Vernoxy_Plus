import { generateBalancedRanks, rankBetween } from './lexorank';

describe('lexorank', () => {
  it('generates strictly ascending balanced ranks', () => {
    const ranks = generateBalancedRanks(25);
    expect(ranks).toHaveLength(25);
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i - 1] < ranks[i]).toBe(true);
    }
  });

  it('computes initial, top, bottom, and tight-midpoint ranks monotonically', () => {
    const first = rankBetween(null, null);
    expect(first.needsRebalance).toBe(false);

    const second = rankBetween(first.rank, null);
    expect(second.rank > first.rank).toBe(true);

    const beforeFirst = rankBetween(null, first.rank);
    expect(beforeFirst.rank < first.rank).toBe(true);

    // Tight midpoint stress test (consecutive insertions into exact front slot eventually trigger rebalance)
    let lo = first.rank;
    let hi = second.rank;
    let rebalancedAny = false;
    for (let i = 0; i < 300; i++) {
      const mid = rankBetween(lo, hi);
      expect(mid.rank > lo).toBe(true);
      expect(mid.rank < hi).toBe(true);
      if (mid.needsRebalance) {
        rebalancedAny = true;
        break;
      }
      hi = mid.rank;
    }
    expect(rebalancedAny).toBe(true);
  });

  it('flags rebalance when prev >= next (corrupted/stale neighbours)', () => {
    const res = rankBetween('000f00', '000a00');
    expect(res.needsRebalance).toBe(true);
  });
});
