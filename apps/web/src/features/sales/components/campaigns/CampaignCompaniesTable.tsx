import React, { useEffect, useMemo, useState } from 'react';
import { Phone, PhoneCall, Search, Trash2, UserCheck } from 'lucide-react';
import { Pagination } from '../common/Pagination';
import { EmptyState } from '../common/EmptyState';
import { TableSkeleton } from '../common/SkeletonLoader';
import { useDebounce } from '../../hooks/useDebounce';
import { useAssignCompanies, useCampaignCompanies, useRemoveCompanies } from '../../hooks/useCampaigns';
import { parseApiError } from '../../utils/error';
import { CALLING_FILTERS, type CampaignCompany } from '../../types/campaign.types';
import { CallingStatusPill, LoadError, Lozenge, Notice, cardCls, fmtDateTime, inputCls, isDueByToday, linkCls, primaryBtn, secondaryBtn, tdCls, thCls } from './campaign-ui';

const PAGE_SIZE = 20;

interface Props {
  campaignId: number;
  /** Whoever manages the campaign sees every company and can assign or remove; an employee sees only their own. */
  canManage: boolean;
  campaignActive: boolean;
  employees: { emp_id: number; name: string }[];
  /** Pre-set filter, for example "unassigned" when coming from the Assign tab. */
  initialAssigned?: string;
  onLogCall: (c: CampaignCompany) => void;
  /** Opens the company panel. */
  onOpen: (campaignCompanyId: number) => void;
}

