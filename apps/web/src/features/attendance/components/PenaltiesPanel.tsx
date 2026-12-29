import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { parseApiError } from '@/shared/utils/api-error';
import { localToday } from '@/shared/utils/schedule.utils';
import { attendanceAdminApi } from '../api/work-requests.api';
import { useRefreshRequests } from '../hooks/use-work-requests';
import type { PenaltyRow } from '../types/work-requests.types';
import { describeMinutes } from '../utils/attendance-metrics';
import { penaltyRuleText } from '../utils/work-requests';
import { Busy, DoneNote, ErrorNote, Field, ListState, SidePanel, areaCls, cardCls, inputCls, linkBtn, plainBtn, primaryBtn, tdCls, thCls } from './attendance-ui';
import { formatDay } from './regularization-ui';

const dayText = (n: number) => (n === 1 ? '1 day' : `${n} day`);

/** Late-arrival penalties of a month; an administrator can take one back with a reason. */
export const PenaltiesPanel: React.FC = () => {
  const [month, setMonth] = useState(localToday().slice(0, 7));
  const [waive, setWaive] = useState<PenaltyRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useRefreshRequests();
  const q = useQuery({ queryKey: ['attendance_admin', 'penalties', month], queryFn: () => attendanceAdminApi.penalties(month), enabled: /^\d{4}-\d{2}$/.test(month) });
  const run = useMutation({
    mutationFn: () => attendanceAdminApi.runPenalties(month),
    onSuccess: (r) => {
      setNotice(r.added || r.removed ? `${r.added} added, ${r.removed} removed.` : 'Nothing changed: the penalties are up to date.');
      refresh();
    },
  });
  const rows = q.data?.rows ?? [];
  const rule = q.data?.rule;
  const status = (p: PenaltyRow) =>
    p.status === 'waived' ? <span className="text-slate-500" title={p.waive_reason ?? undefined}>Waived{p.waived_by_name ? ` by ${p.waived_by_name}` : ''}</span> : <span className="font-medium text-rose-700">{p.affects_pay ? 'Off the pay' : 'Shown only'}</span>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Field label="Month" htmlFor="pen-month"><input id="pen-month" type="month" max={localToday().slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value)} className={`${inputCls} sm:w-48`} /></Field>
        {rule?.enabled && <button type="button" disabled={run.isPending} onClick={() => run.mutate()} className={primaryBtn}><Busy on={run.isPending} /> Calculate again</button>}
      </div>
      {rule && (
        <p className="text-[13px] text-slate-700">
          {penaltyRuleText(rule)} <Link to="/admin/attendance-settings?section=penalty" className={linkBtn}>Change the rule</Link>
        </p>
      )}
      {notice && <DoneNote onClose={() => setNotice(null)}>{notice}</DoneNote>}
      {run.isError && <ErrorNote>{parseApiError(run.error, 'The penalties could not be calculated.').message}</ErrorNote>}

      <div className={cardCls}>
        {rows.length === 0 ? (
          <ListState loading={q.isLoading} error={q.isError ? parseApiError(q.error, 'The penalties could not be loaded.').message : null} onRetry={() => q.refetch()} empty="No late-arrival penalties in this month." />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full">
                <thead className="border-b border-slate-200 bg-slate-50"><tr>{['Employee', 'Date', 'Late by', 'Penalty', 'Status', ''].map((h) => <th key={h} className={thCls}>{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((p) => (
                    <tr key={p.penalty_id}>
                      <td className={tdCls}><span className="block font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{p.department ?? p.employee_code}</span></td>
                      <td className={`${tdCls} whitespace-nowrap`}>{formatDay(p.work_date).weekday}, {formatDay(p.work_date).date}</td>
                      <td className={`${tdCls} whitespace-nowrap`}>{describeMinutes(p.late_minutes)}</td>
                      <td className={`${tdCls} whitespace-nowrap`}>{dayText(p.days)}</td>
                      <td className={tdCls}>{status(p)}</td>
                      <td className={`${tdCls} text-right`}>{p.status === 'active' && <button type="button" onClick={() => setWaive(p)} className={linkBtn}>Waive</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((p) => (
                <li key={p.penalty_id} className="flex items-start justify-between gap-3 px-4 py-3.5 text-[13px]">
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                    <p className="text-slate-700">{formatDay(p.work_date).weekday}, {formatDay(p.work_date).date}</p>
                    <p className="text-xs text-slate-600">{describeMinutes(p.late_minutes)} late, {dayText(p.days)}</p>
                    <p className="text-xs">{status(p)}</p>
                  </div>
                  {p.status === 'active' && <button type="button" onClick={() => setWaive(p)} className={`${linkBtn} min-h-[36px]`}>Waive</button>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {waive && <WaivePanel row={waive} onClose={() => setWaive(null)} onDone={setNotice} />}
    </div>
  );
};

const WaivePanel: React.FC<{ row: PenaltyRow; onClose: () => void; onDone: (m: string) => void }> = ({ row, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const refresh = useRefreshRequests();
  const save = useMutation({
    mutationFn: () => attendanceAdminApi.waivePenalty(row.penalty_id, reason.trim()),
    onSuccess: () => {
      refresh();
      onDone(`The penalty of ${row.name} on ${formatDay(row.work_date).date} is waived.`);
      onClose();
    },
  });
  return (
    <SidePanel
      title="Waive penalty"
      subtitle={`${row.name} · ${formatDay(row.work_date).date}, ${describeMinutes(row.late_minutes)} late`}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {save.isError && <ErrorNote>{parseApiError(save.error, 'The penalty could not be waived.').message}</ErrorNote>}
          <div className="flex gap-3 sm:justify-end">
            <button type="button" onClick={onClose} className={`${plainBtn} flex-1 sm:flex-none`}>Cancel</button>
            <button type="button" disabled={save.isPending || reason.trim().length < 3} onClick={() => save.mutate()} className={`${primaryBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Waive penalty</button>
          </div>
        </div>
      }
    >
      <Field label="Reason" htmlFor="wv-reason"><textarea id="wv-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={areaCls} /></Field>
    </SidePanel>
  );
};
