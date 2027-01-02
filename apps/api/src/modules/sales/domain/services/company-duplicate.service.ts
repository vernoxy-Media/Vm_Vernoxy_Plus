import { nameKey, normalizeEmail, normalizeMobile } from './sales-normalization.service';

/**
 * Shared duplicate-detection rule used by both the Add Company form and Sales Import.
 * A branch with the same name in a different city produces a different key and is NOT
 * treated as the same company.
 */
export function companyNameCityKey(name: string | null | undefined, city: string | null | undefined): string {
  return `${nameKey(name)}|${nameKey(city)}`;
}

export function isSameNameAndCity(
  aName: string | null | undefined,
  aCity: string | null | undefined,
  bName: string | null | undefined,
  bCity: string | null | undefined,
): boolean {
  if (!nameKey(aName) || !nameKey(bName)) return false;
  return companyNameCityKey(aName, aCity) === companyNameCityKey(bName, bCity);
}

/** Words that say what kind of company it is, not which one: "M/s ABC Pvt. Ltd." and "ABC Private Limited" are the same name. */
const COMPANY_WORDS = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'co', 'company', 'corp', 'corporation', 'inc', 'and', 'the', 'ms']);

/** The same company name, apart from capitals, punctuation and words such as "Pvt. Ltd.". */
export function companyNamesLookSame(a: string | null | undefined, b: string | null | undefined): boolean {
  if (nameKey(a) === nameKey(b)) return true;
  const core = (name: string | null | undefined) =>
    (nameKey(name) ?? '').replace(/\bm\/s\b/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').split(' ').filter((w) => w && !COMPANY_WORDS.has(w)).join('');
  const key = core(a);
  return key !== '' && key === core(b);
}

export function normalizeDuplicateInputs(q: {
  name?: string | null;
  city?: string | null;
  mobile?: string | null;
  email?: string | null;
}) {
  return {
    name: q.name ? q.name.trim().replace(/\s+/g, ' ') : null,
    city: q.city ? q.city.trim().replace(/\s+/g, ' ') : null,
    mobile: normalizeMobile(q.mobile),
    email: normalizeEmail(q.email),
  };
}

/** Edit permission check for Sales companies (Admin or active Sales user). */
export function canEditSalesCompany(actor?: { is_admin?: boolean; is_sales?: boolean } | null): boolean {
  return Boolean(actor && (actor.is_admin || actor.is_sales));
}
