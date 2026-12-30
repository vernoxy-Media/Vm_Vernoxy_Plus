import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Check, Clock, Minus, Paperclip, X } from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { parseApiError } from '@/shared/utils/api-error';
import { approveRegularizationRequest, cancelRegularizationRequest, fetchRegularizationDetail, fetchRegularizationProof, rejectRegularizationRequest } from '../api/attendance.api';
import { useRefreshAttendance } from '../hooks/use-attendance';
import { isoToDate, isoToLabel } from '../utils/regularization-form';
import type { AttendanceApprovalHistoryItem, AttendanceRegularization } from '../types/attendance.types';
import { StatusPill, decisionMessage, formatDay } from './regularization-ui';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

interface RegularizationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  regularization: AttendanceRegularization | null;
}

const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : null;

const STEP: Record<AttendanceApprovalHistoryItem['action'], { icon: React.ElementType; dot: string; text: string }> = {
  approved: { icon: Check, dot: 'bg-emerald-100 text-emerald-700', text: 'Approved' },
  rejected: { icon: X, dot: 'bg-rose-100 text-rose-700', text: 'Rejected' },
  pending: { icon: Clock, dot: 'bg-amber-100 text-amber-700', text: 'Waiting' },
  cancelled: { icon: Minus, dot: 'bg-slate-100 text-slate-500', text: 'Not needed' },
};

