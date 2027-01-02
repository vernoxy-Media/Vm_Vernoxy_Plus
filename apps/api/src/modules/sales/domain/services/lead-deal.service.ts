import { FieldError } from '../errors/sales.errors';

/** What the lead is worth and when it may be won. Both are optional: early on nobody knows them. */
export interface LeadDeal {
  expected_value: number | null;
  /** YYYY-MM-DD */
  expected_close_date: string | null;
}

/** The column is decimal(14, 2). */
export const MAX_DEAL_VALUE = 999_999_999_999.99;

const isRealDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/**
 * Checks the deal fields. A field that is not sent keeps its saved value; null or '' clears it. A close date in the past
 * is refused only when it is being set: an old one that has gone by can stay while the value is corrected.
 */
export function readLeadDeal(
  input: { expected_value?: unknown; expected_close_date?: unknown },
  saved: LeadDeal,
  today: string,
): { deal: LeadDeal; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const deal: LeadDeal = { ...saved };

  const value = input.expected_value;
  if (value === null || value === '') deal.expected_value = null;
  else if (value !== undefined) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) errors.push({ field: 'expected_value', message: 'Deal value must be 0 or more.' });
    else if (n > MAX_DEAL_VALUE) errors.push({ field: 'expected_value', message: 'This deal value is too large.' });
    else deal.expected_value = Math.round(n * 100) / 100;
  }

  const date = input.expected_close_date;
  if (date === null || date === '') deal.expected_close_date = null;
  else if (date !== undefined) {
    const s = String(date);
    if (!isRealDate(s)) errors.push({ field: 'expected_close_date', message: 'Choose a valid expected close date.' });
    else if (s !== saved.expected_close_date && s < today) {
      errors.push({ field: 'expected_close_date', message: 'The expected close date must be today or later.' });
    } else deal.expected_close_date = s;
  }
  return { deal, errors };
}
