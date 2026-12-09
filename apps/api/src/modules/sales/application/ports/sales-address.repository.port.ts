export interface AddressRecord {
  address_id: number;
  company_id: number;
  /** "Branch Office", "Plant / Factory", "Warehouse"... */
  label: string;
  full_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pin: string | null;
  google_maps_url: string | null;
}

export interface AddressInput {
  label: string;
  full_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pin: string | null;
  google_maps_url: string | null;
}

export interface SalesAddressRepositoryPort {
  companyExists(companyId: number): Promise<boolean>;
  list(companyId: number): Promise<AddressRecord[]>;
  get(addressId: number): Promise<AddressRecord | null>;
  add(companyId: number, input: AddressInput, actorEmpId: number): Promise<AddressRecord>;
  update(addressId: number, input: AddressInput, actorEmpId: number): Promise<AddressRecord>;
  softDelete(addressId: number, actorEmpId: number): Promise<void>;
}

export const SALES_ADDRESS_REPOSITORY_PORT_TOKEN = Symbol('SalesAddressRepositoryPort');
