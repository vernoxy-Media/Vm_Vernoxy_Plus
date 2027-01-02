import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Download,
  Users,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Timer,
  Building2,
  AlertTriangle,
  Layers,
  PauseCircle,
  Inbox,
  Phone,
  PhoneCall,
  PhoneMissed,
  ArrowRight,
  Clock,
  FileSpreadsheet,
} from 'lucide-react';
import { StatCard, Field, inputCls } from '@/features/complaint/components/complaint-ui';
import { useEmployeeOptionsQuery } from '@/features/organization/hooks/use-organization';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { downloadSalesFile } from '../utils/download';
import { useSalesRights } from '../hooks/useSalesRights';
import { useCampaignList } from '../hooks/useCampaigns';
import { CallsModal } from '../components/reports/CallsModal';
import { ReceivedCallsModal } from '../components/reports/ReceivedCallsModal';
import { CompanyCallReport } from '../components/reports/CompanyCallReport';
import { useSalesReport, type ReportCallStatus, type SalesReportFilters } from '../hooks/useSalesReport';
import type { SalesReportCountRow, SalesReportResponse } from '../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

type PresetId = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'all' | 'custom';

const PRESETS: Array<{ id: Exclude<PresetId, 'custom'>; label: string }> = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last_3_months', label: 'Last 3 months' },
  { id: 'this_year', label: 'This year' },
  { id: 'all', label: 'All time' },
];

function presetRange(id: Exclude<PresetId, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (id) {
    case 'this_month':
      return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) };
    case 'last_month':
      return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
    case 'last_3_months':
      return { from: ymd(new Date(y, m - 2, 1)), to: ymd(new Date(y, m + 1, 0)) };
    case 'this_year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    default:
      return { from: '', to: '' };
  }
}

const STAGE_TONE: Record<string, { bar: string; dot: string }> = {
  New: { bar: 'bg-blue-500', dot: 'bg-blue-500' },
  Contacted: { bar: 'bg-sky-500', dot: 'bg-sky-500' },
  Qualified: { bar: 'bg-violet-500', dot: 'bg-violet-500' },
  'On Hold': { bar: 'bg-amber-500', dot: 'bg-amber-500' },
  Converted: { bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  Lost: { bar: 'bg-rose-500', dot: 'bg-rose-500' },
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

const Panel: React.FC<{ title: string; hint?: string; icon: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, hint, icon, children, className = '' }) => (
  <section className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-slate-900">{title}</h2>
          {hint && <p className="text-xs text-slate-500">{hint}</p>}
        </div>
      </div>
    </div>
    {children}
  </section>
);

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-100">
      <Inbox className="h-5 w-5" />
    </span>
    <p className="text-sm text-slate-500">{text}</p>
  </div>
);

const RateBar: React.FC<{ value: number }> = ({ value }) => (
  <div className="flex items-center gap-2.5">
    <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100 sm:w-28">
      <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600" style={{ width: `${Math.min(100, value)}%` }} />
    </div>
    <span className="w-11 text-xs font-bold text-slate-700">{value}%</span>
  </div>
);

