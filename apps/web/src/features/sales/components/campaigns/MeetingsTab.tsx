import React, { useState } from 'react';
import { CalendarCheck, Search } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useCampaignMeetings } from '../../hooks/useCampaigns';
import { useDebounce } from '../../hooks/useDebounce';
import { MEETING_STATUSES, type CampaignMeeting, type MeetingAction } from '../../types/campaign.types';
import { EmptyState } from '../common/EmptyState';
import { Pagination } from '../common/Pagination';
import { MeetingCard } from './MeetingCard';
import { UpdateMeetingModal } from './MeetingModals';
import { LoadError, cardCls, inputCls } from './campaign-ui';

const PAGE_SIZE = 20;

export const MeetingsTab: React.FC<{ campaignId: number; onOpenCompany: (campaignCompanyId: number) => void }> = ({ campaignId, onOpenCompany }) => {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [doing, setDoing] = useState<{ meeting: CampaignMeeting; action: MeetingAction } | null>(null);
  const q = useDebounce(search.trim(), 300);
  const { data, isLoading, isError, error, refetch } = useCampaignMeetings(campaignId, { q: q || undefined, status: status || undefined, page, limit: PAGE_SIZE });
  const total = data?.total ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input className={`${inputCls} !pl-8`} placeholder="Company or meeting" aria-label="Search meetings" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <select className={`${inputCls} sm:!w-44`} aria-label="Meeting status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {MEETING_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      {isLoading ? (
        <SectionLoader />
      ) : isError || !data ? (
        <LoadError error={error} onRetry={() => refetch()} />
      ) : total === 0 ? (
        <EmptyState icon={CalendarCheck} title={q || status ? 'No meetings match' : 'No meetings yet'} description={q || status ? 'Change the search or the status.' : 'Open a company and choose "Schedule meeting".'} />
      ) : (
        <div className={cardCls}>
          <div className="divide-y divide-[#EBECF0]">
            {data.items.map((m) => (
              <MeetingCard key={m.meeting_id} meeting={m} onAction={(meeting, action) => setDoing({ meeting, action })} onOpenCompany={(x) => onOpenCompany(x.campaign_company_id)} />
            ))}
          </div>
          {total > PAGE_SIZE && <Pagination currentPage={page} totalPages={Math.ceil(total / PAGE_SIZE)} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />}
        </div>
      )}
      {doing && <UpdateMeetingModal meeting={doing.meeting} action={doing.action} onClose={() => setDoing(null)} />}
    </div>
  );
};
