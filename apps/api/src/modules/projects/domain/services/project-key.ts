/**
 * Jira project keys: 2-10 capital letters or digits, starting with a letter (PWA, MOBILE2).
 * Issues of the project are keyed PWA-1, PWA-2, ... The key is chosen when the project is created.
 */
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** TSK and BUG already prefix task and bug codes outside projects. */
const RESERVED_KEYS = new Set(['TSK', 'BUG']);

export function normalizeProjectKey(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase();
}

/** The error to show for a key the user typed, or null when it is fine. */
export function projectKeyError(key: string): string | null {
  if (!PROJECT_KEY_RE.test(key)) {
    return 'Project key must be 2 to 10 capital letters or digits and start with a letter (for example PWA).';
  }
  if (RESERVED_KEYS.has(key)) return `${key} is reserved. Choose another project key.`;
  return null;
}

/**
 * The key Jira would suggest for a name: the initials of up to 4 words ("Pulse Web App" -> PWA),
 * or the first 3 letters of a single word ("Mobile" -> MOB). Same rule as the database backfill.
 */
export function suggestProjectKey(name: string | null | undefined): string {
  const words = (name ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  let base = words.length >= 2 ? words.slice(0, 4).map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  base = base.replace(/^[0-9]+/, '');
  if (base.length < 2) {
    base = (name ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 3);
  }
  if (base.length < 2 || RESERVED_KEYS.has(base)) base = 'PRJ';
  return base;
}

/** The suggested key, or the first free numbered variant of it (PWA, PWA2, PWA3, ...). */
export function firstFreeProjectKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = base.slice(0, 10 - String(n).length) + n;
    if (!taken.has(candidate)) return candidate;
  }
}
