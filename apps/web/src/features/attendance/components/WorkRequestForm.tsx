import React, { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { parseApiError } from '@/shared/utils/api-error';
import { localToday } from '@/shared/utils/schedule.utils';
import { workRequestsApi } from '../api/work-requests.api';
import { useOvertimeDays, useRefreshRequests, useRequestPolicy } from '../hooks/use-work-requests';
import type { DayPart, PartialKind, RequestKind } from '../types/work-requests.types';
import { KIND_LABEL, PARTIAL_LABEL, PART_LABEL, leftThisMonth, requestError, sayMinutes, toPayload, type RequestFields } from '../utils/work-requests';
import { Busy, ErrorNote, Field, SidePanel, areaCls, inputCls, plainBtn, primaryBtn } from './attendance-ui';
import { formatDay } from './regularization-ui';

const MINUTES = [15, 30, 45, 60, 90, 120, 150, 180, 210, 240];
const KINDS: RequestKind[] = ['wfh', 'remote', 'on_duty', 'partial_day', 'overtime'];

/** Work from home, remote work, on duty, partial day and overtime share one form: only the fields differ. */
export const WorkRequestForm: React.FC<{
  kind: RequestKind;
  date?: string;
  /** An administrator raising it for an employee */
  employee?: { emp_id: number; name: string } | null;
  onClose: () => void;
  onDone: (message: string) => void;
}> = ({ kind, date, employee, onClose, onDone }) => {
  const today = localToday();
  const [f, setF] = useState<RequestFields>(() => ({
    kind, from: date ?? (kind === 'overtime' ? '' : today), to: date ?? today, part: 'FULL_DAY', partial: 'late_arrival', start: '', minutes: kind === 'overtime' ? 0 : 60, place: '', reason: '',
  }));
  const [tried, setTried] = useState(false);
  const policy = useRequestPolicy(f.from || undefined);
  const mine = !employee;
  const overtime = useOvertimeDays(f.kind === 'overtime' && mine);
  const refresh = useRefreshRequests();
  const rules = policy.data?.rules;

  const set = <K extends keyof RequestFields>(k: K, v: RequestFields[K]) => {
    send.reset();
    setF((x) => ({ ...x, [k]: v, ...(k === 'from' && x.to < (v as string) ? { to: v as string } : {}) }));
  };
  const changeKind = (k: RequestKind) => {
    send.reset();
    setTried(false);
    setF((x) => ({ ...x, kind: k, from: k === 'overtime' ? '' : x.from || today, minutes: k === 'overtime' ? 0 : k === 'partial_day' ? 60 : x.minutes }));
  };

  const send = useMutation({
    mutationFn: () => workRequestsApi.create(toPayload(f, employee?.emp_id)),
    onSuccess: (r) => {
      refresh();
      onDone(r.status === 'approved' ? `${r.request_no} is approved.` : `${r.request_no} is sent${r.pending_with ? ` and is waiting for ${r.pending_with}` : ''}.`);
      onClose();
    },
  });

  const kinds = KINDS.filter((k) => !rules || rules[k].enabled);
  const off = rules && !rules[f.kind].enabled;
  const problem = rules ? requestError(f, rules) : null;
  const left = policy.data && mine ? leftThisMonth(f.kind, policy.data) : null;
  const claimable = useMemo(() => (overtime.data ?? []).filter((d) => !d.request_status || d.request_status === 'rejected' || d.request_status === 'cancelled'), [overtime.data]);
  const place = f.kind === 'wfh' || f.kind === 'remote' || f.kind === 'on_duty';
  const max = rules?.partial_day.max_minutes ?? 120;

  return (
    <SidePanel
      title={`Request ${KIND_LABEL[f.kind].toLowerCase()}`}
      subtitle={employee ? `For ${employee.name}` : left ? `${left.left} of ${left.limit} ${f.kind === 'partial_day' ? 'requests' : 'days'} left this month` : undefined}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {(send.isError || (tried && problem)) && <ErrorNote>{send.isError ? parseApiError(send.error, 'The request could not be sent.').message : problem}</ErrorNote>}
          <div className="flex gap-3 sm:justify-end">
            <button type="button" onClick={onClose} className={`${plainBtn} flex-1 sm:flex-none`}>Cancel</button>
            <button
              type="submit"
              form="work-request-form"
              disabled={send.isPending || !rules || off}
              className={`${primaryBtn} flex-1 sm:flex-none`}
            >
              <Busy on={send.isPending} /> Send request
            </button>
          </div>
        </div>
      }
    >
      <form
        id="work-request-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!problem && !send.isPending) send.mutate();
        }}
        className="space-y-5"
      >
        <Field label="Request type" htmlFor="wr-kind">
          <select id="wr-kind" value={f.kind} onChange={(e) => changeKind(e.target.value as RequestKind)} className={inputCls}>
            {(kinds.includes(f.kind) ? kinds : [f.kind, ...kinds]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </Field>
        {off && <ErrorNote>{KIND_LABEL[f.kind]} requests are switched off. Please ask HR.</ErrorNote>}
        {policy.isError && <ErrorNote>The rules could not be loaded. Close this form and try again.</ErrorNote>}

        {place && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First day" htmlFor="wr-from">
                <input id="wr-from" type="date" min={mine ? policy.data?.earliest_date ?? undefined : undefined} value={f.from} onChange={(e) => set('from', e.target.value)} className={inputCls} />
              </Field>
              <Field label="Last day" htmlFor="wr-to">
                <input id="wr-to" type="date" min={f.from} value={f.to} onChange={(e) => set('to', e.target.value)} className={inputCls} />
              </Field>
            </div>
            {f.from === f.to && (
              <Field label="Part of the day" htmlFor="wr-part">
                <select id="wr-part" value={f.part} onChange={(e) => set('part', e.target.value as DayPart)} className={inputCls}>
                  {(Object.keys(PART_LABEL) as DayPart[]).map((p) => <option key={p} value={p}>{PART_LABEL[p]}</option>)}
                </select>
              </Field>
            )}
            {f.kind !== 'wfh' && (
              <Field label={f.kind === 'on_duty' ? 'Where will you be?' : 'Place (optional)'} htmlFor="wr-place">
                <input id="wr-place" maxLength={150} value={f.place} onChange={(e) => set('place', e.target.value)} placeholder={f.kind === 'on_duty' ? 'Client office, city' : 'City or address'} className={inputCls} />
              </Field>
            )}
            {f.kind === 'on_duty' && <p className="text-xs text-slate-500">An approved on-duty day counts as present for your shift hours, without a clock-in.</p>}
          </>
        )}

        {f.kind === 'partial_day' && (
          <>
            <Field label="Date" htmlFor="wr-from">
              <input id="wr-from" type="date" min={mine ? policy.data?.earliest_date ?? undefined : undefined} value={f.from} onChange={(e) => set('from', e.target.value)} className={inputCls} />
            </Field>
            <Field label="What do you need?" htmlFor="wr-partial">
              <select id="wr-partial" value={f.partial} onChange={(e) => set('partial', e.target.value as PartialKind)} className={inputCls}>
                {(Object.keys(PARTIAL_LABEL) as PartialKind[]).map((p) => <option key={p} value={p}>{PARTIAL_LABEL[p]}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              {f.partial === 'time_off' && (
                <Field label="Starts at" htmlFor="wr-start">
                  <input id="wr-start" type="time" value={f.start} onChange={(e) => set('start', e.target.value)} className={inputCls} />
                </Field>
              )}
              <Field label="For how long" htmlFor="wr-minutes">
                <select id="wr-minutes" value={f.minutes} onChange={(e) => set('minutes', Number(e.target.value))} className={inputCls}>
                  {[...new Set([...MINUTES.filter((m) => m <= max), max])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{sayMinutes(m)}</option>)}
                </select>
              </Field>
            </div>
          </>
        )}

        {f.kind === 'overtime' && mine && (
          <Field label="Day you worked longer" htmlFor="wr-ot-day" hint={claimable.length ? 'Only finished days with overtime are listed.' : undefined}>
            <select
              id="wr-ot-day"
              value={f.from}
              onChange={(e) => {
                const d = claimable.find((x) => x.date === e.target.value);
                set('from', e.target.value);
                set('minutes', d?.overtime_minutes ?? 0);
              }}
              className={inputCls}
            >
              <option value="">{overtime.isLoading ? 'Loading your days…' : claimable.length ? 'Choose a day' : 'No overtime in the last 45 days'}</option>
              {claimable.map((d) => {
                const day = formatDay(d.date);
                return <option key={d.date} value={d.date}>{`${day.weekday}, ${day.date}: ${sayMinutes(d.overtime_minutes)}`}</option>;
              })}
            </select>
          </Field>
        )}
        {f.kind === 'overtime' && !mine && (
          <Field label="Date" htmlFor="wr-from"><input id="wr-from" type="date" max={today} value={f.from} onChange={(e) => set('from', e.target.value)} className={inputCls} /></Field>
        )}
        {f.kind === 'overtime' && (f.from || !mine) && (
          <Field label="Overtime in minutes" htmlFor="wr-ot" hint={f.minutes > 0 ? sayMinutes(f.minutes) : undefined}>
            <input id="wr-ot" type="number" min={rules?.overtime.min_minutes} max={1440} value={f.minutes || ''} onChange={(e) => set('minutes', Math.trunc(e.target.valueAsNumber) || 0)} className={inputCls} />
          </Field>
        )}

        <Field label="Reason" htmlFor="wr-reason">
          <textarea id="wr-reason" rows={3} maxLength={500} value={f.reason} onChange={(e) => set('reason', e.target.value)} className={areaCls} />
        </Field>
      </form>
    </SidePanel>
  );
};
