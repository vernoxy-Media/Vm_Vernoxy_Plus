import React, { useCallback, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCheck, ChevronRight, Pause, Pencil, Play } from 'lucide-react';
import { PageLoader } from '@/shared/ui/Loader';
import { useCampaign, useCampaignMasters, useUpdateCampaign } from '../hooks/useCampaigns';
import { parseApiError } from '../utils/error';
import type { Campaign, CampaignCompany, CampaignDetail, CampaignDetailAdmin, MyCampaignStats, WorkloadRow } from '../types/campaign.types';
import { ActivityTab } from '../components/campaigns/ActivityTab';
import { AddCompaniesPanel } from '../components/campaigns/AddCompaniesPanel';
import { AssignPanel } from '../components/campaigns/AssignPanel';
import { CampaignCompaniesTable } from '../components/campaigns/CampaignCompaniesTable';
import { CompanyPanel } from '../components/campaigns/CompanyPanel';
import { LogCallModal } from '../components/campaigns/LogCallModal';
import { MeetingsTab } from '../components/campaigns/MeetingsTab';
import { CampaignStatusPill, ChannelIcons, LoadError, Notice, ProgressBar, StatStrip, Tabs, cardCls, fmtDay, primaryBtn, secondaryBtn, tdCls, thCls } from '../components/campaigns/campaign-ui';

type Tab = 'overview' | 'companies' | 'add' | 'assign' | 'meetings' | 'activity';
const MANAGER_TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'companies', label: 'Companies' },
  { id: 'add', label: 'Add companies' },
  { id: 'assign', label: 'Assign & targets' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'activity', label: 'Activity' },
];
// An employee works from the list, so it comes first
const EMPLOYEE_TABS: { id: Tab; label: string }[] = [
  { id: 'companies', label: 'My companies' },
  { id: 'overview', label: 'Overview' },
  { id: 'meetings', label: 'My meetings' },
  { id: 'activity', label: 'Activity' },
];

/** The server sends the whole team's work only to whoever manages the campaign. */
const isManagerDetail = (d: CampaignDetail): d is CampaignDetailAdmin => 'workload' in d;

