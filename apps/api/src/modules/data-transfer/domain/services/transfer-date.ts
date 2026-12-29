/**
 * Shared date parsing and formatting for all spreadsheet imports, exports, templates, and reports.
 *
 * Rules:
 * - Exported dates use DD/MM/YYYY; exported date-times use DD/MM/YYYY HH:mm in IST (Asia/Kolkata).
 * - Exported filenames use DD-MM-YYYY ("/" is not allowed in filenames).
 * - Imported numeric dates are always day-first (05/06/2026 = 5 June), while still accepting
 *   YYYY-MM-DD, DD-MM-YYYY, and named months (e.g. 20-Nov-2026) for backwards compatibility.
 * - Real Excel Date cells are stored as UTC midnight by ExcelJS and read via UTC getters so
 *   server timezones never shift the calendar day.
 */

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const pad2 = (n: number): string => String(n).padStart(2, '0');

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export interface DateParts {
  y: number;
  m: number;
  d: number;
}

function validateCalendarParts(y: number, m: number, d: number): DateParts | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

/**
 * Parses a date string from an import cell.
 * Accepted formats:
 * - DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (day-first)
 * - YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
 * - Named months: 20-Nov-2026, 20 Nov 2026, 20-November-2026 (when allowNamedMonths is true, default true)
 * Optional time suffix (e.g. "05/06/2026 14:30" or "2026-06-05T14:30:00") is stripped when allowTimeSuffix is true.
 */
export function parseImportDateParts(
  raw: string | null | undefined,
  options?: { allowNamedMonths?: boolean; allowTimeSuffix?: boolean },
): DateParts | null {
  const v = (raw ?? '').trim();
  if (!v) return null;

  const allowNamedMonths = options?.allowNamedMonths ?? true;
  const allowTimeSuffix = options?.allowTimeSuffix ?? false;
  const suffix = allowTimeSuffix ? '(?:[T\\s].*)?' : '';

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  let hit = new RegExp(`^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${suffix}$`).exec(v);
  if (hit) {
    return validateCalendarParts(Number(hit[1]), Number(hit[2]), Number(hit[3]));
  }

  // Named month: 20-Nov-2026, 20 Nov 2026, 5-Jun-2026
  if (allowNamedMonths) {
    hit = new RegExp(`^(\\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]+(\\d{4})${suffix}$`).exec(v);
    if (hit) {
      const key = hit[2].toLowerCase();
      const month = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
      if (!month) return null;
      return validateCalendarParts(Number(hit[3]), month, Number(hit[1]));
    }
  }

  // DD/MM/YYYY / DD-MM-YYYY / DD.MM.YYYY (always day-first)
  hit = new RegExp(`^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})${suffix}$`).exec(v);
  if (hit) {
    return validateCalendarParts(Number(hit[3]), Number(hit[2]), Number(hit[1]));
  }

  return null;
}

/** Parses an import date string into a UTC midnight Date, or null if invalid. */
export function parseImportDateUtc(raw: string | null | undefined): Date | null {
  const parts = parseImportDateParts(raw, { allowNamedMonths: true, allowTimeSuffix: false });
  if (!parts) return null;
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
}

/** Formats a Date as DD/MM/YYYY in IST (Asia/Kolkata). */
export function formatIstDate(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return `${pad2(ist.getUTCDate())}/${pad2(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()}`;
}

/** Formats a Date as DD/MM/YYYY HH:mm in IST (Asia/Kolkata). */
export function formatIstDateTime(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return `${pad2(ist.getUTCDate())}/${pad2(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ${pad2(ist.getUTCHours())}:${pad2(ist.getUTCMinutes())}`;
}

/** Formats a UTC calendar Date (e.g. Prisma @db.Date or ExcelJS date cell) as DD/MM/YYYY without timezone shift. */
export function formatUtcDate(d: Date): string {
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Formats a UTC time-only Date (ExcelJS serial < 1, year < 1900) as HH:mm. */
export function formatUtcTime(d: Date): string {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Formats a Date as DD-MM-YYYY in IST for safe filenames (no "/"). */
export function formatFilenameDate(d: Date = new Date()): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return `${pad2(ist.getUTCDate())}-${pad2(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()}`;
}

/** Converts a YYYY-MM-DD string to DD/MM/YYYY (or returns input if not YYYY-MM-DD). */
export function formatYmdToDDMMYYYY(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}

/** Converts a YYYY-MM-DD string to DD-MM-YYYY for filenames. */
export function formatYmdToFilenameDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ymd;
}
