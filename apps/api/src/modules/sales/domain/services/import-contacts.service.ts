import { FieldError } from '../errors/sales.errors';
import { MSG } from './company-validator.service';
import { cleanText, nameKey, normalizeEmail, normalizeMobile } from './sales-normalization.service';

/** One person read from the Contact Person / Designation / Mobile / Email cells of a company row. */
export interface PairedContact {
  name: string;
  designation: string | null;
  mobile: string | null;
  email: string | null;
}

export interface ContactPairing {
  /** The first one is the main contact. */
  contacts: PairedContact[];
  /** Problems of the second and later contacts; the main one is checked with the Add Company rules. */
  errors: FieldError[];
  warnings: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NUMBERED = /^(\d{1,2})[.)]\s*(.*)$/;
/** What people type when they do not know the name. */
const NO_NAME = /^(unknown|n\/?a|not known|-+|\?+)$/i;

/** "Unknown", "Unknown 1", "Unknown 2": a stand-in for a name nobody has given yet, never a real name. */
export const isUnknownName = (name: string | null | undefined): boolean => /^unknown(\s+\d+)?$/i.test((name ?? '').trim());

/** The first "Unknown N" that is not in `taken` (keys made with nameKey); it is added to `taken`. */
export function nextUnknownName(taken: Set<string>): string {
  let n = 1;
  while (taken.has(`unknown ${n}`)) n++;
  taken.add(`unknown ${n}`);
  return `Unknown ${n}`;
}

/** `name`, or "name (2)", "name (3)" when it is taken: contact names are unique inside a company. */
export function uniqueContactName(name: string, taken: Set<string>): string {
  let out = name;
  for (let n = 2; taken.has(nameKey(out)); n++) out = `${name} (${n})`;
  taken.add(nameKey(out));
  return out;
}

/** The items when every one starts with its number ("1. Rahul", "3. Priya"), placed at that number; otherwise null. */
function byNumber(items: string[]): Array<string | null> | null {
  const out: Array<string | null> = [];
  for (const item of items) {
    const m = NUMBERED.exec(item);
    const at = m ? Number(m[1]) : 0;
    if (!m || at <= out.length) return null; // no number, or not going up
    while (out.length < at - 1) out.push(null);
    out.push(cleanText(m[2]));
  }
  return out;
}

/**
 * The values of one cell, by position. A gap between separators ("Rahul, , Priya") keeps its place as null, and so does
 * a number that is missing from a numbered list, which is how an export writes them.
 */
