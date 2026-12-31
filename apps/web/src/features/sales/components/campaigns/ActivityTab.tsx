import React, { useState } from 'react';
import { History, Search } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useCampaignActivity } from '../../hooks/useCampaigns';
import { useDebounce } from '../../hooks/useDebounce';
import { ACTIVITY_TYPES } from '../../types/campaign.types';
import { EmptyState } from '../common/EmptyState';
import { Pagination } from '../common/Pagination';
import { ActivityList } from './ActivityList';
import { LoadError, cardCls, inputCls } from './campaign-ui';

const PAGE_SIZE = 25;

export const ActivityTab: React.FC<{
  campaignId: number;
  /** Filled for a manager, who sees the work of the whole team. */
  employees: { emp_id: number; name: string }[];
  onOpenCompany: (campaignCompanyId: number) => void;
}> = ({ campaignId, employees, onOpenCompany }) => {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [emp, setEmp] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search.trim(), 300);
  const { data, isLoading, isError, error, refetch } = useCampaignActivity(campaignId, {
    q: q || undefined,
    type: type || undefined,
    emp_id: emp ? Number(emp) : undefined,
    page,
    limit: PAGE_SIZE,
  });
  const total = data?.total ?? 0;
  const filtered = Boolean(q || type || emp);
  const change = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <div className="relative col-span-2 sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input className={`${inputCls} !pl-8`} placeholder="Company name" aria-label="Search activity" value={search} onChange={(e) => change(() => setSearch(e.target.value))} />
        </div>
        <select className={`${inputCls} sm:!w-44 ${employees.length === 0 ? 'max-sm:col-span-2' : ''}`} aria-label="Kind of activity" value={type} onChange={(e) => change(() => setType(e.target.value))}>
          <option value="">All activity</option>
          {ACTIVITY_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        {employees.length > 0 && (
          <select className={`${inputCls} sm:!w-52`} aria-label="Done by" value={emp} onChange={(e) => change(() => setEmp(e.target.value))}>
            <option value="">Everyone</option>
            {employees.map((e) => (
              <option key={e.emp_id} value={e.emp_id}>{e.name}</option>
            ))}
          </select>
        )}
      </div>
      {isLoading ? (
        <SectionLoader />
      ) : isError || !data ? (
        <LoadError error={error} onRetry={() => refetch()} />
      ) : total === 0 ? (
        <EmptyState icon={History} title={filtered ? 'No activity matches' : 'No activity yet'} description={filtered ? 'Change the filters to see more.' : 'Calls, emails, WhatsApp messages, meetings, follow-ups and assignments appear here as they happen.'} />
      ) : (
        <div className={cardCls}>
          <div className="p-3 sm:p-4"><ActivityList items={data.items} onOpenCompany={onOpenCompany} /></div>
          {total > PAGE_SIZE && <Pagination currentPage={page} totalPages={Math.ceil(total / PAGE_SIZE)} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />}
        </div>
      )}
    </div>
  );
};
