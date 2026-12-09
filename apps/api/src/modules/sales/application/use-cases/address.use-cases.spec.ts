import { AddressUseCases, validateAddress } from './address.use-cases';
import { AddressInput, AddressRecord, SalesAddressRepositoryPort } from '../ports/sales-address.repository.port';
import { FieldValidationError, NotFoundSalesError } from '../../domain/errors/sales.errors';

const saved: AddressRecord = {
  address_id: 7,
  company_id: 1,
  label: 'Branch Office',
  full_address: 'Plot 12, GIDC',
  city: 'Surat',
  state: 'Gujarat',
  country: 'India',
  pin: '395003',
  google_maps_url: null,
};

function makeRepo(over: Partial<SalesAddressRepositoryPort> = {}): jest.Mocked<SalesAddressRepositoryPort> {
  return {
    companyExists: jest.fn().mockResolvedValue(true),
    list: jest.fn().mockResolvedValue([saved]),
    get: jest.fn().mockResolvedValue(saved),
    add: jest.fn().mockImplementation(async (company_id: number, input: AddressInput) => ({ address_id: 9, company_id, ...input })),
    update: jest.fn().mockImplementation(async (address_id: number, input: AddressInput) => ({ address_id, company_id: 1, ...input })),
    softDelete: jest.fn().mockResolvedValue(undefined),
    ...over,
  } as jest.Mocked<SalesAddressRepositoryPort>;
}

const fieldsOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof FieldValidationError) return e.errors.map((x) => x.field);
    throw e;
  }
  return [];
};

describe('validateAddress', () => {
  const base: AddressInput = { label: 'Plant / Factory', full_address: null, city: 'Vapi', state: null, country: 'India', pin: null, google_maps_url: null };

  it('accepts a label plus a city', () => {
    expect(validateAddress(base)).toEqual([]);
  });

  it('needs a label and a street address or city', () => {
    expect(validateAddress({ ...base, label: '', city: null }).map((e) => e.field)).toEqual(['label', 'full_address']);
  });

  it('checks the Indian PIN and the map link', () => {
    expect(validateAddress({ ...base, pin: '12345', google_maps_url: 'not a link' }).map((e) => e.field)).toEqual(['pin', 'google_maps_url']);
  });

  it('allows any PIN outside India', () => {
    expect(validateAddress({ ...base, country: 'UAE', pin: 'AB12' })).toEqual([]);
  });
});

describe('AddressUseCases', () => {
  it('adds a cleaned address', async () => {
    const repo = makeRepo();
    const out = await new AddressUseCases(repo).add(1, { label: '  Warehouse ', city: ' Rajkot ', pin: '360 001' }, 5);
    expect(repo.add).toHaveBeenCalledWith(1, expect.objectContaining({ label: 'Warehouse', city: 'Rajkot', pin: '360001', full_address: null }), 5);
    expect(out.address_id).toBe(9);
  });

  it('rejects an address with no place', async () => {
    const repo = makeRepo();
    expect(await fieldsOf(new AddressUseCases(repo).add(1, { label: 'Branch Office' }, 5))).toEqual(['full_address']);
    expect(repo.add).not.toHaveBeenCalled();
  });

  it('404s for a missing company', async () => {
    const repo = makeRepo({ companyExists: jest.fn().mockResolvedValue(false) });
    await expect(new AddressUseCases(repo).add(99, { label: 'X', city: 'Y' }, 5)).rejects.toBeInstanceOf(NotFoundSalesError);
  });

  it('updates only the fields sent', async () => {
    const repo = makeRepo();
    await new AddressUseCases(repo).update(7, { city: 'Navsari' }, 5);
    expect(repo.update).toHaveBeenCalledWith(7, expect.objectContaining({ label: 'Branch Office', city: 'Navsari', pin: '395003' }), 5);
  });

  it('removes a saved address and 404s for an unknown one', async () => {
    const repo = makeRepo();
    await new AddressUseCases(repo).remove(7, 5);
    expect(repo.softDelete).toHaveBeenCalledWith(7, 5);
    repo.get.mockResolvedValueOnce(null);
    await expect(new AddressUseCases(repo).remove(8, 5)).rejects.toBeInstanceOf(NotFoundSalesError);
  });
});
