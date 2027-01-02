import { FieldError } from '../errors/sales.errors';
import { WEBSITE_QUALITIES } from '../entities/sales-company';
import { IMPORT_FIELDS } from '../entities/import-fields';
import { ColumnMapping } from './import-mapping.service';
import { ContactCellField, rewriteContactCell } from './import-contacts.service';
import { splitList } from './import-row.service';
import { normalizeEmail, normalizeMobile } from './sales-normalization.service';

/**
 * not_in_list: the value is not one of the values of the app. shared: another company of the file has the same mobile or
 * email. missing: a required value is not there. invalid: the value is written wrongly. other: anything else.
 */
export type ErrorGroupKind = 'not_in_list' | 'shared' | 'missing' | 'invalid' | 'other';
/** replace: put a value of the list in its place. clear: leave the value out. separate: they are different companies. */
export type ErrorFixAction = 'replace' | 'clear' | 'separate';

export interface ErrorGroup {
  id: string;
  /** The column name the user knows. */
  field: string;
  kind: ErrorGroupKind;
  title: string;
  /** What the user can do about it, in one or two short sentences. */
  help: string;
  rows: Array<{ row: number; company: string | null; value: string | null; problem: string }>;
  /** not_in_list only: each wrong value and how many rows have it, the most common first. */
  values: Array<{ value: string; rows: number }>;
  allowed_values: string[];
  actions: ErrorFixAction[];
  clear_label: string | null;
}

/** One press of a fix button: it changes every row of the group, or every row with the value `from`. */
export interface ErrorFix {
  group: string;
  action: ErrorFixAction;
  from?: string;
  to?: string;
}

export interface ErrorRowInput {
  row_number: number;
  company_name: string;
  errors: FieldError[];
  cells?: Record<string, string>;
}

const KEY_OF = new Map(IMPORT_FIELDS.map((f) => [f.header, f.key]));
const HEADER_OF = new Map(IMPORT_FIELDS.map((f) => [f.key, f.header]));
const MAX_VALUE = 120;

const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();
const same = (a: string, b: string): boolean => collapse(a).toLowerCase() === collapse(b).toLowerCase();

/** The field whose cell is changed by a fix: a contact without a name is there only because of its designation. */
function editedField(error: FieldError): string | null {
  if (error.field === 'Contact Person') return 'designation';
  if (error.field === 'GIDC Name' || error.field === 'GIDC Area/Phase') return error.code === 'NOT_IN_LIST' ? (KEY_OF.get(error.field) as string) : 'is_gidc';
  const key = KEY_OF.get(error.field);
  return key && key !== 'name' ? key : null;
}

const columnOf = (mapping: ColumnMapping, field: string): string | undefined => Object.keys(mapping).find((c) => mapping[c] === field);

/** The cell without the value that is wrong (or with `to` in its place); null when that value is not in the cell. */
function fixedCell(field: string, error: FieldError, cell: string, to: string | null): string | null {
  const matches = (item: string): boolean => {
    if (error.value !== undefined && error.code === 'NOT_IN_LIST') return same(item, error.value);
    if (field === 'mobile') return error.value !== undefined ? normalizeMobile(item) === error.value : !/^\d{10}$/.test(normalizeMobile(item) ?? '');
    if (field === 'email') return error.value !== undefined ? normalizeEmail(item) === error.value : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(item) ?? '');
    return true;
  };
  let found = false;
  const isWrong = (item: string): boolean => {
    const wrong = matches(item);
    found ||= wrong;
    return wrong;
  };
  if (cell.trim() === '') return null;
  let next: string;
  if (field === 'mobile' || field === 'email' || field === 'designation') {
    // Several contacts can share the cell: only the wrong item goes, and the others keep their place
    next = field === 'designation' && isWrong(cell) ? (to ?? '') : rewriteContactCell(field as ContactCellField, cell, (item) => (isWrong(item) ? to : item));
  } else if (field === 'service_fit') {
    next = splitList(collapse(cell)).map((x) => (isWrong(x) ? to : x)).filter(Boolean).join(', ');
  } else {
    next = isWrong(cell) ? (to ?? '') : cell;
  }
  return found && next !== cell.trim() ? next : null;
}

