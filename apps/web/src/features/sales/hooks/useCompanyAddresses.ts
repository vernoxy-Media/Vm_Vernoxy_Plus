import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import type { AddressBody, CompanyAddress } from '../utils/company-addresses';

export const companyAddressesKey = (companyId: number) => [`/api/v1/sales/companies/${companyId}/addresses`];

/** Other addresses of a company (branches, plants, warehouses...). */
export function useCompanyAddresses(companyId: number | undefined, enabled = true) {
  return useQuery({
    queryKey: companyAddressesKey(companyId ?? 0),
    queryFn: () => customFetch<CompanyAddress[]>(`/api/v1/sales/companies/${companyId}/addresses`),
    enabled: enabled && Boolean(companyId),
  });
}

const json = (method: string, body: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const addressApi = {
  add: (companyId: number, body: AddressBody) => customFetch<CompanyAddress>(`/api/v1/sales/companies/${companyId}/addresses`, json('POST', body)),
  update: (addressId: number, body: AddressBody) => customFetch<CompanyAddress>(`/api/v1/sales/addresses/${addressId}`, json('PATCH', body)),
  remove: (addressId: number) => customFetch<void>(`/api/v1/sales/addresses/${addressId}`, { method: 'DELETE' }),
};