/** One request: recorded against requested times, the approval steps, and the buttons for whoever may act on it now. */
export const RegularizationDetailModal: React.FC<RegularizationDetailModalProps> = ({ isOpen, onClose, onSuccess, regularization }) => {
  const { user } = useAuth();
  const refresh = useRefreshAttendance();
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'reject' | 'cancel' | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  // The lists leave the approval steps out, and the request may have moved on since the list was loaded
  const detail = useQuery({
    queryKey: ['attendance_regularization', regularization?.correctionId],
    queryFn: () => fetchRegularizationDetail(regularization!.correctionId),
    enabled: isOpen && Boolean(regularization),
    staleTime: 0,
    gcTime: 0,
  });
  const r = regularization ? { ...regularization, ...detail.data } : null;

  useEffect(() => {
    setComment('');
    setError(null);
    setAskCancel(false);
  }, [r?.correctionId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !r) return null;

  const day = formatDay(r.workDate);
  const canDecide = Boolean(r.canDecide);
  const canCancel = r.status === 'pending' && r.empId === user?.emp_id;

  const act = async (kind: 'approve' | 'reject' | 'cancel') => {
    if (kind === 'reject' && comment.trim().length < 3) {
      setError('Write why you are rejecting it, so the employee knows what to fix.');
      return;
    }
    setError(null);
    setBusy(kind);
    try {
      const done =
        kind === 'approve'
          ? await approveRegularizationRequest(r.correctionId, comment.trim() || undefined)
          : kind === 'reject'
            ? await rejectRegularizationRequest(r.correctionId, comment.trim())
            : await cancelRegularizationRequest(r.correctionId);
      refresh();
      onSuccess(kind === 'cancel' ? `${r.requestId} is cancelled.` : decisionMessage(done));
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'That did not work. Please try again.').message);
    } finally {
      setBusy(null);
    }
  };

  const openProof = async () => {
    setError(null);
    // Opened before the download starts, or the browser blocks it as a pop-up
    const tab = window.open('', '_blank');
    try {
      const link = URL.createObjectURL(await fetchRegularizationProof(r.attachmentUrl!));
      if (tab) tab.location.href = link;
      window.setTimeout(() => URL.revokeObjectURL(link), 60_000);
    } catch (err) {
      tab?.close();
      setError(parseApiError(err, 'The file could not be opened.').message);
    }
  };

  const change = (name: string, recorded?: string | null, requested?: string | null) => {
    const had = isoToLabel(recorded);
    const asks = isoToLabel(requested);
    const later = requested && isoToDate(requested) > r.workDate.slice(0, 10);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px]">
        <span className="w-20 shrink-0 text-slate-500">{name}</span>
        <span className={`tabular-nums ${had ? 'text-slate-600' : 'text-rose-600'}`}>{had ?? 'Not recorded'}</span>
        {asks ? (
          <>
            <ArrowRight aria-label="changes to" className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold tabular-nums text-slate-900">
              {asks}
              {later && <span className="ml-1 text-xs font-normal text-slate-500">next day</span>}
            </span>
          </>
        ) : (
          <span className="text-xs text-slate-400">no change</span>
        )}
      </div>
    );
  };

  const steps = r.approvals ?? [];

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Request ${r.requestId}`} className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={() => !busy && onClose()} />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                {day.weekday}, {day.date}
              </h2>
              <StatusPill status={r.status} />
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {[r.employeeName, r.departmentName, r.requestId].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <section>
            <h3 className="mb-2 text-xs font-semibold text-slate-600">{r.requestType}</h3>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {change('Check-in', r.currentCheckInAt, r.requestedCheckInAt)}
              {change('Check-out', r.currentCheckOutAt, r.requestedCheckOutAt)}
            </div>
          </section>

          <dl className="space-y-3 text-[13px]">
            <div>
              <dt className="text-xs text-slate-500">Reason</dt>
              <dd className="mt-0.5 text-slate-800">{r.reason}</dd>
            </div>
            {r.remarks && r.remarks !== r.reason && (
              <div>
                <dt className="text-xs text-slate-500">Note</dt>
                <dd className="mt-0.5 whitespace-pre-line break-words text-slate-800">{r.remarks}</dd>
              </div>
            )}
            {r.attachmentName && (
              <div>
                <dt className="text-xs text-slate-500">Proof</dt>
                <dd className="mt-0.5">
                  {r.attachmentUrl?.startsWith('/api/v1/attachments/') ? (
                    <button type="button" onClick={openProof} className="inline-flex max-w-full items-center gap-1.5 py-1 font-medium text-[color:var(--ac-main,#5B4CF8)] hover:underline cursor-pointer">
                      <Paperclip className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{r.attachmentName}</span>
                    </button>
                  ) : (
                    // Requests from before the file itself was saved have only its name
                    <span className="text-slate-600">{r.attachmentName} (file not saved)</span>
                  )}
                </dd>
              </div>
            )}
          </dl>

          <section>
            <h3 className="mb-3 text-xs font-semibold text-slate-600">Approval</h3>
            <ol className="relative ml-3 space-y-4 border-l border-slate-200 pl-6 text-[13px]">
              <li className="relative">
                <span className="absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-4 ring-white"><Check className="h-3 w-3" /></span>
                <p className="font-medium text-slate-800">Requested</p>
                <p className="text-xs text-slate-500">{when(r.createdAt)}</p>
              </li>
              {steps.map((s) => {
                const look = STEP[s.action] ?? STEP.pending;
                const Icon = look.icon;
                return (
                  <li key={s.approvalId} className="relative">
                    <span className={`absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${look.dot}`}><Icon className="h-3 w-3" /></span>
                    <p className="font-medium text-slate-800">
                      {s.levelName}
                      {s.approverName && <span className="font-normal text-slate-600"> · {s.approverName}</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {look.text}
                      {s.action !== 'cancelled' && s.actionDate && `, ${when(s.actionDate)}`}
                    </p>
                    {s.comment && <p className="mt-1 break-words rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{s.comment}</p>}
                  </li>
                );
              })}
            </ol>
            {detail.isLoading && <p className="mt-3 text-xs text-slate-500"><LoadingText>Loading the approval steps…</LoadingText></p>}
            {detail.isError && <p className="mt-3 text-xs text-rose-600">The approval steps could not be loaded.</p>}
          </section>

          {canDecide && (
            <div>
              <label htmlFor="reg-comment" className="mb-1.5 block text-xs font-semibold text-slate-600">Comment (needed to reject)</label>
              <textarea
                id="reg-comment"
                rows={2}
                maxLength={250}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2.5 text-[13px] text-slate-800 focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--ac-main-rgb,91_76_248)/0.15)]"
              />
            </div>
          )}
        </div>

        {(error || canDecide || canCancel) && (
          <div className="shrink-0 border-t border-slate-200 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            {error && (
              <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </p>
            )}
            {canDecide ? (
              <div className="flex gap-3 sm:justify-end">
                <button type="button" disabled={busy !== null} onClick={() => act('reject')} className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-5 text-[13px] font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 sm:flex-none cursor-pointer">
                  {busy === 'reject' && <Spinner className="h-4 w-4" />}
                  Reject
                </button>
                <button type="button" disabled={busy !== null} onClick={() => act('approve')} className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 text-[13px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:flex-none cursor-pointer">
                  {busy === 'approve' && <Spinner className="h-4 w-4" />}
                  Approve
                </button>
              </div>
            ) : canCancel ? (
              askCancel ? (
                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                  <span className="text-[13px] text-slate-700">Cancel this request?</span>
                  <button type="button" onClick={() => setAskCancel(false)} className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">Keep it</button>
                  <button type="button" disabled={busy !== null} onClick={() => act('cancel')} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-rose-600 px-4 text-[13px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer">
                    {busy === 'cancel' && <Spinner className="h-4 w-4" />}
                    Yes, cancel it
                  </button>
                </div>
              ) : (
                <div className="flex sm:justify-end">
                  <button type="button" onClick={() => setAskCancel(true)} className="min-h-[44px] flex-1 rounded-lg border border-rose-200 px-4 text-[13px] font-semibold text-rose-700 hover:bg-rose-50 sm:flex-none cursor-pointer">Cancel request</button>
                </div>
              )
            ) : null}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
