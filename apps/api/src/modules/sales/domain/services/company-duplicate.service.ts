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
