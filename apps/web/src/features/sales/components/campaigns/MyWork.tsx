import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Megaphone, Phone } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useMyCampaignDashboard, useMyCampaignWork } from '../../hooks/useCampaigns';
import type { CampaignMeeting, MeetingAction } from '../../types/campaign.types';
import { EmptyState } from '../common/EmptyState';
import { MeetingCard } from './MeetingCard';
import { UpdateMeetingModal } from './MeetingModals';
import { CampaignStatusPill, LoadError, ProgressBar, StatStrip, cardCls, fmtDateTime, linkCls } from './campaign-ui';

const companyPath = (campaignId: number, campaignCompanyId: number) => `/sales/campaigns/${campaignId}?company=${campaignCompanyId}`;

const Box: React.FC<{ title: string; count: number; empty: string; loading: boolean; children: React.ReactNode }> = ({ title, count, empty, loading, children }) => (
  <section aria-label={title} className={cardCls}>
    <h2 className="flex items-center gap-2 border-b border-[#DFE1E6] px-3 py-2.5 text-sm font-semibold text-[#172B4D]">
      {title}
      {!loading && <span className="rounded-full bg-[#DFE1E6] px-2 text-xs font-semibold leading-5 text-[#42526E]">{count}</span>}
    </h2>
    {loading ? <SectionLoader /> : count === 0 ? <p className="px-3 py-8 text-center text-sm text-[#5E6C84]">{empty}</p> : <div className="divide-y divide-[#EBECF0]">{children}</div>}
  </section>
);

/** The first screen of a Sales employee: today's target, what is due, and the campaigns with companies left to call. */
export const MyWork: React.FC = () => {
  const navigate = useNavigate();
  const dash = useMyCampaignDashboard();
  const work = useMyCampaignWork();
  const [doing, setDoing] = useState<{ meeting: CampaignMeeting; action: MeetingAction } | null>(null);

  if (dash.isError) return <LoadError error={dash.error} onRetry={() => dash.refetch()} />;
  if (!dash.isLoading && dash.data?.campaigns.length === 0) {
    return <EmptyState icon={Megaphone} title="No campaigns for you yet" description="When a campaign manager assigns you companies, your calls, follow-ups and meetings appear here." />;
  }
  const k = dash.data?.kpis;
  const followUps = work.data?.follow_ups ?? [];
  const meetings = work.data?.meetings ?? [];

  return (
    <div className="space-y-4">
      <section aria-label="Calls today" className={`${cardCls} p-3 sm:p-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#172B4D]">Calls today</h2>
          <p className="text-sm text-[#42526E]">
            <span className="text-xl font-semibold text-[#172B4D]">{k?.calls_today ?? 0}</span>
            {k && k.daily_target > 0 ? ` of ${k.daily_target}` : ' · no daily target set'}
          </p>
        </div>
        {k && k.daily_target > 0 && <ProgressBar label="Calls today" done={k.calls_today} total={k.daily_target} className="mt-2" />}
      </section>

      <StatStrip
        label="My numbers"
        loading={dash.isLoading}
        cols="grid-cols-2 sm:grid-cols-4 xl:grid-cols-8"
        items={[
          { label: 'Active campaigns', value: k?.active_campaigns ?? 0 },
          { label: 'Assigned companies', value: k?.total_assigned ?? 0 },
          { label: 'Pending calls', value: k?.pending_calls ?? 0, tone: 'warn', hint: 'Not called yet' },
          { label: 'Connected', value: k?.connected_calls ?? 0 },
          { label: 'Not received', value: k?.not_received ?? 0 },
          { label: 'Interested', value: k?.interested ?? 0, tone: 'good' },
          { label: 'Meetings scheduled', value: k?.meetings_scheduled ?? 0 },
          { label: 'Meetings completed', value: k?.meetings_completed ?? 0, tone: 'good' },
        ]}
      />

      {work.isError ? (
        <LoadError error={work.error} onRetry={() => work.refetch()} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Box title="Follow-ups due" count={followUps.length} empty="Nothing is due today." loading={work.isLoading}>
            {followUps.map((f) => (
              <div key={f.campaign_company_id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <Link to={companyPath(f.campaign_id, f.campaign_company_id)} className={`${linkCls} break-words text-sm`}>{f.company_name}</Link>
                  <p className="text-xs text-[#5E6C84]">
                    <span className="font-semibold text-[#BF2600]">{fmtDateTime(f.follow_up_on)}</span>
                    {[f.last_outcome, f.contact_person, f.campaign_name].filter(Boolean).map((t) => ` · ${t}`)}
                  </p>
                </div>
                {f.mobile && (
                  <a href={`tel:${f.mobile}`} aria-label={`Call ${f.company_name}`} title={f.mobile} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] bg-[#DEEBFF] text-[#0747A6] hover:bg-[#B3D4FF] sm:h-8 sm:w-8">
                    <Phone className="h-4 w-4" />
                  </a>
                )}
              </div>
            ))}
          </Box>
          <Box title="My meetings" count={meetings.length} empty="No open meetings." loading={work.isLoading}>
            {meetings.map((m) => (
              <MeetingCard key={m.meeting_id} meeting={m} showCampaign onAction={(meeting, action) => setDoing({ meeting, action })} onOpenCompany={(x) => navigate(companyPath(x.campaign_id, x.campaign_company_id))} />
            ))}
          </Box>
        </div>
      )}

      <Box title="My campaigns" count={dash.data?.campaigns.length ?? 0} empty="" loading={dash.isLoading}>
        {dash.data?.campaigns.map((c) => (
          <Link key={c.campaign_id} to={`/sales/campaigns/${c.campaign_id}`} className="grid gap-x-6 gap-y-2 px-3 py-3 hover:bg-[#F4F5F7] sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-center">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-words text-sm font-semibold text-[#172B4D]">{c.name}</span>
              <CampaignStatusPill status={c.status} />
            </span>
            <span className="block">
              <span className="mb-1 flex justify-between text-xs text-[#5E6C84]">
                <span>{c.called} of {c.assigned} called</span>
                <span>{c.pending} pending</span>
              </span>
              <ProgressBar label={`Progress of ${c.name}`} done={c.called} total={c.assigned} />
            </span>
          </Link>
        ))}
      </Box>
      {doing && <UpdateMeetingModal meeting={doing.meeting} action={doing.action} onClose={() => setDoing(null)} />}
    </div>
  );
};
