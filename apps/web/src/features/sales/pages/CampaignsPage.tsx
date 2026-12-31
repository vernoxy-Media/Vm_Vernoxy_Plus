import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ListFilter, Megaphone, Plus, Search } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useDebounce } from '../hooks/useDebounce';
import { useAdminCampaignOverview, useCampaignList, useCampaignMasters } from '../hooks/useCampaigns';
import { useCampaignAccess } from '../hooks/useCampaignAccess';
import { Pagination } from '../components/common/Pagination';
import { EmptyState } from '../components/common/EmptyState';
import { CAMPAIGN_CHANNELS, CAMPAIGN_STATUSES, type Campaign } from '../types/campaign.types';
import { EmailTemplates } from '../components/emails/EmailTemplates';
import { WhatsAppTemplates } from '../components/whatsapp/WhatsAppTemplates';
import { MyWork } from '../components/campaigns/MyWork';
import { UserPerformanceReport } from '../components/campaigns/UserPerformanceReport';
import {
  CampaignStatusPill, ChannelIcons, LoadError, ProgressBar, StatStrip, Tabs, cardCls, fmtDay, inputCls, labelCls, linkCls, primaryBtn, secondaryBtn, tdCls, thCls,
} from '../components/campaigns/campaign-ui';

const PAGE_SIZE = 10;

type Tab = 'campaigns' | 'my-work' | 'report' | 'templates' | 'whatsapp-templates';

export const CampaignsPage: React.FC = () => {
  const { isAdmin, isSales, canManage } = useCampaignAccess();
  const [params, setParams] = useSearchParams();

  const tabs: { id: Tab; label: string }[] = canManage
    ? [{ id: 'campaigns', label: 'Campaigns' }, ...(isSales ? [{ id: 'my-work' as const, label: 'My work' }] : []), { id: 'report', label: 'Report' }, { id: 'templates', label: 'Email templates' }, { id: 'whatsapp-templates', label: 'WhatsApp templates' }]
    : [{ id: 'my-work', label: 'My work' }, { id: 'report', label: 'My report' }];
  const tab = tabs.find((t) => t.id === params.get('tab'))?.id ?? tabs[0].id;

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-[#172B4D] sm:text-2xl">Campaign Management</h1>
          <p className="mt-0.5 text-sm text-[#5E6C84]">
            {isAdmin ? 'Every campaign, who works on it and how it is going.' : canManage ? 'The campaigns you manage, and how your team is doing.' : 'The companies assigned to you, and what to do next.'}
          </p>
        </div>
        {canManage && (
          <Link to="/sales/campaigns/new" className={primaryBtn}>
            <Plus className="h-4 w-4" /> New campaign
          </Link>
        )}
      </div>
      <Tabs label="Campaign sections" tabs={tabs} value={tab} onChange={(id) => setParams(id === tabs[0].id ? {} : { tab: id }, { replace: true })} />
      {tab === 'campaigns' && <CampaignList />}
      {tab === 'my-work' && <MyWork />}
      {tab === 'templates' && <EmailTemplates />}
      {tab === 'whatsapp-templates' && <WhatsAppTemplates />}
      {tab === 'report' && (canManage ? <TeamReport /> : <UserPerformanceReport title="" mine />)}
    </div>
  );
};

// -------------------------------------------------------------- campaigns ----

const NO_FILTERS = { type: '', status: '', emp: '', city: '', country: '', industry: '', from: '', to: '' };