/** A table of groups (source, person or service) with how many became clients. */
const GroupTable: React.FC<{ rows: SalesReportCountRow[]; firstHeader: string; leading?: (r: SalesReportCountRow) => React.ReactNode; empty: string }> = ({ rows, firstHeader, leading, empty }) => {
  if (rows.length === 0) return <Empty text={empty} />;
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full min-w-[420px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
            <th className="py-2 pr-3">{firstHeader}</th>
            <th className="px-3 py-2 text-right">Leads</th>
            <th className="px-3 py-2 text-right">Won</th>
            <th className="px-3 py-2 text-right">Lost</th>
            <th className="py-2 pl-3">Conversion</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.name} className="transition-colors hover:bg-blue-50/30">
              <td className="py-2.5 pr-3 font-medium text-slate-800">
                <span className="flex items-center gap-2.5">
                  {leading?.(r)}
                  <span className="truncate">{r.name}</span>
                </span>
              </td>
              <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{r.total}</td>
              <td className="px-3 py-2.5 text-right font-semibold text-emerald-600">{r.converted}</td>
              <td className="px-3 py-2.5 text-right font-semibold text-rose-600">{r.lost}</td>
              <td className="py-2.5 pl-3">
                <RateBar value={r.conversion_rate} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

function fmtYmd(ymd: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}
function fmtFilenameYmd(ymd: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ymd;
}

function downloadCsv(report: SalesReportResponse, salesUser: string, campaign: string) {
  const q = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [];
  const add = (...cells: Array<string | number | null>) => lines.push(cells.map(q).join(','));
  add('Sales Report', `${report.period.from ? fmtYmd(report.period.from) : 'Start'} to ${report.period.to ? fmtYmd(report.period.to) : 'Today'}`);
  add('Sales User', salesUser);
  add('Campaign', campaign);
  lines.push('');
  add('Calling Performance', 'Count');
  add('Total Calls Made (Received + Not Received)', report.calls.total);
  add('Calls Received', report.calls.received);
  add('Calls Not Received', report.calls.not_received);
  add('Calls Without Status (Not Counted)', report.calls.without_status ?? 0);
  lines.push('');
  add('Received Call Outcome', 'Calls');
  report.received_outcomes.forEach((o) => add(o.outcome, o.count));
  add('Total Received Calls', report.calls.received);
  lines.push('');
  add('Pipeline & Database Totals', 'Value');
  add('Total Companies in Database', report.totals.companies);
  add('Companies Added in Period', report.totals.companies_in_period);
  add('Total Leads', report.totals.leads);
  add('Open Leads', report.totals.open);
  add('Converted (Won)', report.totals.converted);
  add('Lost Leads', report.totals.lost);
  add('On Hold Leads', report.totals.on_hold);
  add('Conversion Rate', `${report.totals.conversion_rate}%`);
  add('Average Days to Convert', report.totals.avg_days_to_convert === null ? '—' : `${report.totals.avg_days_to_convert} days`);
  add('Overdue Follow-ups (Current)', report.totals.overdue_follow_ups);
  add('Leads with No Recent Contact (7+ Days)', report.totals.leads_no_recent_contact ?? 0);
  lines.push('');
  add('Pipeline Stage', 'Leads', 'Share');
  report.by_stage.forEach((s) => add(s.stage, s.count, report.totals.leads ? `${Math.round((s.count / report.totals.leads) * 100)}%` : '0%'));
  const groups: Array<[string, SalesReportCountRow[]]> = [
    ['Lead Source', report.by_source],
    ['Lead By (Person)', report.by_user],
    ['Service Fit', report.by_service_fit],
  ];
  groups.forEach(([title, rows]) => {
    lines.push('');
    add(title, 'Leads', 'Won', 'Lost', 'Conversion Rate');
    rows.forEach((r) => add(r.name, r.total, r.converted, r.lost, `${r.conversion_rate}%`));
  });
  lines.push('');
  add('Lost Reason', 'Leads', 'Share');
  if (report.lost_reasons.length === 0) {
    add('No lost leads in this period', 0, '0%');
  } else {
    report.lost_reasons.forEach((r) => add(r.reason, r.count, `${r.percent}%`));
  }
  lines.push('');
  add('Month', 'Leads Added', 'Won');
  report.trend.forEach((t) => add(t.label, t.created, t.converted));

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sales-report-${report.period.from ? fmtFilenameYmd(report.period.from) : 'all'}-${report.period.to ? fmtFilenameYmd(report.period.to) : 'today'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SalesReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAdmin, canExport, isLoading: isRightsLoading } = useSalesRights();
  const exportHint = canExport || isRightsLoading ? undefined : 'You do not have the Export right. Please ask the Admin.';
  const [preset, setPreset] = useState<PresetId>('this_year');
  const [range, setRange] = useState(() => presetRange('this_year'));
  const [leadBy, setLeadBy] = useState('all');

  const [campaignId, setCampaignId] = useState('all');
  const [openOutcome, setOpenOutcome] = useState<string | null>(null);
  const [openCalls, setOpenCalls] = useState<ReportCallStatus | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const qs = new URLSearchParams();
      if (range.from) qs.set('from', range.from);
      if (range.to) qs.set('to', range.to);
      if (isAdmin && leadBy !== 'all') qs.set('lead_by', leadBy);
      if (campaignId !== 'all') qs.set('campaign_id', campaignId);
      const q = qs.toString();
      await downloadSalesFile(`/api/v1/sales/reports/summary/export${q ? `?${q}` : ''}`);
    } finally {
      setExportingExcel(false);
    }
  };

  const filters: SalesReportFilters = { from: range.from, to: range.to, leadBy, campaignId };
  const { data: report, isLoading, isError, isFetching, refetch } = useSalesReport(filters, isAdmin);
  const { data: employees = [] } = useEmployeeOptionsQuery();
  // The server gives the Admin every campaign, and a Sales User only the ones they have companies in.
  const { data: campaignList } = useCampaignList({ limit: 100 });
  const campaignOptions = (campaignList?.items ?? []).map((c) => ({ value: String(c.campaign_id), label: c.name }));
  const userOptions = [{ value: 'me', label: 'Only me' }, ...employees.map((emp: { emp_id: number; name: string }) => ({ value: String(emp.emp_id), label: emp.name }))];
  const salesUserName = isAdmin ? (userOptions.find((o) => o.value === leadBy)?.label ?? 'All Users') : 'Only me';
  const campaignName = campaignOptions.find((o) => o.value === campaignId)?.label ?? 'All Campaigns';

  const choosePreset = (id: Exclude<PresetId, 'custom'>) => {
    setPreset(id);
    setRange(presetRange(id));
  };
  const setDate = (key: 'from' | 'to', value: string) => {
    setPreset('custom');
    setRange((r) => ({ ...r, [key]: value }));
  };

  const t = report?.totals;
  const calls = report?.calls;
  const callsWithoutStatus = calls?.without_status ?? 0;
  const noRecentContact = t?.leads_no_recent_contact ?? 0;
  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** The leads a card counts: the same sales user, and the same period unless the card looks at today. */
  const leadsLink = (params: Record<string, string>, inPeriod = true) => {
    const q = new URLSearchParams({ ...params, from: 'reports' });
    if (isAdmin && leadBy !== 'all') q.set('lead_by', leadBy);
    if (inPeriod && range.from) q.set('added_from', range.from);
    if (inPeriod && range.to) q.set('added_to', range.to);
    return `/sales/leads?${q.toString()}`;
  };
  const stageMax = Math.max(1, ...(report?.by_stage.map((s) => s.count) ?? [1]));
  const trendMax = Math.max(1, ...(report?.trend.flatMap((m) => [m.created, m.converted]) ?? [1]));
  const periodText = report ? `${report.period.from ?? 'the beginning'} to ${report.period.to ?? 'today'}` : '';

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25">
            <BarChart3 className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">Sales Reports</h1>
            <p className="mt-0.5 text-sm text-slate-500">{isAdmin ? 'Pipeline, conversion and team performance for every lead.' : 'Pipeline and conversion for your leads.'}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={!report || exportingExcel || !canExport}
            title={exportHint}
            onClick={handleExportExcel}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-[13px] font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exportingExcel ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
            Export Excel
          </button>
          <button
            type="button"
            disabled={!report || !canExport}
            title={exportHint}
            onClick={() => report && downloadCsv(report, salesUserName, campaignName)}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div role="tablist" aria-label="Period" className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={preset === p.id}
                onClick={() => choosePreset(p.id)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-2 text-[13px] font-semibold transition ${preset === p.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className={`mt-4 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 ${isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          <Field label="From">
            <input type="date" value={range.from} max={range.to || undefined} onChange={(e) => setDate('from', e.target.value)} className={inputCls} />
          </Field>
          <Field label="To">
            <input type="date" value={range.to} min={range.from || undefined} onChange={(e) => setDate('to', e.target.value)} className={inputCls} />
          </Field>
          {isAdmin && (
            <Field label="Sales User">
              <SearchableSelect
                ariaLabel="Sales User"
                value={leadBy === 'all' ? '' : leadBy}
                onChange={(v) => setLeadBy(v || 'all')}
                placeholder="All Users"
                options={userOptions}
              />
            </Field>
          )}
          <Field label="Campaign">
            <SearchableSelect
              ariaLabel="Campaign"
              value={campaignId === 'all' ? '' : campaignId}
              onChange={(v) => setCampaignId(v || 'all')}
              placeholder="All Campaigns"
              options={campaignOptions}
            />
          </Field>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          The figures count the leads <b className="font-semibold text-slate-500">added</b> in this period{report ? ` (${periodText})` : ''}. The trend always shows six months.
          {campaignId !== 'all' && ' A campaign includes all leads of the companies added to it.'}
        </p>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-24">
          <Spinner className="h-7 w-7 text-blue-600" />
          <p className="text-sm font-medium text-slate-500">Building the report...</p>
        </div>
      ) : isError || !report || !t || !calls ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-500 ring-1 ring-rose-100">
            <AlertTriangle className="h-7 w-7" />
          </span>
          <p className="text-base font-semibold text-slate-800">Could not load the report</p>
          <button type="button" onClick={() => refetch()} className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">
            Try again
          </button>
        </div>
      ) : (
        <div className={`space-y-5 transition-opacity ${isFetching ? 'opacity-70' : ''}`}>
          <section aria-label="Calling performance">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
              <StatCard onClick={() => scrollToSection('company-call-report')} label="Total calls made" value={calls.total} hint={callsWithoutStatus > 0 ? `Received + not received. ${callsWithoutStatus} with no status not counted` : 'Received + not received'} icon={Phone} tone="text-slate-900" tile="bg-blue-50 text-blue-600 ring-blue-100" bar="from-blue-500 to-indigo-500" />
              <StatCard onClick={() => scrollToSection('received-calls-breakdown')} label="Calls received" value={calls.received} hint="Received / connected" icon={PhoneCall} tone="text-emerald-600" tile="bg-emerald-50 text-emerald-600 ring-emerald-100" bar="from-emerald-400 to-teal-400" />
              <StatCard onClick={() => setOpenCalls('not_received')} label="Calls not received" value={calls.not_received} hint="Not received / not connected" icon={PhoneMissed} tone="text-rose-600" tile="bg-rose-50 text-rose-600 ring-rose-100" bar="from-rose-500 to-pink-500" />
            </div>
          </section>

          {/* Totals */}
          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            <StatCard onClick={() => navigate(leadsLink({ status: 'All' }))} label="Leads" value={t.leads} hint={`${t.companies_in_period} companies added in this period`} icon={Layers} tone="text-slate-900" tile="bg-blue-50 text-blue-600 ring-blue-100" bar="from-blue-500 to-indigo-500" />
            <StatCard onClick={() => navigate(leadsLink({ status: 'Open' }))} label="Open leads" value={t.open} hint={`${t.on_hold} on hold`} icon={PauseCircle} tone="text-indigo-600" tile="bg-indigo-50 text-indigo-600 ring-indigo-100" bar="from-indigo-500 to-violet-500" />
            <StatCard onClick={() => navigate(leadsLink({ status: 'Converted' }))} label="Converted" value={t.converted} hint="Won and turned into clients" icon={CheckCircle2} tone="text-emerald-600" tile="bg-emerald-50 text-emerald-600 ring-emerald-100" bar="from-emerald-400 to-teal-400" />
            <StatCard onClick={() => navigate(leadsLink({ status: 'Lost' }))} label="Lost" value={t.lost} hint="With a reason noted" icon={XCircle} tone="text-rose-600" tile="bg-rose-50 text-rose-600 ring-rose-100" bar="from-rose-500 to-pink-500" />
            <StatCard label="Conversion rate" value={`${t.conversion_rate}%`} hint="Converted out of all leads" icon={TrendingUp} tone="text-emerald-600" tile="bg-emerald-50 text-emerald-600 ring-emerald-100" bar="from-emerald-400 to-teal-400" />
            <StatCard label="Avg days to convert" value={t.avg_days_to_convert ?? '—'} unit={t.avg_days_to_convert === null ? undefined : 'days'} hint="From lead added to won" icon={Timer} tone="text-slate-900" tile="bg-slate-50 text-slate-600 ring-slate-100" bar="from-slate-400 to-slate-500" />
            <StatCard onClick={() => navigate('/sales/follow-ups?tab=overdue&from=reports')} label="Overdue follow-ups" value={t.overdue_follow_ups} hint="Right now, not only in this period" icon={AlertTriangle} tone={t.overdue_follow_ups > 0 ? 'text-rose-600' : 'text-slate-900'} tile="bg-amber-50 text-amber-600 ring-amber-100" bar="from-amber-400 to-orange-400" />
            <StatCard onClick={() => navigate('/sales/companies?from=reports')} label="Companies" value={t.companies} hint={campaignId === 'all' ? 'In the database today' : 'In this campaign'} icon={Building2} tone="text-slate-900" tile="bg-blue-50 text-blue-600 ring-blue-100" bar="from-blue-500 to-indigo-500" />
          </div>

          {/* Needs attention panel */}
          <Panel
            title="Needs attention"
            hint="Items requiring follow-up or cleanup. Click any item to open it."
            icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => navigate('/sales/follow-ups?tab=overdue&from=reports')}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.overdue_follow_ups > 0 ? 'bg-rose-100 text-rose-600' : 'bg-slate-100 text-slate-500'}`}>
                    <AlertTriangle className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {t.overdue_follow_ups} overdue {t.overdue_follow_ups === 1 ? 'follow-up' : 'follow-ups'}
                    </p>
                    <p className="text-xs text-slate-500">Past due date right now</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setOpenCalls('without_status')}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${callsWithoutStatus > 0 ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-500'}`}>
                    <Phone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {callsWithoutStatus} {callsWithoutStatus === 1 ? 'call' : 'calls'} without status
                    </p>
                    <p className="text-xs text-slate-500">Missing Received / Not received</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => navigate(leadsLink({ status: 'Open', inactive_days: '7' }, false))}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${noRecentContact > 0 ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'}`}>
                    <Clock className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {noRecentContact} {noRecentContact === 1 ? 'lead' : 'leads'} with no recent contact
                    </p>
                    <p className="text-xs text-slate-500">Open leads quiet for 7+ days</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </div>
          </Panel>

          <div id="received-calls-breakdown">
            <Panel title="Received Calls – Outcome Breakdown" hint="Only received calls. Click a count to see the company-wise records." icon={<PhoneCall className="h-4 w-4" />}>
            {calls.received === 0 ? (
              <Empty text="No received calls for these filters." />
            ) : (
              <table className="w-full table-fixed text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    <th className="w-2/5 py-2 pr-3 sm:w-1/4">Call outcome</th>
                    <th className="px-3 py-2">Share</th>
                    <th className="w-24 py-2 pl-3 text-right">Total calls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.received_outcomes.map((o) => (
                    <tr key={o.outcome}>
                      <td className="py-2 pr-3 font-medium text-slate-800">{o.outcome}</td>
                      <td className="px-3 py-2">
                        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600" style={{ width: `${(o.count / calls.received) * 100}%` }} />
                        </div>
                      </td>
                      <td className="py-2 pl-3 text-right">
                        {o.count > 0 ? (
                          <button type="button" onClick={() => setOpenOutcome(o.outcome)} aria-label={`Show ${o.count} ${o.outcome} calls`} className="cursor-pointer rounded-md px-2 py-0.5 font-bold text-blue-700 underline-offset-2 hover:bg-blue-50 hover:underline">
                            {o.count}
                          </button>
                        ) : (
                          <span className="px-2 font-semibold text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 font-bold text-slate-900">
                    <td className="py-2.5 pr-3" colSpan={2}>Total received calls</td>
                    <td className="py-2.5 pl-3 pr-2 text-right">{calls.received}</td>
                  </tr>
                </tfoot>
              </table>
            )}
            </Panel>
          </div>

          <div id="company-call-report">
            <CompanyCallReport filters={filters} isAdmin={isAdmin} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Pipeline */}
            <Panel title="Pipeline by status" hint="Where the leads are right now" icon={<Layers className="h-4 w-4" />}>
              {t.leads === 0 ? (
                <Empty text="No leads were added in this period." />
              ) : (
                <ul className="space-y-3">
                  {report.by_stage.map((s) => (
                    <li key={s.stage}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <span className={`h-2.5 w-2.5 rounded-full ${STAGE_TONE[s.stage]?.dot ?? 'bg-slate-400'}`} />
                          {s.stage}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {s.count} <span className="text-xs font-medium text-slate-400">({t.leads ? Math.round((s.count / t.leads) * 100) : 0}%)</span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${STAGE_TONE[s.stage]?.bar ?? 'bg-slate-400'} transition-all`} style={{ width: `${(s.count / stageMax) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {/* Trend */}
            <Panel title="Last six months" hint="Leads added and leads won each month" icon={<TrendingUp className="h-4 w-4" />}>
              <div className="mb-3 flex items-center gap-4 text-xs font-medium text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Added
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Won
                </span>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {report.trend.map((m) => (
                  <div key={m.month} className="flex flex-col items-center" title={`${m.label}: ${m.created} added, ${m.converted} won`}>
                    <div className="flex h-36 w-full items-end justify-center gap-1">
                      <div className="flex h-full w-3.5 flex-col justify-end sm:w-5">
                        <span className="mb-1 text-center text-[11px] font-bold text-slate-700">{m.created}</span>
                        <div className="rounded-t-md bg-gradient-to-t from-blue-600 to-blue-400" style={{ height: `${Math.max((m.created / trendMax) * 100, m.created > 0 ? 6 : 2)}%` }} />
                      </div>
                      <div className="flex h-full w-3.5 flex-col justify-end sm:w-5">
                        <span className="mb-1 text-center text-[11px] font-bold text-slate-500">{m.converted}</span>
                        <div className="rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400" style={{ height: `${Math.max((m.converted / trendMax) * 100, m.converted > 0 ? 6 : 2)}%` }} />
                      </div>
                    </div>
                    <span className="mt-2 whitespace-pre-line text-center text-[11px] font-semibold leading-tight text-slate-500">{m.label.replace(' ', '\n')}</span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Lead sources" hint="Where the leads came from, and which sources win" icon={<Layers className="h-4 w-4" />}>
              <GroupTable rows={report.by_source} firstHeader="Source" empty="No leads in this period." />
            </Panel>

            <Panel title="Services asked for" hint="Service Fit on the leads" icon={<Layers className="h-4 w-4" />}>
              <GroupTable rows={report.by_service_fit} firstHeader="Service" empty="No leads in this period." />
            </Panel>

            {isAdmin && (
              <Panel title="By person" hint="Lead By: who owns the leads and how they do" icon={<Users className="h-4 w-4" />}>
                <GroupTable
                  rows={report.by_user}
                  firstHeader="Person"
                  empty="No leads in this period."
                  leading={(r) => <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-600">{initials(r.name)}</span>}
                />
              </Panel>
            )}

            <Panel title="Why leads were lost" hint="Reasons noted when a lead is marked as lost" icon={<XCircle className="h-4 w-4" />}>
              {report.lost_reasons.length === 0 ? (
                <Empty text="No lost leads in this period." />
              ) : (
                <ul className="space-y-3">
                  {report.lost_reasons.map((r) => (
                    <li key={r.reason}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-700">{r.reason}</span>
                        <span className="font-semibold text-slate-900">
                          {r.count} <span className="text-xs font-medium text-slate-400">({r.percent}%)</span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-gradient-to-r from-rose-400 to-rose-600" style={{ width: `${r.percent}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}

      <CallsModal status={openCalls} filters={filters} canChooseUser={isAdmin} onClose={() => setOpenCalls(null)} />
      <ReceivedCallsModal outcome={openOutcome} filters={filters} canChooseUser={isAdmin} onClose={() => setOpenOutcome(null)} />
    </div>
  );
};