function kindOf(e: FieldError): ErrorGroupKind {
  if (e.code === 'NOT_IN_LIST' || (e.field === 'Website Quality' && e.message.startsWith('Choose one of'))) return 'not_in_list';
  if (e.code === 'SHARED_IN_FILE') return 'shared';
  if (!KEY_OF.has(e.field)) return 'other';
  return e.message === 'Please fill this field.' ? 'missing' : 'invalid';
}

/** "Contacts row 5: Mobile" -> "Contacts sheet: Mobile", so the same problem of many rows is one group. */
const fieldLabel = (field: string): string => field.replace(/^(.+?) row \d+: /, '$1 sheet: ');
/** The message without the parts that differ from row to row. */
const plainMessage = (m: string): string => m.replace(/\s*\([^)]*\)\s*$/, '').replace(/"[^"]*"/g, '""').replace(/\brow \d+/g, 'row');

const INVALID_TITLE: Record<string, string> = {
  mobile: 'Mobile number is not 10 digits',
  email: 'Email address is not valid',
  pin: 'PIN code is not 6 digits',
  year_established: 'Year Established is not a valid year',
  is_gidc: 'Is GIDC must be Yes or No',
};
const LINKS = new Set(['website', 'google_maps_url', 'linkedin_url', 'instagram_url', 'facebook_url', 'youtube_url', 'google_business_profile_url']);

function describe(field: string, kind: ErrorGroupKind, canFix: boolean): { title: string; help: string } {
  const key = KEY_OF.get(field) ?? '';
  const inFile = 'Correct it in your file and upload the file again.';
  switch (kind) {
    case 'not_in_list':
      if (key === 'lead_by') return { title: 'Lead By is not an active Sales user', help: canFix ? 'Choose the right person, or leave it empty. Without Lead By, the company is imported but no lead is created.' : inFile };
      return { title: `${field} is not in the list`, help: canFix ? `Choose the right value for each one, or leave ${field} empty.` : inFile };
    case 'shared':
      return {
        title: `Same ${key === 'email' ? 'email' : 'mobile number'} in two different companies`,
        help: canFix ? 'If they are different companies, import them separately. Or leave this value empty.' : inFile,
      };
    case 'missing':
      if (key === 'name') return { title: 'Company Name is missing', help: 'Add the company name in your file and upload the file again.' };
      if (key === 'contact_name') return { title: 'Designation is there, but Contact Person is missing', help: canFix ? 'Leave Designation empty to import these companies, or add the names in your file.' : inFile };
      if (key === 'gidc_name' || key === 'gidc_area_phase') return { title: `${field} is missing`, help: canFix ? 'Is GIDC is Yes, so this value is needed. Import them as not GIDC, or add the value in your file.' : inFile };
      return { title: `${field} is missing`, help: inFile };
    case 'invalid': {
      const title = INVALID_TITLE[key] ?? (LINKS.has(key) ? `${field} link is not valid` : `${field} is not a valid number`);
      if (!canFix) return { title, help: inFile };
      return { title, help: key === 'mobile' ? 'Leave it empty to import the company without this number, or correct it in your file.' : `Leave ${field} empty to import the company without it, or correct it in your file.` };
    }
    default:
      return { title: fieldLabel(field), help: inFile };
  }
}

const groupId = (e: FieldError, kind: ErrorGroupKind, canFix: boolean): string =>
  [fieldLabel(e.field), kind, kind === 'other' ? plainMessage(e.message) : '', canFix ? 'fix' : 'file'].join('|');

/** What a fix would do to this row for this error, or null when the wrong value is not in the Companies row itself. */
function canClear(row: ErrorRowInput, error: FieldError, mapping: ColumnMapping): boolean {
  const field = editedField(error);
  const column = field ? columnOf(mapping, field) : undefined;
  return !!field && !!column && fixedCell(field, error, row.cells?.[column] ?? '', null) !== null;
}

