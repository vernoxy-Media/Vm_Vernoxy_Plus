/**
 * Jira project keys: 2-10 capital letters or digits, starting with a letter (PWA, MOBILE2).
 * Issues of the project are keyed PWA-1, PWA-2, ... Same rules as the API (projects/domain/services/project-key.ts).
 */
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;
const RESERVED_KEYS = new Set(['TSK', 'BUG']);

/** What the Key box keeps while typing: capitals and digits only, at most 10. */
export const cleanProjectKeyInput = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);

export function projectKeyError(key: string): string | null {
  if (!key) return 'Project key is required.';
  if (!PROJECT_KEY_RE.test(key)) return 'Use 2 to 10 capital letters or digits, starting with a letter.';
  if (RESERVED_KEYS.has(key)) return `${key} is reserved. Choose another key.`;
  return null;
}

/** Initials of up to 4 words ("Pulse Web App" -> PWA), or the first 3 letters of one word ("Mobile" -> MOB). */
export function suggestProjectKey(name: string): string {
  if (!name.trim()) return '';
  const words = name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').split(' ').filter(Boolean);
  let base = words.length >= 2 ? words.slice(0, 4).map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  base = base.replace(/^[0-9]+/, '');
  if (base.length < 2) base = name.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 3);
  if (base.length < 2 || RESERVED_KEYS.has(base)) base = 'PRJ';
  return base;
}