export const CampaignDetailPage: React.FC = () => {
  const { id } = useParams();
  const campaignId = Number(id);
  const { data, isLoading, isError, error, refetch } = useCampaign(Number.isFinite(campaignId) ? campaignId : undefined);
  const { data: masters } = useCampaignMasters();
  const [params, setParams] = useSearchParams();
  const [logFor, setLogFor] = useState<CampaignCompany | null>(null);
  const [preset, setPreset] = useState<string | undefined>(undefined);

  // The open tab and company live in the address, so a link brings a colleague to the same place.
  const go = useCallback(
    (change: Record<string, string | null>) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          Object.entries(change).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const closeCompany = useCallback(() => go({ company: null }), [go]);
  const closeLog = useCallback(() => setLogFor(null), []);

  if (isLoading) return <PageLoader />;
  if (isError || !data) {
    return (
      <LoadError error={error} onRetry={() => refetch()}>
        <Link to="/sales/campaigns" className={secondaryBtn}>Back to campaigns</Link>
      </LoadError>
    );
  }

  const { campaign } = data;
  const manages = isManagerDetail(data);
  const tabs = manages ? MANAGER_TABS : EMPLOYEE_TABS;
  const tab = tabs.find((t) => t.id === params.get('tab'))?.id ?? tabs[0].id;
  const openCompany = (ccid: number) => go({ company: String(ccid) });
  const company = /^\d+$/.test(params.get('company') ?? '') ? Number(params.get('company')) : null;
  const employees = masters?.employees ?? [];
  const reasons = masters?.not_received_reasons ?? [];
  const completed = campaign.status === 'Completed';
  const where = [campaign.target_cities.join(', '), campaign.target_state, campaign.target_country].filter(Boolean).join(', ');

  return (
    <div className="space-y-4 pb-12">
      <header>
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-[#5E6C84]">
          <Link to="/sales/campaigns" className="hover:underline max-sm:py-1.5">Campaigns</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span className="truncate">{campaign.name}</span>
        </nav>
        <div className="mt-1 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 break-words text-xl font-semibold text-[#172B4D] sm:text-2xl">{campaign.name}</h1>
              <CampaignStatusPill status={campaign.status} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#5E6C84]">
              <ChannelIcons type={campaign.campaign_type} labels />
              <span>{fmtDay(campaign.start_date)} – {fmtDay(campaign.end_date)}</span>
              {where && <span>{where}</span>}
            </div>
          </div>
          {manages && <ManagerActions campaign={campaign} />}
        </div>
      </header>

      {!manages && campaign.status !== 'Active' && <Notice tone="info">This campaign is {campaign.status.toLowerCase()}, so calls, meetings and follow-ups are off right now.</Notice>}

      <Tabs label="Campaign sections" tabs={tabs} value={tab} onChange={(t) => go({ tab: t })} />

      {tab === 'overview' && (manages ? <ManagerOverview detail={data} /> : <EmployeeOverview campaign={campaign} mine={data.mine} />)}
      {tab === 'companies' && (
        <div className="space-y-4">
          {!manages && data.mine.daily_target > 0 && <TodayBar label="Calls today" done={data.mine.calls_today} target={data.mine.daily_target} />}
          <CampaignCompaniesTable
            campaignId={campaignId}
            canManage={manages}
            campaignActive={campaign.status === 'Active'}
            employees={employees}
            initialAssigned={preset}
            onLogCall={setLogFor}
            onOpen={openCompany}
          />
        </div>
      )}
      {tab === 'add' && (
        <AddCompaniesPanel
          campaignId={campaignId}
          disabled={completed}
          defaults={{ city: campaign.target_cities.length === 1 ? campaign.target_cities[0] : undefined, industry_id: campaign.industry_id, state: campaign.target_state }}
        />
      )}
      {tab === 'assign' && (
        <AssignPanel
          campaignId={campaignId}
          campaignType={campaign.campaign_type}
          disabled={completed}
          onShowUnassigned={() => {
            setPreset('unassigned');
            go({ tab: 'companies' });
          }}
        />
      )}
      {tab === 'meetings' && <MeetingsTab campaignId={campaignId} onOpenCompany={openCompany} />}
      {tab === 'activity' && <ActivityTab campaignId={campaignId} employees={manages ? employees : []} onOpenCompany={openCompany} />}

      <LogCallModal isOpen={logFor !== null} onClose={closeLog} campaignId={campaignId} company={logFor} reasons={reasons} />
      {company !== null && <CompanyPanel key={company} campaignId={campaignId} campaignCompanyId={company} employees={employees} reasons={reasons} onClose={closeCompany} />}
    </div>
  );
};

const ManagerActions: React.FC<{ campaign: Campaign }> = ({ campaign }) => {
  const update = useUpdateCampaign(campaign.campaign_id);
  const [error, setError] = useState<string | null>(null);
  const { status } = campaign;

  const moveTo = (next: string) => {
    setError(null);
    update.mutate({ status: next }, { onError: (e) => setError(parseApiError(e).message) });
  };
  const button = (label: string, next: string, Icon: typeof Play, cls = secondaryBtn) => (
    <button type="button" className={cls} onClick={() => moveTo(next)} disabled={update.isPending}>
      <Icon className="h-4 w-4" /> {label}
    </button>
  );

  return (
    <div className="flex shrink-0 flex-col gap-2 lg:items-end">
      <div className="flex flex-wrap gap-2">
        {status === 'Draft' && button('Activate', 'Active', Play, primaryBtn)}
        {status === 'Paused' && button('Resume', 'Active', Play, primaryBtn)}
        {status === 'Active' && button('Pause', 'Paused', Pause)}
        {status === 'Completed' && button('Reopen', 'Active', Play)}
        {(status === 'Active' || status === 'Paused') && (
          <button
            type="button"
            className={secondaryBtn}
            disabled={update.isPending}
            onClick={() => window.confirm('Mark this campaign as completed? Calls and new companies are blocked once it is completed.') && moveTo('Completed')}
          >
            <CheckCheck className="h-4 w-4" /> Complete
          </button>
        )}
        <Link to={`/sales/campaigns/${campaign.campaign_id}/edit`} className={secondaryBtn}>
          <Pencil className="h-4 w-4" /> Edit
        </Link>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
};

// -------------------------------------------------------------- overview ----

const About: React.FC<{ campaign: Campaign }> = ({ campaign: c }) => (
  <section aria-label="About this campaign" className={cardCls}>
    <h2 className="border-b border-[#DFE1E6] px-3 py-2.5 text-sm font-semibold text-[#172B4D]">About this campaign</h2>
    <dl className="space-y-3 p-3 text-sm">
      {[
        { label: 'Manager', value: c.manager_name },
        { label: 'Industry', value: c.industry_name ?? 'Any industry' },
        { label: 'Objective', value: c.objective },
        { label: 'Description', value: c.description },
      ]
        .filter((r) => r.value)
        .map((r) => (
          <div key={r.label}>
            <dt className="text-xs font-semibold text-[#5E6C84]">{r.label}</dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-[#172B4D]">{r.value}</dd>
          </div>
        ))}
    </dl>
  </section>
);

const TodayBar: React.FC<{ label: string; done: number; target: number }> = ({ label, done, target }) => (
  <div className={`${cardCls} p-3`}>
    <p className="mb-2 flex justify-between text-sm">
      <span className="font-semibold text-[#172B4D]">{label}</span>
      <span className="text-[#42526E]">{done} of {target}</span>
    </p>
    <ProgressBar label={label} done={done} total={target} />
  </div>
);

const ManagerOverview: React.FC<{ detail: CampaignDetailAdmin }> = ({ detail }) => {
  const { campaign: c, workload } = detail;
  const sum = (key: keyof WorkloadRow) => workload.reduce((n, w) => n + Number(w[key]), 0);
  const team = workload.filter((w) => w.assigned > 0 || w.call_attempts > 0 || w.daily_target > 0);

  return (
    <div className="space-y-4">
      <StatStrip
        label="Campaign summary"
        cols="grid-cols-2 sm:grid-cols-5"
        items={[
          { label: 'Companies', value: c.total_companies },
          { label: 'Assigned', value: c.assigned_companies },
          { label: 'Not assigned', value: detail.unassigned_companies, tone: detail.unassigned_companies > 0 ? 'warn' : 'default' },
          { label: 'Called', value: c.called_companies, tone: 'good' },
          { label: 'Pending calls', value: c.total_companies - c.called_companies },
          { label: 'Connected', value: sum('connected') },
          { label: 'Interested', value: sum('interested'), tone: 'good' },
          { label: 'Follow-ups due', value: sum('follow_ups_due'), tone: 'warn', hint: 'Today or earlier' },
          { label: 'Meetings scheduled', value: sum('meetings_scheduled') },
          { label: 'Meetings completed', value: sum('meetings_completed'), tone: 'good' },
        ]}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Team today" className={cardCls}>
          <h2 className="border-b border-[#DFE1E6] px-3 py-2.5 text-sm font-semibold text-[#172B4D]">Team today</h2>
          {team.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-[#5E6C84]">Nobody has companies yet. Share them in the "Assign &amp; targets" tab.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>{['Employee', 'Companies called', 'Calls today', 'Emails today', 'WhatsApp today', 'Meetings today', 'Due'].map((h) => <th key={h} className={thCls}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-[#EBECF0]">
                  {team.map((w) => (
                    <tr key={w.emp_id}>
                      <td className={`${tdCls} font-semibold !text-[#172B4D]`}>{w.name}</td>
                      <td className={`${tdCls} min-w-32`}>
                        <span className="mb-1 block text-xs text-[#5E6C84]">{w.called} of {w.assigned}</span>
                        <ProgressBar label={`Progress of ${w.name}`} done={w.called} total={w.assigned} />
                      </td>
                      <td className={tdCls}>{w.calls_today}{w.daily_target > 0 && ` / ${w.daily_target}`}</td>
                      <td className={tdCls}>{w.emails_today}{w.daily_email_target > 0 && ` / ${w.daily_email_target}`}</td>
                      <td className={tdCls}>{w.whatsapp_today}{w.daily_whatsapp_target > 0 && ` / ${w.daily_whatsapp_target}`}</td>
                      <td className={tdCls}>{w.meetings_today}{w.daily_meeting_target > 0 && ` / ${w.daily_meeting_target}`}</td>
                      <td className={`${tdCls} ${w.follow_ups_due > 0 ? 'font-semibold !text-[#BF2600]' : ''}`}>{w.follow_ups_due}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <About campaign={c} />
      </div>
    </div>
  );
};

const EmployeeOverview: React.FC<{ campaign: Campaign; mine: MyCampaignStats }> = ({ campaign, mine }) => (
  <div className="space-y-4">
    <StatStrip
      label="My progress"
      cols="grid-cols-2 sm:grid-cols-4 xl:grid-cols-8"
      items={[
        { label: 'Assigned', value: mine.assigned },
        { label: 'Pending calls', value: mine.pending, tone: 'warn' },
        { label: 'Called', value: mine.called },
        { label: 'Connected', value: mine.connected },
        { label: 'Not received', value: mine.not_received },
        { label: 'Interested', value: mine.interested, tone: 'good' },
        { label: 'Follow-ups due', value: mine.follow_ups_due, tone: 'warn' },
        { label: 'Meetings', value: mine.meetings_scheduled },
      ]}
    />
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {mine.daily_target > 0 && <TodayBar label="Calls today" done={mine.calls_today} target={mine.daily_target} />}
        {mine.daily_email_target > 0 && <TodayBar label="Emails sent today" done={mine.emails_today} target={mine.daily_email_target} />}
        {mine.daily_whatsapp_target > 0 && <TodayBar label="WhatsApp messages today" done={mine.whatsapp_today} target={mine.daily_whatsapp_target} />}
        {mine.daily_meeting_target > 0 && <TodayBar label="Meetings scheduled today" done={mine.meetings_today} target={mine.daily_meeting_target} />}
        {mine.daily_target === 0 && mine.daily_email_target === 0 && mine.daily_whatsapp_target === 0 && mine.daily_meeting_target === 0 && <p className={`${cardCls} p-3 text-sm text-[#5E6C84]`}>No daily target has been set for you in this campaign.</p>}
      </div>
      <About campaign={campaign} />
    </div>
  </div>
);