/** Puts the same problem of many rows together, the most common first, with what can be done about it. */
export function groupRowErrors(rows: ErrorRowInput[], mapping: ColumnMapping, allowed: Record<string, string[]>): ErrorGroup[] {
  const groups = new Map<string, ErrorGroup>();
  for (const row of rows) {
    for (const e of row.errors) {
      const kind = kindOf(e);
      const canFix = canClear(row, e, mapping);
      const id = groupId(e, kind, canFix);
      let g = groups.get(id);
      if (!g) {
        const actions: ErrorFixAction[] = [];
        const list = e.field === 'Website Quality' ? [...WEBSITE_QUALITIES] : (allowed[e.field] ?? []);
        if (kind === 'shared') actions.push('separate');
        if (canFix && kind === 'not_in_list' && list.length > 0) actions.push('replace');
        if (canFix) actions.push('clear');
        const edited = editedField(e);
        g = {
          id, field: fieldLabel(e.field), kind, ...describe(e.field, kind, canFix || kind === 'shared'), rows: [], values: [],
          allowed_values: actions.includes('replace') ? list : [],
          actions,
          clear_label: !canFix ? null : edited === 'is_gidc' && e.field !== 'Is GIDC' ? 'Import as not GIDC' : `Leave ${HEADER_OF.get(edited as string)} empty`,
        };
        if (kind === 'other') g.help = `${plainMessage(e.message).replace(/ ?""/g, '')} ${g.help}`;
        groups.set(id, g);
      }
      const column = columnOf(mapping, KEY_OF.get(e.field) ?? '');
      const value = e.value ?? (column ? row.cells?.[column] : undefined) ?? null;
      const shown = value === null || value.trim() === '' ? null : collapse(value).slice(0, MAX_VALUE);
      if (!g.rows.some((r) => r.row === row.row_number && r.value === shown)) g.rows.push({ row: row.row_number, company: row.company_name || null, value: shown, problem: e.message });
    }
  }
  const out = [...groups.values()];
  for (const g of out) {
    if (g.kind !== 'not_in_list') continue;
    const count = new Map<string, { value: string; rows: number }>();
    for (const r of g.rows) {
      const key = (r.value ?? '').toLowerCase();
      const seen = count.get(key);
      if (seen) seen.rows++;
      else count.set(key, { value: r.value ?? '', rows: 1 });
    }
    g.values = [...count.values()].sort((a, b) => b.rows - a.rows || a.value.localeCompare(b.value));
  }
  return out.sort((a, b) => b.rows.length - a.rows.length || a.title.localeCompare(b.title));
}

/**
 * The corrected cells after the fixes (row number -> column -> value) and the rows that are companies of their own.
 * Only the rows that have the error of the group are changed. `unknown` lists fixes that do not fit any group.
 */
export function applyErrorFixes(
  rows: ErrorRowInput[],
  mapping: ColumnMapping,
  allowed: Record<string, string[]>,
  fixes: ErrorFix[],
): { overrides: Record<string, Record<string, string>>; separate_rows: number[]; unknown: ErrorFix[] } {
  const groups = new Map(groupRowErrors(rows, mapping, allowed).map((g) => [g.id, g]));
  const overrides: Record<string, Record<string, string>> = {};
  const separate = new Set<number>();
  const unknown: ErrorFix[] = [];
  for (const fix of fixes) {
    const g = groups.get(fix.group);
    const to = fix.action === 'replace' ? g?.allowed_values.find((v) => same(v, fix.to ?? '')) : undefined;
    if (!g || !g.actions.includes(fix.action) || (fix.action === 'replace' && !to)) {
      unknown.push(fix);
      continue;
    }
    for (const row of rows) {
      for (const e of row.errors) {
        const kind = kindOf(e);
        if (kind !== g.kind || groupId(e, kind, canClear(row, e, mapping)) !== g.id) continue;
        if (fix.action === 'separate') {
          separate.add(row.row_number);
          continue;
        }
        const field = editedField(e) as string;
        const column = columnOf(mapping, field) as string;
        const cell = overrides[row.row_number]?.[column] ?? row.cells?.[column] ?? '';
        if (fix.from !== undefined && !same((e.value ?? cell).slice(0, MAX_VALUE), fix.from)) continue;
        const next = fixedCell(field, e, cell, to ?? null);
        if (next !== null) overrides[row.row_number] = { ...overrides[row.row_number], [column]: next };
      }
    }
  }
  return { overrides, separate_rows: [...separate], unknown };
}