function readCell(value: string | undefined, separator: RegExp | null): { items: Array<string | null>; numbered: boolean } {
  const lines = (value ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { items: [], numbered: false };
  // One item on each numbered line: a comma inside it belongs to the item ("1. Shah, Rahul")
  if (lines.length > 1) {
    const items = byNumber(lines);
    if (items && !(separator && separator.source.includes('/') && items.some((i) => i && separator.test(i)))) return { items, numbered: true };
  }
  const parts = lines.flatMap((line) => {
    if (!separator) return [line];
    const list = line.split(separator).map((p) => p.trim());
    while (list.length > 0 && list[list.length - 1] === '') list.pop(); // "Rahul, Priya," has two names
    return list;
  });
  const filled = parts.filter(Boolean);
  const items = filled.length === parts.length ? byNumber(filled) : null;
  if (items) return { items, numbered: true };
  return { items: parts.map((p) => cleanText(p.replace(NUMBERED, (_all, _n, rest: string) => rest))), numbered: false };
}

/** A contact is saved only with a mobile number or an email; a name alone stays on the company row. */
export const isReachable = (c: { mobile?: string | null; email?: string | null }): boolean => Boolean(c.mobile || c.email);

export type ContactCellField = 'mobile' | 'email' | 'designation';
const CELL_SEPARATOR: Record<ContactCellField, RegExp | null> = { mobile: /[,;/|]/, email: /[,;|]/, designation: null };

/** The cell with each of its items changed (null leaves the item out); the others stay at their own place. */
export function rewriteContactCell(field: ContactCellField, cell: string, change: (item: string) => string | null): string {
  return numberedList(readCell(cell, CELL_SEPARATOR[field]).items.map((item) => (item === null ? null : change(item)))) ?? '';
}

/**
 * First name with the first number, second with the second, and so on. A number or an email without a name becomes
 * "Unknown 1", "Unknown 2"; nothing in the cells is dropped without a word. Only names, numbers and emails are
 * separated by a comma: a designation such as "Manager, Sales" is one value, several go on lines of their own.
 */
export function pairContacts(v: { contact_name?: string; designation?: string; mobile?: string; email?: string }): ContactPairing {
  const names = readCell(v.contact_name, /[,;|]/);
  const mobiles = readCell(v.mobile, CELL_SEPARATOR.mobile);
  const emails = readCell(v.email, CELL_SEPARATOR.email);
  const designations = readCell(v.designation, CELL_SEPARATOR.designation);
  const errors: FieldError[] = [];
  const warnings: string[] = [];

  const size = Math.max(names.items.length, mobiles.items.length, emails.items.length);
  const rows: Array<PairedContact & { given: string | null; reachable: boolean }> = [];
  const seenMobiles = new Set<string>();
  for (let i = 0; i < size; i++) {
    const given = names.items[i] && !NO_NAME.test(names.items[i] as string) ? (names.items[i] as string) : null;
    const mobile = normalizeMobile(mobiles.items[i]);
    const email = normalizeEmail(emails.items[i]);
    if (!given && !mobile && !email) continue;
    if (!given && !email && mobile && seenMobiles.has(mobile)) continue; // the same number typed twice
    if (mobile) seenMobiles.add(mobile);
    rows.push({ given, name: '', designation: cleanText(designations.items[i]), mobile, email, reachable: isReachable({ mobile, email }) });
  }

  const taken = new Set(rows.filter((r) => isUnknownName(r.given)).map((r) => nameKey(r.given)));
  const unknown: string[] = [];
  for (const r of rows) {
    if (r.given && isUnknownName(r.given)) r.name = r.given;
    else if (r.given) {
      r.name = uniqueContactName(r.given, taken);
      if (r.name !== r.given) warnings.push(`"${r.given}" is there more than once: the next one will be saved as "${r.name}".`);
    } else {
      r.name = nextUnknownName(taken);
      unknown.push(r.name);
    }
  }

  if (unknown.length > 0) {
    warnings.push(`${unknown.length === 1 ? 'One contact has' : `${unknown.length} contacts have`} no name and will be saved as ${unknown.join(', ')}.`);
  }
  if (rows.length > 1) {
    const alone = rows.filter((r) => !r.reachable).map((r) => r.name);
    if (alone.length > 0) warnings.push(`${alone.join(', ')} ${alone.length === 1 ? 'has' : 'have'} no mobile number or email, so ${alone.length === 1 ? 'this contact' : 'these contacts'} will not be saved.`);
    const emailCount = emails.items.filter(Boolean).length;
    if (emailCount > 0 && !emails.numbered && emails.items.length !== rows.length) {
      warnings.push(`There are ${rows.length} contacts but ${emailCount} ${emailCount === 1 ? 'email' : 'emails'}: check who each email belongs to.`);
    }
  }
  const lost = designations.items.filter((d, i) => d && i >= size);
  if (size > 0 && lost.length > 0) warnings.push(`There are more designations than contacts: ${lost.join(', ')} will not be saved.`);

  for (const r of rows.slice(1)) {
    if (r.mobile && !/^\d{10}$/.test(r.mobile)) errors.push({ field: 'Mobile', message: `${MSG.mobile} (${r.name}: ${r.mobile})` });
    if (r.email && !EMAIL_RE.test(r.email)) errors.push({ field: 'Email', message: `${MSG.email} (${r.name}: ${r.email})` });
  }
  return { contacts: rows.map(({ name, designation, mobile, email }) => ({ name, designation, mobile, email })), errors, warnings };
}

/**
 * The main address from a cell where an export listed every address of the company ("1. [Primary] Plot 5\n2. [Branch] ...").
 * The other addresses are in the Addresses sheet. Any other text comes back as it is.
 */
export function mainAddressValue(field: string, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (field === 'full_address') {
    if (!/^\d{1,2}\. \[/.test(value)) return value;
    return /^1\. \[Primary\] ([\s\S]*?)(?=\n\d{1,2}\. \[|$)/.exec(value)?.[1];
  }
  const lines = value.split(/\r?\n/).map((l) => l.trim());
  if (lines.length === 1 && !/^[2-9]\. |^\d\d\. /.test(value)) return value;
  const items = byNumber(lines);
  return items ? (items[0] ?? undefined) : value;
}

/** How an export writes one value for each contact (or address): each at its own number, so nothing moves up into a gap. */
export function numberedList(items: Array<string | null | undefined>): string | null {
  const clean = items.map((v) => cleanText(v));
  if (clean.length <= 1) return clean[0] ?? null;
  const lines = clean.flatMap((v, i) => (v ? [`${i + 1}. ${v}`] : []));
  return lines.length > 0 ? lines.join('\n') : null;
}