const CampaignList: React.FC = () => {
  const navigate = useNavigate();
  const { data: masters } = useCampaignMasters();
  const { data: overview, isLoading: overviewLoading } = useAdminCampaignOverview();
  const [search, setSearch] = useState('');
  const [f, setF] = useState(NO_FILTERS);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const q = useDebounce(search.trim(), 300);
  const city = useDebounce(f.city.trim(), 300);

  const { data, isLoading, isError, error, refetch } = useCampaignList({
    q: q || undefined,
    type: f.type || undefined,
    status: f.status || undefined,
    emp_id: f.emp ? Number(f.emp) : undefined,
    city: city || undefined,
    country: f.country || undefined,
    industry_id: f.industry ? Number(f.industry) : undefined,
    start_from: f.from || undefined,
    end_to: f.to || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const used = Object.values(f).filter(Boolean).length;
  const filtered = Boolean(q) || used > 0;
  const k = overview?.kpis;
  const set = (patch: Partial<typeof NO_FILTERS>) => {
    setF((x) => ({ ...x, ...patch }));
    setPage(1);
  };
  const select = (id: keyof typeof NO_FILTERS, label: string, all: string, options: { value: string | number; label: string }[]) => (
    <div>
      <label className={labelCls} htmlFor={`cl-${id}`}>{label}</label>
      <select id={`cl-${id}`} className={inputCls} value={f[id]} onChange={(e) => set({ [id]: e.target.value })}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
  const plain = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

  return (
    <div className="space-y-4">
      <StatStrip
        label="Campaign performance"
        loading={overviewLoading}
        cols="grid-cols-2 sm:grid-cols-5"
        items={[
          { label: 'Campaigns', value: k?.total_campaigns ?? 0 },
          { label: 'Active', value: k?.active_campaigns ?? 0, tone: 'good' },
          { label: 'Companies', value: k?.total_companies ?? 0 },
          { label: 'Assigned', value: k?.assigned_companies ?? 0 },
          { label: 'Pending calls', value: k?.pending_calls ?? 0, tone: 'warn', hint: 'Not called yet' },
          { label: 'Call attempts', value: k?.total_call_attempts ?? 0 },
          { label: 'Connected calls', value: k?.connected_calls ?? 0 },
          { label: 'Meetings scheduled', value: k?.meetings_scheduled ?? 0 },
          { label: 'Meetings completed', value: k?.meetings_completed ?? 0 },
          { label: 'Interested companies', value: k?.interested_companies ?? 0, tone: 'good' },
        ]}
      />

      <section className="space-y-3" aria-label="Campaigns">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
            <input className={`${inputCls} !pl-8`} placeholder="Search campaigns" aria-label="Campaign name" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" className={secondaryBtn} aria-expanded={open} aria-controls="campaign-filters" onClick={() => setOpen((o) => !o)}>
            <ListFilter className="h-4 w-4" /> Filters
            {used > 0 && <span className="rounded-full bg-[color:var(--ac-main,#0052CC)] px-1.5 text-xs font-semibold leading-5 text-white">{used}</span>}
          </button>
          {filtered && (
            <button type="button" className={`${linkCls} shrink-0 cursor-pointer text-sm max-sm:py-3`} onClick={() => { setSearch(''); set(NO_FILTERS); }}>
              Clear<span className="max-sm:sr-only"> filters</span>
            </button>
          )}
        </div>
        {open && (
          <div id="campaign-filters" className={`${cardCls} grid grid-cols-2 gap-3 p-3 lg:grid-cols-4`}>
            {select('status', 'Status', 'All statuses', plain(CAMPAIGN_STATUSES))}
            {select('type', 'Channel', 'All channels', plain(CAMPAIGN_CHANNELS))}
            {select('emp', 'Employee', 'All employees', (masters?.employees ?? []).map((e) => ({ value: e.emp_id, label: e.name })))}
            {select('industry', 'Industry', 'All industries', (masters?.industries ?? []).map((i) => ({ value: i.industry_id, label: i.name })))}
            <div>
              <label className={labelCls} htmlFor="cl-city">City</label>
              <input id="cl-city" className={inputCls} list="campaign-city-list" placeholder="Any city" value={f.city} onChange={(e) => set({ city: e.target.value })} />
              <datalist id="campaign-city-list">
                {(masters?.cities ?? []).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            {select('country', 'Country', 'All countries', plain(masters?.countries ?? []))}
            <div>
              <label className={labelCls} htmlFor="cl-from">Starts on or after</label>
              <input id="cl-from" type="date" className={inputCls} value={f.from} onChange={(e) => set({ from: e.target.value })} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cl-to">Ends on or before</label>
              <input id="cl-to" type="date" className={inputCls} value={f.to} onChange={(e) => set({ to: e.target.value })} />
            </div>
          </div>
        )}

        {isLoading ? (
          <SectionLoader />
        ) : isError ? (
          <LoadError error={error} onRetry={() => refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title={filtered ? 'No campaigns match' : 'No campaigns yet'}
            description={filtered ? 'Try changing or clearing the filters.' : 'Create a campaign, choose the companies and share them between your Sales team.'}
            actionLabel={filtered ? undefined : 'New campaign'}
            onAction={filtered ? undefined : () => navigate('/sales/campaigns/new')}
          />
        ) : (
          <div className={cardCls}>
            <ul className="divide-y divide-[#EBECF0] md:hidden">
              {items.map((c) => (
                <li key={c.campaign_id}>
                  <Link to={`/sales/campaigns/${c.campaign_id}`} className="block space-y-2 p-3 active:bg-[#F4F5F7]">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold text-[#172B4D]">{c.name}</span>
                      <span className="shrink-0"><CampaignStatusPill status={c.status} /></span>
                    </span>
                    <span className="block text-xs text-[#5E6C84]">{place(c)} · {fmtDay(c.start_date)} – {fmtDay(c.end_date)}</span>
                    <span className="flex items-center justify-between gap-2 text-xs text-[#5E6C84]"><ChannelIcons type={c.campaign_type} /><span className="truncate">{c.manager_name}</span></span>
                    <Progress c={c} />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={thCls}>Campaign</th>
                    <th className={thCls}>Channels</th>
                    <th className={`${thCls} hidden lg:table-cell`}>Manager</th>
                    <th className={`${thCls} hidden xl:table-cell`}>Dates</th>
                    <th className={thCls}>Progress</th>
                    <th className={thCls}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBECF0]">
                  {items.map((c) => (
                    <tr key={c.campaign_id} className="cursor-pointer hover:bg-[#F4F5F7]" onClick={() => navigate(`/sales/campaigns/${c.campaign_id}`)}>
                      <td className={tdCls}>
                        <Link to={`/sales/campaigns/${c.campaign_id}`} onClick={(e) => e.stopPropagation()} className={linkCls}>{c.name}</Link>
                        <p className="text-xs text-[#5E6C84]">{place(c)}</p>
                      </td>
                      <td className={tdCls}><ChannelIcons type={c.campaign_type} /></td>
                      <td className={`${tdCls} hidden lg:table-cell`}>{c.manager_name ?? '-'}</td>
                      <td className={`${tdCls} hidden whitespace-nowrap xl:table-cell`}>{fmtDay(c.start_date)} – {fmtDay(c.end_date)}</td>
                      <td className={`${tdCls} w-56`}><Progress c={c} /></td>
                      <td className={tdCls}><CampaignStatusPill status={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </div>
        )}
      </section>
    </div>
  );
};

const place = (c: Campaign) => [c.target_cities.join(', '), c.target_state, c.target_country].filter(Boolean).join(' · ') || 'Any place';

const Progress: React.FC<{ c: Campaign }> = ({ c }) => (
  <span className="block">
    <span className="mb-1 flex justify-between gap-2 text-xs text-[#5E6C84]">
      <span>{c.called_companies} of {c.total_companies} called</span>
      {c.assigned_companies < c.total_companies && <span className="text-[#974F0C]">{c.total_companies - c.assigned_companies} not assigned</span>}
    </span>
    <ProgressBar label={`Progress of ${c.name}`} done={c.called_companies} total={c.total_companies} />
  </span>
);

// ----------------------------------------------------------------- report ----

const TeamReport: React.FC = () => {
  const [view, setView] = useState<'user' | 'assignment'>('user');
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-[3px] bg-[#F4F5F7] p-0.5" role="group" aria-label="Report view">
        {(['user', 'assignment'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`h-10 cursor-pointer rounded-[3px] px-3 text-sm font-medium sm:h-8 ${view === v ? 'bg-white text-[#172B4D] shadow-sm' : 'text-[#5E6C84] hover:text-[#172B4D]'}`}>
            {v === 'user' ? 'By employee' : 'By campaign'}
          </button>
        ))}
      </div>
      {view === 'user' ? <UserPerformanceReport title="" /> : <AssignmentReport />}
    </div>
  );
};

const AssignmentReport: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useAdminCampaignOverview();
  if (isLoading) return <SectionLoader />;
  if (isError || !data) return <LoadError error={error} onRetry={() => refetch()} />;
  if (data.employees.length === 0) return <p className={`${cardCls} p-8 text-center text-sm text-[#5E6C84]`}>Nothing is assigned yet.</p>;
  return (
    <div className={`${cardCls} overflow-x-auto`}>
      <table className="w-full">
        <thead>
          <tr>{['Employee', 'Campaign', 'Assigned', 'Calls', 'Meetings', 'Pending'].map((h) => <th key={h} className={thCls}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-[#EBECF0]">
          {data.employees.map((e) => (
            <tr key={`${e.campaign_id}-${e.emp_id}`} className="hover:bg-[#F4F5F7]">
              <td className={`${tdCls} font-semibold !text-[#172B4D]`}>{e.employee}</td>
              <td className={tdCls}><Link to={`/sales/campaigns/${e.campaign_id}`} className={linkCls}>{e.campaign}</Link></td>
              <td className={tdCls}>{e.assigned}</td>
              <td className={tdCls}>{e.calls}</td>
              <td className={tdCls}>{e.meetings}</td>
              <td className={tdCls}>{e.pending}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
