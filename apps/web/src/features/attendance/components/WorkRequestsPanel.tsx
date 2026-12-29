import React, { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { Avatar } from '@/shared/ui/Avatar';
import { Pagination } from '@/shared/ui/Pagination';
import { parseApiError } from '@/shared/utils/api-error';
import { workRequestsApi } from '../api/work-requests.api';
import { useOvertimeDays, useRefreshRequests, useRequestPolicy, useWorkRequests } from '../hooks/use-work-requests';
import type { RequestKind, WorkRequest } from '../types/work-requests.types';
import { KIND_LABEL, VIEW_KINDS, detailOf, leftThisMonth, sayMinutes, type RequestView } from '../utils/work-requests';
import { Busy, Choices, DoneNote, ListState, cardCls, inputCls, linkBtn, primaryBtn, tdCls, thCls } from './attendance-ui';
import { StatusPill, formatDay } from './regularization-ui';
import { WorkRequestDetail, dateRange } from './WorkRequestDetail';
import { WorkRequestForm } from './WorkRequestForm';

const STATUSES = ['all', 'pending', 'approved', 'rejected', 'cancelled'] as const;
type Status = (typeof STATUSES)[number];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const EMPTY: Record<Exclude<RequestView, 'regularization'>, string> = {
  place: 'No work from home, remote or on-duty requests yet.',
  partial: 'No partial-day requests yet.',
  overtime: 'No overtime requests yet.',
};

/**
 * Work from home, on duty, partial day and overtime requests. `mode` "mine" lists a person's own ones and can add one,
 * "approve" lists the ones this person decides.
 */
export const WorkRequestsPanel: React.FC<{
  mode: 'mine' | 'approve';
  /** Which kinds belong on this list; approvals show all of them */
  view?: Exclude<RequestView, 'regularization'>;
  employee?: { emp_id: number; name: string } | null;
  canAdd?: boolean;
}> = ({ mode, view, employee, canAdd = true }) => {
  const approve = mode === 'approve';
  const [status, setStatus] = useState<Status>(approve ? 'pending' : 'all');
  const [kind, setKind] = useState<RequestKind | ''>('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [picked, setPicked] = useState<number[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [form, setForm] = useState<{ kind: RequestKind; date?: string } | null>(null);
  const [notice, setNotice] = useState<React.ReactNode>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(t);
  }, [typed]);
  useEffect(() => {
    setPage(1);
    setPicked([]);
  }, [status, kind, search, view, pageSize]);

  const list = useWorkRequests({
    scope: approve || employee ? 'team' : 'me', status: status === 'all' ? undefined : status, kind: kind || undefined, search: approve ? search || undefined : undefined,
  });
  const policy = useRequestPolicy(undefined, !approve && !employee);
  const overtime = useOvertimeDays(!approve && !employee && view === 'overtime');
  const refresh = useRefreshRequests();

  const all = useMemo(
    () => (list.data ?? []).filter((r) => (!view || VIEW_KINDS[view].includes(r.kind)) && (!employee || r.emp_id === employee.emp_id)),
    [list.data, view, employee],
  );
  const last = Math.max(1, Math.ceil(all.length / pageSize));
  const rows = all.slice((Math.min(page, last) - 1) * pageSize, Math.min(page, last) * pageSize);
  const canPick = rows.filter((r) => r.can_decide).map((r) => r.request_id);
  const everyPicked = canPick.length > 0 && canPick.every((id) => picked.includes(id));

  const bulk = useMutation({
    mutationFn: () => workRequestsApi.bulkApprove(picked),
    onSuccess: (res) => {
      const nameOf = (id: number) => all.find((r) => r.request_id === id);
      setNotice(
        <>
          <p className="font-medium">{res.successCount} {res.successCount === 1 ? 'request' : 'requests'} approved{res.failedCount ? `, ${res.failedCount} left out` : ''}.</p>
          {res.failed.map((x) => <p key={x.id} className="mt-1">{nameOf(x.id)?.employee_name ?? x.id}: {x.reason}</p>)}
        </>,
      );
      setPicked([]);
      refresh();
    },
  });

  const left = policy.data && view ? VIEW_KINDS[view].map((k) => ({ k, l: leftThisMonth(k, policy.data!) })).filter((x) => x.l) : [];
  const unclaimed = (overtime.data ?? []).filter((d) => !d.request_status);
  const addKind = view ? VIEW_KINDS[view][0] : 'wfh';
  const boxes = approve && canPick.length > 0;
  const pickBox = (r: WorkRequest) =>
    r.can_decide ? (
      <input
        type="checkbox"
        aria-label={`Select ${r.request_no}`}
        checked={picked.includes(r.request_id)}
        onClick={(e) => e.stopPropagation()}
        onChange={() => setPicked((p) => (p.includes(r.request_id) ? p.filter((x) => x !== r.request_id) : [...p, r.request_id]))}
        className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]"
      />
    ) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Choices label="Request status" value={status} options={STATUSES.map((s) => ({ id: s, label: cap(s) }))} onChange={setStatus} />
        {!approve && canAdd && (
          <button type="button" onClick={() => setForm({ kind: addKind })} className={`${primaryBtn} shrink-0`}>
            <Plus className="h-4 w-4" />
            {view === 'overtime' ? 'Request overtime' : view === 'partial' ? 'Request partial day' : 'New request'}
          </button>
        )}
        {approve && picked.length > 0 && (
          <button type="button" disabled={bulk.isPending} onClick={() => bulk.mutate()} className={`${primaryBtn} shrink-0`}>
            <Busy on={bulk.isPending} /> Approve selected ({picked.length})
          </button>
        )}
      </div>

      {notice && <DoneNote onClose={() => setNotice(null)}>{notice}</DoneNote>}
      {bulk.isError && <p role="alert" className="text-[13px] text-rose-700">{parseApiError(bulk.error, 'The requests could not be approved.').message}</p>}

      {left.length > 0 && (
        <p className="text-[13px] text-slate-600">
          Left this month: {left.map(({ k, l }) => `${KIND_LABEL[k].toLowerCase()} ${l!.left} of ${l!.limit}`).join(', ')}.
        </p>
      )}

      {unclaimed.length > 0 && canAdd && (
        <section aria-label="Overtime not requested yet" className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <h3 className="text-[13px] font-semibold text-slate-900">Overtime you have not requested yet</h3>
          <ul className="mt-1 divide-y divide-amber-200/60">
            {unclaimed.slice(0, 5).map((d) => (
              <li key={d.date} className="flex items-center justify-between gap-3 py-2 text-[13px] text-slate-700">
                <span>{formatDay(d.date).weekday}, {formatDay(d.date).date}: <b className="font-semibold text-slate-900">{sayMinutes(d.overtime_minutes)}</b></span>
                <button type="button" onClick={() => setForm({ kind: 'overtime' })} className={linkBtn}>Request</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={cardCls}>
        {approve && (
          <div className="grid gap-3 border-b border-slate-100 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input aria-label="Search requests" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name or code" className={`${inputCls} pl-9`} />
            </div>
            <select aria-label="Kind of request" value={kind} onChange={(e) => setKind(e.target.value as RequestKind | '')} className={inputCls}>
              <option value="">All kinds</option>
              {(Object.keys(KIND_LABEL) as RequestKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
        )}

        {rows.length === 0 ? (
          <ListState
            loading={list.isLoading}
            error={list.isError ? parseApiError(list.error, 'The requests could not be loaded.').message : null}
            onRetry={() => list.refetch()}
            empty={approve ? (status === 'pending' ? 'Nothing is waiting for your approval.' : 'No requests here.') : status === 'all' && view ? EMPTY[view] : `No ${status} requests.`}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    {boxes && (
                      <th className={`${thCls} w-10`}>
                        <input type="checkbox" aria-label="Select all on this page" checked={everyPicked} onChange={() => setPicked(everyPicked ? [] : canPick)} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" />
                      </th>
                    )}
                    {approve && <th className={thCls}>Employee</th>}
                    <th className={thCls}>Date</th>
                    <th className={thCls}>Request</th>
                    <th className={`${thCls} hidden lg:table-cell`}>Reason</th>
                    <th className={thCls}>Status</th>
                    <th className={thCls}><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.request_id} onClick={() => setOpenId(r.request_id)} className={`cursor-pointer hover:bg-slate-50 ${picked.includes(r.request_id) ? 'bg-[rgb(var(--ac-main-rgb,91_76_248)/0.05)]' : ''}`}>
                      {boxes && <td className={tdCls}>{pickBox(r)}</td>}
                      {approve && (
                        <td className={tdCls}>
                          <span className="flex items-center gap-2.5">
                            <Avatar name={r.employee_name} size={32} />
                            <span className="min-w-0">
                              <span className="block font-medium text-slate-900">{r.employee_name}</span>
                              <span className="block text-xs text-slate-500">{r.department ?? r.employee_code}</span>
                            </span>
                          </span>
                        </td>
                      )}
                      <td className={`${tdCls} whitespace-nowrap text-slate-900`}>{dateRange(r)}</td>
                      <td className={tdCls}>
                        <span className="block font-medium text-slate-900">{KIND_LABEL[r.kind]}</span>
                        <span className="block text-xs text-slate-500">{detailOf(r)}</span>
                      </td>
                      <td className={`${tdCls} hidden max-w-[260px] truncate lg:table-cell`} title={r.reason}>{r.reason}</td>
                      <td className={tdCls}>
                        <StatusPill status={r.status} />
                        {r.pending_with && <span className="mt-1 block whitespace-nowrap text-xs text-slate-500">with {r.pending_with}</span>}
                      </td>
                      <td className={`${tdCls} text-right`}>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(r.request_id); }} className={linkBtn}>{r.can_decide ? 'Review' : 'View'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((r) => (
                <li key={r.request_id} className="flex items-start gap-3 px-4 py-3.5">
                  {boxes && <span className="pt-1">{pickBox(r)}</span>}
                  <button type="button" onClick={() => setOpenId(r.request_id)} className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer">
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{approve ? r.employee_name : KIND_LABEL[r.kind]}</span>
                        <StatusPill status={r.status} />
                      </span>
                      <span className="block text-[13px] text-slate-700">{dateRange(r)}</span>
                      <span className="block text-xs text-slate-500">{approve ? `${KIND_LABEL[r.kind]}: ${detailOf(r)}` : detailOf(r)}</span>
                      {r.pending_with && <span className="block text-xs text-slate-500">With {r.pending_with}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
            {all.length > 10 && <Pagination page={Math.min(page, last)} pageSize={pageSize} total={all.length} onPageChange={setPage} onPageSizeChange={setPageSize} />}
          </>
        )}
      </div>

      {form && <WorkRequestForm kind={form.kind} date={form.date} employee={employee} onClose={() => setForm(null)} onDone={setNotice} />}
      {openId !== null && <WorkRequestDetail id={openId} onClose={() => setOpenId(null)} onDone={setNotice} />}
    </div>
  );
};
