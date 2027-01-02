import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Info, Paperclip, Send, X } from 'lucide-react';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { istToday } from '@/shared/utils/ist';
import { parseApiError } from '@/shared/utils/api-error';
import { createRegularizationRequest } from '../api/attendance.api';
import { useAttendanceDashboard, useDayDetail, useRefreshAttendance, useRegularizationPolicy } from '../hooks/use-attendance';
import { formatClock, resolveShift } from '../utils/attendance-metrics';
import {
  DEFAULT_REASONS,
  DEFAULT_REQUEST_TYPES,
  dayAfterApproval,
  isoToDate,
  isoToLabel,
  isoToTime,
  minutesLabel,
  proofError,
  punchesFor,
  readTimes,
  suggestType,
} from '../utils/regularization-form';
import { APPROVAL_FLOW_LABEL, formatDay } from './regularization-ui';
import { Spinner } from '@/shared/ui/Loader';

const label = 'mb-1.5 block text-xs font-semibold text-slate-600';
const input =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[13px] text-slate-800 focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--ac-main-rgb,91_76_248)/0.15)]';

const toInput = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export interface RegularizationFormProps {
  initialDate: string;
  /** Set when an administrator files for another employee: the punches and shift shown are that person's */
  empId?: number | null;
  /** The day was picked before the form opened, so it is not asked again */
  lockDate?: boolean;
  onCancel: () => void;
  onSuccess: (message: string) => void;
}

