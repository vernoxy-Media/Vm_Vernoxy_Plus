import { AddressInput, AddressRecord, SalesAddressRepositoryPort } from '../ports/sales-address.repository.port';
import { FieldError, FieldValidationError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { isValidLink, MSG } from '../../domain/services/company-validator.service';
import { cleanText } from '../../domain/services/sales-normalization.service';

type RawAddress = {
  label?: unknown;
  full_address?: unknown;
  city?: unknown;
  state?: unknown;
  country?: unknown;
  pin?: unknown;
  google_maps_url?: unknown;
};

const LABEL_MAX = 60;

/** Undefined keeps the saved value (PATCH); anything else is cleaned. A PIN keeps digits only ("382 445" -> "382445"). */
function toInput(raw: RawAddress, base?: AddressRecord): AddressInput {
  const pick = (key: keyof AddressInput, norm: (v: unknown) => string | null = cleanText): string | null =>
    raw[key] === undefined ? (base?.[key] ?? null) : norm(raw[key]);
  const pin = (v: unknown) => {
    const t = cleanText(v);
    if (t === null) return null;
    const digits = t.replace(/[\s-]/g, '');
    return digits === '' ? null : digits;
  };
  return {
    label: pick('label') ?? '',
    full_address: pick('full_address'),
    city: pick('city'),
    state: pick('state'),
    country: pick('country'),
    pin: pick('pin', pin),
    google_maps_url: pick('google_maps_url'),
  };
}

export function validateAddress(a: AddressInput): FieldError[] {
  const errors: FieldError[] = [];
  const add = (field: string, message: string) => errors.push({ field, message });
  if (!a.label) add('label', 'Please choose what this address is (e.g. Branch Office).');
  else if (a.label.length > LABEL_MAX) add('label', `Keep the address type under ${LABEL_MAX} characters.`);
  if (!a.full_address && !a.city) add('full_address', 'Enter the street address or at least the city.');
  const isIndia = !a.country || a.country.toLowerCase() === 'india';
  if (a.pin !== null && isIndia && !/^\d{6}$/.test(a.pin)) add('pin', MSG.pin);
  if (!isValidLink(a.google_maps_url)) add('google_maps_url', MSG.link);
  return errors;
}

/** Other addresses of a company: branches, plants, warehouses... Open to every Sales user and the Admin. */
export class AddressUseCases {
  constructor(private readonly repo: SalesAddressRepositoryPort) {}

  async list(companyId: number): Promise<AddressRecord[]> {
    await this.mustHaveCompany(companyId);
    return this.repo.list(companyId);
  }

  async add(companyId: number, raw: RawAddress, actorEmpId: number): Promise<AddressRecord> {
    await this.mustHaveCompany(companyId);
    const input = toInput(raw);
    const errors = validateAddress(input);
    if (errors.length > 0) throw new FieldValidationError(errors);
    return this.repo.add(companyId, input, actorEmpId);
  }

  async update(addressId: number, raw: RawAddress, actorEmpId: number): Promise<AddressRecord> {
    const current = await this.mustGet(addressId);
    const input = toInput(raw, current);
    const errors = validateAddress(input);
    if (errors.length > 0) throw new FieldValidationError(errors);
    return this.repo.update(addressId, input, actorEmpId);
  }

  async remove(addressId: number, actorEmpId: number): Promise<void> {
    await this.mustGet(addressId);
    await this.repo.softDelete(addressId, actorEmpId);
  }

  private async mustHaveCompany(companyId: number): Promise<void> {
    if (!(await this.repo.companyExists(companyId))) throw new NotFoundSalesError('Company not found', 'COMPANY_NOT_FOUND', 'id');
  }

  private async mustGet(id: number): Promise<AddressRecord> {
    const a = await this.repo.get(id);
    if (!a) throw new NotFoundSalesError('Address not found', 'ADDRESS_NOT_FOUND', 'id');
    return a;
  }
}
