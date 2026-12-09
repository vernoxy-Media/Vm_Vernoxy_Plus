/** Other addresses of a company (branches, plants, warehouses...), besides the primary one on the company. */

export const ADDRESS_TYPES = [
  'Branch Office',
  'Plant / Factory',
  'Warehouse',
  'Registered Office',
  'Corporate Office',
  'Billing Address',
  'Shipping Address',
  'Site Office',
] as const;

export interface CompanyAddress {
  address_id: number;
  company_id: number;
  label: string;
  full_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pin: string | null;
  google_maps_url: string | null;
}

export interface AddressRow {
  /** Only used as a React key and to report errors per row. */
  key: number;
  /** Set once saved. */
  address_id?: number;
  label: string;
  full_address: string;
  city: string;
  state: string;
  country: string;
  pin: string;
  google_maps_url: string;
}

export type AddressBody = Omit<AddressRow, 'key' | 'address_id'>;

const FIELDS: Array<keyof AddressBody> = ['label', 'full_address', 'city', 'state', 'country', 'pin', 'google_maps_url'];

let nextKey = 1;
export const newAddressRow = (country = 'India'): AddressRow => ({
  key: nextKey++,
  label: '',
  full_address: '',
  city: '',
  state: '',
  country,
  pin: '',
  google_maps_url: '',
});

export const rowFromAddress = (a: CompanyAddress): AddressRow => ({
  key: nextKey++,
  address_id: a.address_id,
  label: a.label,
  full_address: a.full_address ?? '',
  city: a.city ?? '',
  state: a.state ?? '',
  country: a.country ?? '',
  pin: a.pin ?? '',
  google_maps_url: a.google_maps_url ?? '',
});

/** Trimmed body for the API. Empty strings are sent as "" so an edit can clear a field. */
export const bodyOf = (r: AddressRow): AddressBody =>
  Object.fromEntries(FIELDS.map((f) => [f, r[f].trim()])) as AddressBody;

/** Same rules as the API, so most mistakes are shown before anything is sent. */
export function addressRowError(r: AddressRow): string | null {
  const b = bodyOf(r);
  if (!b.label) return 'Choose what this address is (e.g. Branch Office).';
  if (!b.full_address && !b.city) return 'Enter the street address or at least the city.';
  const isIndia = !b.country || b.country.toLowerCase() === 'india';
  if (b.pin && isIndia && !/^\d{6}$/.test(b.pin.replace(/[\s-]/g, ''))) return 'Please enter a valid 6-digit PIN code.';
  return null;
}

export interface AddressPlan {
  create: AddressRow[];
  update: AddressRow[];
  remove: number[];
}

/** What to send: new rows are created, changed saved rows updated, saved rows no longer listed removed. */
export function planAddressChanges(rows: AddressRow[], saved: CompanyAddress[]): AddressPlan {
  const byId = new Map(saved.map((a) => [a.address_id, a]));
  const kept = new Set<number>();
  const plan: AddressPlan = { create: [], update: [], remove: [] };
  for (const r of rows) {
    if (r.address_id === undefined) {
      plan.create.push(r);
      continue;
    }
    kept.add(r.address_id);
    const before = byId.get(r.address_id);
    if (!before) continue;
    const now = bodyOf(r);
    if (FIELDS.some((f) => now[f] !== (before[f] ?? '').trim())) plan.update.push(r);
  }
  for (const a of saved) if (!kept.has(a.address_id)) plan.remove.push(a.address_id);
  return plan;
}

/** "Plot 12, GIDC, Vapi, Gujarat 396195": one line for lists. */
export const addressLine = (a: Record<'full_address' | 'city' | 'state' | 'pin', string | null>): string =>
  [a.full_address, a.city, [a.state, a.pin].filter(Boolean).join(' ')].map((s) => (s ?? '').trim()).filter(Boolean).join(', ');

/** The API accepts "maps.app.goo.gl/x" without a scheme; links need one, or they open as a page of this app. */
export const externalHref = (url: string): string => (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
