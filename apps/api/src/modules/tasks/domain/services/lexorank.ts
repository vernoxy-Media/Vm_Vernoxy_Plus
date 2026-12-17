const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = ALPHABET.length; // 36
const FIXED_WIDTH = 6;
const MAX_FIXED = BASE ** FIXED_WIDTH - 1; // 36^6 - 1
const STEP = 10000;
const MAX_RANK_LENGTH = 48;

function charToIdx(ch: string | undefined): number {
  if (!ch) return 0;
  const idx = ALPHABET.indexOf(ch);
  return idx >= 0 ? idx : 0;
}

function encodeFixed(num: number): string {
  const clamped = Math.max(1, Math.min(MAX_FIXED, Math.floor(num)));
  // Keep last digit non-'0' so any generated key preserves LexoRank infinite-density invariant.
  const safe = clamped % BASE === 0 ? Math.min(MAX_FIXED, clamped + 1) : clamped;
  return safe.toString(BASE).padStart(FIXED_WIDTH, '0');
}

function decodeFixedPrefix(rank: string): number | null {
  if (rank.length !== FIXED_WIDTH) return null;
  let val = 0;
  for (let i = 0; i < FIXED_WIDTH; i++) {
    const idx = ALPHABET.indexOf(rank[i]);
    if (idx < 0) return null;
    val = val * BASE + idx;
  }
  return val;
}

/** Generate N evenly spaced LexoRank strings preserving strict ASCII sort order. */
export function generateBalancedRanks(count: number): string[] {
  if (count <= 0) return [];
  const step = Math.max(2, Math.min(STEP, Math.floor(MAX_FIXED / (count + 2))));
  const ranks: string[] = [];
  let prev = '';
  for (let i = 1; i <= count; i++) {
    let val = i * step;
    if (val % BASE === 0) val += 1;
    let key = val.toString(BASE).padStart(FIXED_WIDTH, '0');
    if (prev && key <= prev) {
      // Fallback for extreme list sizes > ~2B (theoretical): append midpoint
      key = rankBetween(prev, null).rank;
    }
    ranks.push(key);
    prev = key;
  }
  return ranks;
}

/**
 * Computes a LexoRank string strictly between `prev` and `next` in ASCII order.
 * - Both null/undefined: first slot rank.
 * - `prev` null, `next` set: strictly before `next` (move to top).
 * - `prev` set, `next` null: strictly after `prev` (append to bottom / new issues).
 */
export function rankBetween(
  prev?: string | null,
  next?: string | null,
): { rank: string; needsRebalance: boolean } {
  const a = prev?.trim() || null;
  const b = next?.trim() || null;

  if (!a && !b) {
    return { rank: encodeFixed(STEP), needsRebalance: false };
  }

  if (!a && b) {
    const bVal = decodeFixedPrefix(b);
    if (bVal !== null && bVal > 2) {
      const half = Math.max(1, Math.floor(bVal / 2));
      const candidate = encodeFixed(half);
      if (candidate < b) {
        return { rank: candidate, needsRebalance: false };
      }
    }
    return midString('0', b);
  }

  if (a && !b) {
    const aVal = decodeFixedPrefix(a);
    if (aVal !== null && aVal + STEP < MAX_FIXED) {
      const candidate = encodeFixed(aVal + STEP);
      if (candidate > a) {
        return { rank: candidate, needsRebalance: false };
      }
    }
    return midString(a, 'zzzzzz');
  }

  // Both present
  if (a! >= b!) {
    return { rank: `${a!}i`, needsRebalance: true };
  }
  return midString(a!, b!);
}

function midString(a: string, b: string): { rank: string; needsRebalance: boolean } {
  let result = '';
  let i = 0;

  while (true) {
    const ca = i < a.length ? charToIdx(a[i]) : 0;
    const cb = i < b.length ? charToIdx(b[i]) : BASE;

    if (ca === cb) {
      result += ALPHABET[ca];
      i++;
      if (result.length >= MAX_RANK_LENGTH) {
        return { rank: `${result}i`, needsRebalance: true };
      }
      continue;
    }

    if (cb - ca > 1) {
      const mid = Math.floor((ca + cb) / 2);
      const candidate = result + ALPHABET[mid];
      // `mid` >= ca + 1 >= 1 when ca >= 0, so ALPHABET[mid] is never '0'.
      if (candidate > a && candidate < b) {
        return {
          rank: candidate,
          needsRebalance: candidate.length > MAX_RANK_LENGTH,
        };
      }
    }

    // ca + 1 === cb: copy `ca` and extend using `a` against upper bound BASE (since prefix < b)
    result += ALPHABET[ca];
    i++;
    while (result.length < MAX_RANK_LENGTH + 4) {
      const pa = i < a.length ? charToIdx(a[i]) : 0;
      if (pa < BASE - 1) {
        const tailMid = Math.max(1, Math.floor((pa + BASE) / 2));
        const candidate = result + ALPHABET[tailMid];
        if (candidate > a && candidate < b) {
          return {
            rank: candidate,
            needsRebalance: candidate.length > MAX_RANK_LENGTH,
          };
        }
      }
      result += ALPHABET[Math.min(pa, BASE - 1)];
      i++;
    }

    return { rank: result, needsRebalance: true };
  }
}
