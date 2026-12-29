import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Clock, Minus, X } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import { workRequestsApi } from '../api/work-requests.api';
import { useRefreshRequests, useWorkRequest } from '../hooks/use-work-requests';
import type { WorkRequest, WorkRequestStep } from '../types/work-requests.types';
import { KIND_LABEL, detailOf, requestDecided } from '../utils/work-requests';
import { Busy, ErrorNote, Field, ListState, SidePanel, areaCls, dangerBtn, plainBtn, primaryBtn } from './attendance-ui';
import { StatusPill, formatDay } from './regularization-ui';

const STEP: Record<WorkRequestStep['action'], { icon: React.ElementType; dot: string; text: string }> = {
  approved: { icon: Check, dot: 'bg-emerald-100 text-emerald-700', text: 'Approved' },
  rejected: { icon: X, dot: 'bg-rose-100 text-rose-700', text: 'Rejected' },
  pending: { icon: Clock, dot: 'bg-amber-100 text-amber-700', text: 'Waiting' },
  cancelled: { icon: Minus, dot: 'bg-slate-100 text-slate-500', text: 'Not needed' },
};
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });

export const dateRange = (r: Pick<WorkRequest, 'from_date' | 'to_date'>) => {
  const a = formatDay(r.from_date);
  return r.from_date === r.to_date ? `${a.weekday}, ${a.date}` : `${a.date} – ${formatDay(r.to_date).date}`;
};

/** One request with its approval steps, and the buttons for whoever may act on it now. */
export const WorkRequestDetail: React.FC<{ id: number; onClose: () => void; onDone: (message: string) => void }> = ({ id, onClose, onDone }) => {
  const { data: r, isLoading, error, refetch } = useWorkRequest(id);
  const refresh = useRefreshRequests();
  const [comment, setComment] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [askCancel, setAskCancel] = useState(false);

  const act = useMutation({
    mutationFn: (what: 'approve' | 'reject' | 'cancel') =>
      what === 'approve' ? workRequestsApi.approve(id, comment.trim() || undefined) : what === 'reject' ? workRequestsApi.reject(id, comment.trim()) : workRequestsApi.cancel(id),
    onSuccess: (done, what) => {
      refresh();
      onDone(what === 'cancel' ? `${done.request_no} is cancelled.` : requestDecided(done));
      onClose();
    },
    onError: (err) => {
      setProblem(parseApiError(err, 'That did not work. Please try again.').message);
      void refetch();
    },
  });
  const run = (what: 'approve' | 'reject' | 'cancel') => {
    if (what === 'reject' && comment.trim().length < 3) return setProblem('Write why you are rejecting it, so the employee knows.');
    setProblem(null);
    act.mutate(what);
  };
  const busy = (what: string) => <Busy on={act.isPending && act.variables === what} />;

  return (
    <SidePanel
      title={r ? KIND_LABEL[r.kind] : 'Request'}
      subtitle={r && [r.employee_name, r.department, r.request_no].filter(Boolean).join(' · ')}
      onClose={onClose}
      footer={
        r && (problem || r.can_decide || r.can_cancel) ? (
          <div className="space-y-3">
            {problem && <ErrorNote>{problem}</ErrorNote>}
            <div className="flex flex-wrap items-center gap-3 sm:justify-end">
              {r.can_decide ? (
                <>
                  <button type="button" disabled={act.isPending} onClick={() => run('reject')} className={`${dangerBtn} flex-1 sm:flex-none`}>{busy('reject')} Reject</button>
                  <button type="button" disabled={act.isPending} onClick={() => run('approve')} className={`${primaryBtn} flex-1 sm:flex-none`}>{busy('approve')} Approve</button>
                </>
              ) : r.can_cancel && askCancel ? (
                <>
                  <span className="w-full text-[13px] text-slate-700 sm:w-auto">Cancel this request?</span>
                  <button type="button" onClick={() => setAskCancel(false)} className={`${plainBtn} flex-1 sm:flex-none`}>Keep it</button>
                  <button type="button" disabled={act.isPending} onClick={() => run('cancel')} className={`${dangerBtn} flex-1 sm:flex-none`}>{busy('cancel')} Yes, cancel</button>
                </>
              ) : r.can_cancel ? (
                <button type="button" onClick={() => setAskCancel(true)} className={`${dangerBtn} w-full sm:w-auto`}>Cancel request</button>
              ) : null}
            </div>
          </div>
        ) : undefined
      }
    >
      {!r ? (
        <ListState loading={isLoading} error={error ? parseApiError(error, 'The request could not be loaded.').message : null} onRetry={() => refetch()} empty="" />
      ) : (
        <div className="space-y-6 text-[13px]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-slate-900">{dateRange(r)}</p>
              <p className="mt-0.5 text-slate-600">{detailOf(r)}</p>
            </div>
            <StatusPill status={r.status} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Reason</p>
            <p className="mt-0.5 whitespace-pre-line break-words text-slate-800">{r.reason}</p>
          </div>
          {r.decision_note && (
            <div>
              <p className="text-xs text-slate-500">Note on the decision</p>
              <p className="mt-0.5 break-words text-slate-800">{r.decision_note}</p>
            </div>
          )}
          <section>
            <h3 className="mb-3 text-xs font-semibold text-slate-600">Approval</h3>
            <ol className="relative ml-3 space-y-4 border-l border-slate-200 pl-6">
              <li className="relative">
                <span className="absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-4 ring-white"><Check className="h-3 w-3" /></span>
                <p className="font-medium text-slate-800">Requested</p>
                <p className="text-xs text-slate-500">{when(r.created_at)}</p>
              </li>
              {r.steps.map((s) => {
                const Icon = STEP[s.action].icon;
                return (
                  <li key={s.level} className="relative">
                    <span className={`absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${STEP[s.action].dot}`}><Icon className="h-3 w-3" /></span>
                    <p className="font-medium text-slate-800">{s.level_name}{s.approver_name && <span className="font-normal text-slate-600"> · {s.approver_name}</span>}</p>
                    <p className="text-xs text-slate-500">{STEP[s.action].text}{s.action !== 'cancelled' && s.action_at && `, ${when(s.action_at)}`}</p>
                    {s.comment && <p className="mt-1 break-words rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{s.comment}</p>}
                  </li>
                );
              })}
            </ol>
          </section>
          {r.can_decide && (
            <Field label="Comment (needed to reject)" htmlFor="wr-comment">
              <textarea id="wr-comment" rows={2} maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} className={areaCls} />
            </Field>
          )}
        </div>
      )}
    </SidePanel>
  );
};