export const CampaignCompaniesTable: React.FC<Props> = ({ campaignId, canManage, campaignActive, employees, initialAssigned, onLogCall, onOpen }) => {
  const [search, setSearch] = useState('');
  const [assigned, setAssigned] = useState(initialAssigned ?? '');
  const [calling, setCalling] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [assignTo, setAssignTo] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const q = useDebounce(search.trim(), 300);

  useEffect(() => {
    if (initialAssigned !== undefined) setAssigned(initialAssigned);
  }, [initialAssigned]);

  const { data, isLoading, isError, error, refetch } = useCampaignCompanies(campaignId, {
    q: q || undefined,
    assigned_to: canManage ? assigned || undefined : undefined,
    calling: calling || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const assign = useAssignCompanies(campaignId);
  const remove = useRemoveCompanies(campaignId);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageIds = useMemo(() => items.map((c) => c.campaign_company_id), [items]);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const toggleAll = () => setSelected((s) => (allOnPage ? s.filter((id) => !pageIds.includes(id)) : [...new Set([...s, ...pageIds])]));

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
    setSelected([]);
  };

  const doAssign = () => {
    if (selected.length === 0 || !assignTo) return;
    setMessage(null);
    assign.mutate(
      { mode: 'manual', campaign_company_ids: selected, emp_id: assignTo === 'none' ? null : Number(assignTo) },
      {
        onSuccess: (r) => {
          setMessage({ tone: 'ok', text: `${r.assigned} ${r.assigned === 1 ? 'company' : 'companies'} updated.` });
          setSelected([]);
          setAssignTo('');
        },
        onError: (e) => setMessage({ tone: 'error', text: parseApiError(e).message }),
      },
    );
  };

  const doRemove = () => {
    if (selected.length === 0) return;
    if (!window.confirm(`Take ${selected.length} ${selected.length === 1 ? 'company' : 'companies'} out of this campaign? Companies that were already called or have a meeting stay, to keep their history.`)) return;
    setMessage(null);
    remove.mutate(selected, {
      onSuccess: (r) => {
        setMessage({
          tone: 'ok',
          text: `${r.removed} removed.${r.kept > 0 ? ` ${r.kept} stayed because they have calls or meetings.` : ''}`,
        });
        setSelected([]);
      },
      onError: (e) => setMessage({ tone: 'error', text: parseApiError(e).message }),
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B778C]" />
          <input
            className={`${inputCls} !pl-8`}
            placeholder="Search company, code or phone"
            aria-label="Search companies"
            value={search}
            onChange={(e) => reset(() => setSearch(e.target.value))}
          />
        </div>
        {canManage && (
          <select className={`${inputCls} sm:!w-52`} aria-label="Assigned to" value={assigned} onChange={(e) => reset(() => setAssigned(e.target.value))}>
            <option value="">All employees</option>
            <option value="unassigned">Not assigned</option>
            {employees.map((e) => (
              <option key={e.emp_id} value={e.emp_id}>
                {e.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] sm:flex-wrap" role="group" aria-label="Calling status">
        {[{ key: '', label: 'All' }, ...CALLING_FILTERS].map((f) => (
          <button
            key={f.key || 'all'}
            type="button"
            aria-pressed={calling === f.key}
            onClick={() => reset(() => setCalling(f.key))}
            className={`h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-[3px] px-2.5 text-xs font-semibold transition-colors sm:h-7 ${
              calling === f.key ? 'bg-[#253858] text-white' : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {canManage && selected.length > 0 && (
        <div className="flex flex-col gap-2 rounded-[3px] border border-blue-200 bg-blue-50/60 p-3 sm:flex-row sm:items-center">
          <span className="text-sm font-semibold text-blue-900">{selected.length} selected</span>
          <select className={`${inputCls} sm:!w-56`} aria-label="Assign selected to" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
            <option value="">Assign to…</option>
            {employees.map((e) => (
              <option key={e.emp_id} value={e.emp_id}>
                {e.name}
              </option>
            ))}
            <option value="none">Not assigned (take back)</option>
          </select>
          <button type="button" className={secondaryBtn} onClick={doAssign} disabled={!assignTo || assign.isPending}>
            <UserCheck className="h-4 w-4" /> Assign
          </button>
          <button type="button" className={`${secondaryBtn} text-rose-600`} onClick={doRemove} disabled={remove.isPending}>
            <Trash2 className="h-4 w-4" /> Remove
          </button>
          <button type="button" className="text-sm text-[#5E6C84] underline sm:ml-auto" onClick={() => setSelected([])}>
            Clear
          </button>
        </div>
      )}

      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {isLoading ? (
        <TableSkeleton rows={8} columns={6} />
      ) : isError ? (
        <LoadError error={error} onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={PhoneCall}
          title={canManage ? 'No companies here' : 'No companies to call'}
          description={
            q || calling || assigned
              ? 'No company matches these filters.'
              : canManage
                ? 'Open the "Add companies" tab to pick companies from the Company Database.'
                : 'Nothing has been assigned to you in this campaign yet.'
          }
        />
      ) : (
        <div className={cardCls}>
          {/* Phones: one card per company */}
          <ul className="divide-y divide-[#EBECF0] md:hidden">
            {items.map((c) => (
              <li key={c.campaign_company_id} className="flex gap-1 p-3">
                {canManage && <Tick c={c} checked={selected.includes(c.campaign_company_id)} onChange={toggle} />}
                <div className="min-w-0 flex-1">
                  <button type="button" className="block w-full cursor-pointer text-left" onClick={() => onOpen(c.campaign_company_id)}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold text-[#172B4D]">{c.company_name}</span>
                      <span className="shrink-0"><CallingStatusPill status={c.calling_status} /></span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[#5E6C84]">{[c.contact_person, c.city, `${c.call_attempts} ${c.call_attempts === 1 ? 'call' : 'calls'}`].filter(Boolean).join(' · ')}</span>
                    {canManage && <span className={`mt-0.5 block text-xs ${c.assigned_to_name ? 'text-[#5E6C84]' : 'font-semibold text-[#974F0C]'}`}>{c.assigned_to_name ?? 'Not assigned'}</span>}
                    {c.next_follow_up_on && <span className={`mt-0.5 block text-xs ${dueCls(c)}`}>Follow-up {fmtDateTime(c.next_follow_up_on)}</span>}
                    {c.meeting_scheduled && <span className="mt-1 block"><Lozenge status="Meeting" tone="purple" /></span>}
                  </button>
                  {(c.mobile || c.assigned_to !== null) && (
                    <div className="mt-2 flex gap-2">
                      {c.mobile && <a href={`tel:${c.mobile}`} className={`${secondaryBtn} flex-1`}><Phone className="h-4 w-4" /> Call</a>}
                      {c.assigned_to !== null && <LogCall c={c} active={campaignActive} onLogCall={onLogCall} className="flex-1" />}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead>
                <tr>
                  {canManage && (
                    <th className={`${thCls} w-10`}>
                      <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={toggleAll} className="h-4 w-4 cursor-pointer" />
                    </th>
                  )}
                  <th className={thCls}>Company</th>
                  <th className={`${thCls} hidden lg:table-cell`}>City</th>
                  <th className={thCls}>Phone</th>
                  {canManage && <th className={thCls}>Assigned to</th>}
                  <th className={thCls}>Status</th>
                  <th className={`${thCls} hidden lg:table-cell`}>Calls</th>
                  <th className={`${thCls} hidden lg:table-cell`}>Next follow-up</th>
                  <th className={thCls}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBECF0]">
                {items.map((c) => (
                  <tr key={c.campaign_company_id} className="cursor-pointer hover:bg-[#F4F5F7]" onClick={(e) => !(e.target as HTMLElement).closest('button, a, input, label') && onOpen(c.campaign_company_id)}>
                    {canManage && <td className={tdCls}><Tick c={c} checked={selected.includes(c.campaign_company_id)} onChange={toggle} /></td>}
                    <td className={tdCls}>
                      <button type="button" className={`${linkCls} cursor-pointer text-left`} onClick={() => onOpen(c.campaign_company_id)}>{c.company_name}</button>
                      <p className="text-xs text-[#5E6C84]">{[c.company_code, c.contact_person].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className={`${tdCls} hidden lg:table-cell`}>{c.city ?? '-'}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{c.mobile ? <a href={`tel:${c.mobile}`} className="hover:underline">{c.mobile}</a> : '-'}</td>
                    {canManage && <td className={tdCls}>{c.assigned_to_name ?? <span className="text-[#974F0C]">Not assigned</span>}</td>}
                    <td className={tdCls}>
                      <span className="flex flex-wrap gap-1">
                        <CallingStatusPill status={c.calling_status} />
                        {c.meeting_scheduled && <Lozenge status="Meeting" tone="purple" />}
                      </span>
                    </td>
                    <td className={`${tdCls} hidden lg:table-cell`}>{c.call_attempts}</td>
                    <td className={`${tdCls} hidden whitespace-nowrap lg:table-cell ${dueCls(c)}`}>{fmtDateTime(c.next_follow_up_on)}</td>
                    <td className={`${tdCls} text-right`}>{c.assigned_to !== null && <LogCall c={c} active={campaignActive} onLogCall={onLogCall} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination currentPage={page} totalPages={totalPages} totalItems={total} pageSize={PAGE_SIZE} onPageChange={(p) => setPage(p)} />
        </div>
      )}
    </div>
  );
};

const dueCls = (c: CampaignCompany) => (isDueByToday(c.next_follow_up_on) ? 'font-semibold !text-[#BF2600]' : 'text-[#5E6C84]');

const Tick: React.FC<{ c: CampaignCompany; checked: boolean; onChange: (id: number) => void }> = ({ c, checked, onChange }) => (
  <label className="flex cursor-pointer items-start max-md:-ml-2 max-md:h-11 max-md:w-9 max-md:justify-center max-md:pt-0.5">
    <input type="checkbox" aria-label={`Select ${c.company_name}`} checked={checked} onChange={() => onChange(c.campaign_company_id)} className="h-4 w-4 cursor-pointer" />
  </label>
);

const LogCall: React.FC<{ c: CampaignCompany; active: boolean; onLogCall: (c: CampaignCompany) => void; className?: string }> = ({ c, active, onLogCall, className = '' }) => (
  <button type="button" className={`${primaryBtn} ${className}`} onClick={() => onLogCall(c)} disabled={!active} title={active ? 'Log a call' : 'The campaign is not active'}>
    <PhoneCall className="h-4 w-4" /> Log call
  </button>
);
