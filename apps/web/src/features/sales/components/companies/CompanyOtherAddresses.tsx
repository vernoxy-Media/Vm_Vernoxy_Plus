import React from 'react';
import { Building2, ExternalLink } from 'lucide-react';
import { useCompanyAddresses } from '../../hooks/useCompanyAddresses';
import { addressLine, externalHref } from '../../utils/company-addresses';

/** Read-only list of a company's other addresses (branches, plants...) for the detail page. Hidden when there are none. */
export const CompanyOtherAddresses: React.FC<{ companyId: number }> = ({ companyId }) => {
  const { data } = useCompanyAddresses(companyId);
  if (!data || data.length === 0) return null;

  return (
    <div className="space-y-2 border-t border-gray-100 pt-3">
      <p className="flex items-center gap-1.5 font-medium text-gray-400">
        <Building2 className="h-3.5 w-3.5" />
        Other Addresses
        <span className="rounded-full bg-gray-100 px-1.5 py-px text-[10px] font-semibold text-gray-500">{data.length}</span>
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {data.map((a) => (
          <li key={a.address_id} className="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-gray-700 ring-1 ring-gray-200">{a.label}</span>
              {a.google_maps_url && (
                <a
                  href={externalHref(a.google_maps_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  Map <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <p className="mt-1.5 leading-relaxed text-gray-800 [overflow-wrap:anywhere]">
              {addressLine({ full_address: a.full_address, city: a.city, state: a.state, pin: a.pin }) || '—'}
            </p>
            {a.country && a.country.toLowerCase() !== 'india' && <p className="text-gray-500">{a.country}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
};