/** The regularization request: what is recorded, what it should be, why, and who will approve it. */
export const RegularizationForm: React.FC<RegularizationFormProps> = ({ initialDate, empId, lockDate = false, onCancel, onSuccess }) => {
  const forOther = Boolean(empId);
  const today = istToday();
  const [date, setDate] = useState(initialDate);
  const [type, setType] = useState('Missing Clock Out');
  const [typeTouched, setTypeTouched] = useState(false);
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [nextDay, setNextDay] = useState(false);
  const [reason, setReason] = useState('');
  const [otherReason, setOtherReason] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: typeOptions } = useLookupsQuery('request_type');
  const { data: reasonOptions } = useLookupsQuery('attendance_reason');
  const types = typeOptions?.length ? typeOptions.map((o) => o.label) : DEFAULT_REQUEST_TYPES;
  const reasons = reasonOptions?.length ? reasonOptions.map((o) => o.label) : DEFAULT_REASONS;
  const chosenReason = reason || reasons[0];

  const day = useDayDetail(date || null, empId);
  const month = useAttendanceDashboard((date || today).slice(0, 7), empId, { live: false });
  const { data: rules } = useRegularizationPolicy(date, !forOther);
  const refresh = useRefreshAttendance();

  const shift = resolveShift(month.data?.shift);
  // A day outside the employment has no detail at all; the old answer of another day must not stay on the screen
  const detail = day.data?.date === date ? day.data : undefined;
  const recordedIn = detail?.punched_in_at ?? null;
  const recordedOut = detail?.punched_out_at ?? null;
  const breaks = useMemo(() => detail?.breaks ?? [], [detail]);

  // Start from what is recorded, and from the shift where nothing is
  useEffect(() => {
    setInTime(recordedIn ? isoToTime(recordedIn) : toInput(shift.start));
    setOutTime(recordedOut ? isoToTime(recordedOut) : toInput(shift.end));
    setNextDay(recordedOut ? isoToDate(recordedOut) > date : shift.end <= shift.start);
  }, [date, recordedIn, recordedOut, shift.start, shift.end]);

  const typeKey = types.join('|');
  useEffect(() => {
    if (typeTouched || day.isLoading) return;
    const fits = suggestType(Boolean(recordedIn), Boolean(recordedOut), date === today);
    const list = typeKey.split('|');
    setType(list.includes(fits) ? fits : list[0]);
  }, [typeTouched, day.isLoading, recordedIn, recordedOut, date, today, typeKey]);

  const need = punchesFor(type);
  const times = readTimes({ date, type, inTime, outTime, nextDay, recordedIn, recordedOut });
  const after = dayAfterApproval(times.checkIn ?? recordedIn, times.checkOut ?? recordedOut, breaks);
  const isOther = chosenReason.trim().toLowerCase() === 'other';
  const policy = rules?.policy;
  const noneLeft = !forOther && rules?.remaining === 0;
  const tooOld = !forOther && Boolean(rules?.earliest_date && date < rules.earliest_date);
  const proofNeeded = !forOther && Boolean(policy?.attachment_required);
  const inFuture = Boolean(date) && date > today;
  /** What is wrong with the date or the times, said while they are being filled in and not only on Send. */
  const liveProblem = inFuture ? 'A day in the future cannot be corrected. Choose today or an earlier day.' : day.isLoading ? null : times.error;
  const noteNeeded = !forOther && Boolean(policy?.note_required);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem =
      (!date && 'Choose the attendance date.') ||
      liveProblem ||
      (isOther && !otherReason.trim() && 'Write the reason.') ||
      (noteNeeded && !note.trim() && 'Write a short note that explains the correction.') ||
      (proofNeeded && !file && 'Attach a proof (image or PDF).') ||
      proofError(file);
    setError(problem || null);
    if (problem) return;

    setSaving(true);
    try {
      const saved = await createRegularizationRequest({
        ...(forOther ? { emp_id: empId! } : {}),
        work_date: date,
        request_type: type,
        requested_check_in_at: times.checkIn,
        requested_check_out_at: times.checkOut,
        reason: isOther ? `Other: ${otherReason.trim()}` : chosenReason,
        remarks: note.trim(),
        file,
      });
      refresh();
      onSuccess(`Request ${saved.requestId} sent${saved.pendingWith ? `. It is waiting for ${saved.pendingWith}` : ''}.`);
    } catch (err) {
      setError(parseApiError(err, 'The request could not be sent. Please try again.').message);
    } finally {
      setSaving(false);
    }
  };

  const recorded = (v: string | null) => (day.isLoading ? '…' : (isoToLabel(v) ?? 'Not recorded'));

  return (
    <form onSubmit={submit} noValidate aria-label="Regularization request" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {!forOther && rules && (policy!.monthly_limit > 0 || rules.earliest_date) && (
          <div className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-xs ${noneLeft || tooOld ? 'bg-rose-50 text-rose-800' : 'bg-sky-50 text-sky-900'}`}>
            <Info className="mt-px h-4 w-4 shrink-0" />
            <p>
              {rules.remaining !== null && (
                <span className="font-semibold">
                  {rules.remaining} of {policy!.monthly_limit} requests left for this month.{' '}
                </span>
              )}
              {rules.earliest_date && <>Days from {formatDay(rules.earliest_date).date} can be corrected. </>}
              {(noneLeft || tooOld) && 'Ask HR to correct this day for you.'}
            </p>
          </div>
        )}

        {!lockDate && (
          <div>
            <label htmlFor="reg-date" className={label}>Attendance date</label>
            <input
              id="reg-date"
              type="date"
              required
              max={today}
              min={forOther ? undefined : (rules?.earliest_date ?? undefined)}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setTypeTouched(false);
                setError(null);
              }}
              className={input}
            />
          </div>
        )}

        <div className="rounded-xl border border-slate-200" aria-label="Recorded for this day">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-slate-700">Recorded for this day</span>
            <span className="text-slate-500">Shift {formatClock(shift.start)} – {formatClock(shift.end)}</span>
          </div>
          <dl className="grid grid-cols-2 divide-x divide-slate-100 text-[13px]">
            {([['Check-in', recordedIn], ['Check-out', recordedOut]] as const).map(([name, v]) => (
              <div key={name} className="px-3.5 py-2.5">
                <dt className="text-xs text-slate-500">{name}</dt>
                <dd className={`mt-0.5 font-semibold tabular-nums ${v || day.isLoading ? 'text-slate-900' : 'text-rose-600'}`}>{recorded(v)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <label htmlFor="reg-type" className={label}>What needs correcting?</label>
          <select
            id="reg-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setTypeTouched(true);
            }}
            className={input}
          >
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          {need.checkIn !== 'no' && (
            <div>
              <label htmlFor="reg-in" className={label}>Correct check-in{need.checkIn === 'optional' && ' (optional)'}</label>
              <input id="reg-in" type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} className={input} />
            </div>
          )}
          {need.checkOut !== 'no' && (
            <div>
              <label htmlFor="reg-out" className={label}>Correct check-out{need.checkOut === 'optional' && ' (optional)'}</label>
              <input id="reg-out" type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} className={input} />
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={nextDay} onChange={(e) => setNextDay(e.target.checked)} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" />
                Next day (night shift)
              </label>
            </div>
          )}
        </div>

        {liveProblem && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {liveProblem}
          </p>
        )}

        {!liveProblem && (
          <div className="rounded-xl bg-slate-50 px-3.5 py-3 text-[13px]" aria-label="After approval">
            <div className="text-xs text-slate-500">After approval</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold tabular-nums text-slate-900">
              {isoToLabel(after.checkIn) ?? '—'}
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              {isoToLabel(after.checkOut) ?? '—'}
              {after.workedMinutes !== null && (
                <span className="font-normal text-slate-600">
                  {minutesLabel(after.workedMinutes)} worked{after.breakMinutes > 0 && `, ${minutesLabel(after.breakMinutes)} break`}
                </span>
              )}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="reg-reason" className={label}>Reason</label>
          <select id="reg-reason" value={chosenReason} onChange={(e) => setReason(e.target.value)} className={input}>
            {reasons.map((r) => <option key={r}>{r}</option>)}
          </select>
          {isOther && (
            <input aria-label="Write the reason" placeholder="Write the reason" maxLength={120} value={otherReason} onChange={(e) => setOtherReason(e.target.value)} className={`${input} mt-2`} />
          )}
        </div>

        <div>
          <label htmlFor="reg-note" className={label}>Note for the approver{!noteNeeded && ' (optional)'}</label>
          <textarea id="reg-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: left for a client meeting and forgot to clock out" className={`${input} resize-none`} />
        </div>

        <div>
          <span className={label}>Proof{!proofNeeded && ' (optional)'}</span>
          {file ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-300 px-3 py-2 text-[13px] text-slate-700">
              <Paperclip className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button type="button" aria-label="Remove the proof" onClick={() => setFile(null)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-[13px] text-slate-600 transition focus-within:border-[color:var(--ac-main,#5B4CF8)] hover:border-slate-400 hover:bg-slate-50">
              <Paperclip className="h-4 w-4 text-slate-400" />
              Attach an image or PDF, up to 5 MB
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  const bad = proofError(f);
                  setError(bad);
                  setFile(bad ? null : f);
                }}
              />
            </label>
          )}
        </div>

        {policy && (
          <p className="text-xs text-slate-500">
            Approval: <span className="font-medium text-slate-700">{APPROVAL_FLOW_LABEL[policy.approval_flow]}</span>
          </p>
        )}
      </div>

      <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6">
        {error && (
          <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || noneLeft || tooOld || day.isLoading || Boolean(liveProblem)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[color:var(--ac-main,#5B4CF8)] px-4 text-[13px] font-semibold text-white transition hover:bg-[color:var(--ac-dark,#4338CA)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            Send request
          </button>
        </div>
      </div>
    </form>
  );
};
