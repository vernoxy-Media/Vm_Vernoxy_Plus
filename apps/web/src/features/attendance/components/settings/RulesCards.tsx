import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { parseApiError } from '@/shared/utils/api-error';
import { attendanceAdminApi } from '../../api/work-requests.api';
import { useAttendanceRules, useRefreshRequests } from '../../hooks/use-work-requests';
import type { ApprovalFlow } from '../../types/attendance.types';
import type { AttendanceRules } from '../../types/work-requests.types';
import { penaltyRuleText } from '../../utils/work-requests';
import { Busy, Field, ListState, inputCls, primaryBtn } from '../attendance-ui';

export const SettingsCard: React.FC<{ title: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => (
  <section aria-label={title} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
    <h3 className="text-[17px] font-semibold tracking-tight text-slate-900">{title}</h3>
    {note && <p className="mt-1 max-w-2xl text-[13px] text-slate-600">{note}</p>}
    <div className="mt-5">{children}</div>
  </section>
);

const Tick: React.FC<{ checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }> = ({ checked, onChange, children }) => (
  <label className="flex min-h-[36px] cursor-pointer items-center gap-3 text-[13px] text-slate-800">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-[color:var(--ac-main,#5B4CF8)]" />
    {children}
  </label>
);

const Num: React.FC<{ id: string; label: string; hint?: string; min: number; max: number; value: number; onChange: (v: number) => void; disabled?: boolean }> = ({ id, label, hint, min, max, value, onChange, disabled }) => (
  <Field label={label} htmlFor={id} hint={hint}>
    <input id={id} type="number" min={min} max={max} disabled={disabled} required value={Number.isNaN(value) ? '' : value} onChange={(e) => onChange(e.target.valueAsNumber)} className={`${inputCls} max-w-[140px] disabled:bg-slate-50 disabled:text-slate-400`} />
  </Field>
);

/** Loads the company's rules, lets one card change its part, and saves the whole again. */
export function RulesForm({ title, note, children }: { title: string; note?: string; children: (rules: AttendanceRules, set: (patch: Partial<AttendanceRules>) => void) => React.ReactNode }) {
  const { data, isLoading, isError, error, refetch } = useAttendanceRules();
  const refresh = useRefreshRequests();
  const [form, setForm] = useState<AttendanceRules | null>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    // A background refresh must not throw away what is being typed
    if (data && !touched) setForm(data);
  }, [data, touched]);
  const save = useMutation({
    mutationFn: attendanceAdminApi.saveRules,
    onSuccess: (r) => {
      setForm(r);
      setTouched(false);
      refresh();
    },
  });
  return (
    <SettingsCard title={title} note={note}>
      {!form ? (
        <ListState loading={isLoading} error={isError ? parseApiError(error, 'The rules could not be loaded.').message : null} onRetry={() => refetch()} empty="" />
      ) : (
        // The browser checks the number ranges and says which one is wrong
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-6"
        >
          {children(form, (patch) => {
            save.reset();
            setTouched(true);
            setForm((f) => (f ? { ...f, ...patch } : f));
          })}
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            <button type="submit" disabled={save.isPending} className={primaryBtn}><Busy on={save.isPending} /> Save</button>
            <span role="status" className={`text-[13px] ${save.isError ? 'text-rose-700' : 'text-emerald-700'}`}>
              {save.isError ? parseApiError(save.error, 'The rules could not be saved.').message : save.isSuccess ? 'Saved.' : ''}
            </span>
          </div>
        </form>
      )}
    </SettingsCard>
  );
}

const FLOWS: Array<[ApprovalFlow, string]> = [['manager_hr', 'Reporting manager, then HR'], ['manager', 'Reporting manager only'], ['hr', 'HR only']];

export const RequestRulesCard: React.FC = () => (
  <RulesForm title="Attendance requests" note="Work from home, on duty, partial day and overtime. A limit of 0 means no limit.">
    {(r, set) => (
      <>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Who approves" htmlFor="ru-flow" hint="An employee without a reporting manager always goes to HR.">
            <select id="ru-flow" value={r.approval_flow} onChange={(e) => set({ approval_flow: e.target.value as ApprovalFlow })} className={inputCls}>{FLOWS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
          <Num id="ru-back" label="Days back" hint="How old a day may be when it is requested." min={0} max={365} value={r.past_days_limit} onChange={(v) => set({ past_days_limit: v })} />
        </div>
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {(['wfh', 'remote'] as const).map((k) => (
            <div key={k} className="grid gap-3 py-4 md:grid-cols-[220px_1fr_170px] md:items-center">
              <Tick checked={r[k].enabled} onChange={(v) => set({ [k]: { ...r[k], enabled: v } })}><span className="font-semibold">{k === 'wfh' ? 'Work from home' : 'Remote work'}</span></Tick>
              <Tick checked={r[k].needs_approval} onChange={(v) => set({ [k]: { ...r[k], needs_approval: v } })}>Needs an approval before clocking in</Tick>
              <Num id={`ru-${k}`} label="Days a month" min={0} max={31} disabled={!r[k].enabled} value={r[k].monthly_limit} onChange={(v) => set({ [k]: { ...r[k], monthly_limit: v } })} />
            </div>
          ))}
          <div className="grid gap-3 py-4 md:grid-cols-[220px_1fr_170px] md:items-center">
            <Tick checked={r.on_duty.enabled} onChange={(v) => set({ on_duty: { ...r.on_duty, enabled: v } })}><span className="font-semibold">On duty</span></Tick>
            <p className="text-[13px] text-slate-600">An approved day counts as present for the shift hours.</p>
            <Num id="ru-duty" label="Days a month" min={0} max={31} disabled={!r.on_duty.enabled} value={r.on_duty.monthly_limit} onChange={(v) => set({ on_duty: { ...r.on_duty, monthly_limit: v } })} />
          </div>
          <div className="grid gap-3 py-4 md:grid-cols-[220px_1fr_170px] md:items-center">
            <Tick checked={r.partial_day.enabled} onChange={(v) => set({ partial_day: { ...r.partial_day, enabled: v } })}><span className="font-semibold">Partial day</span></Tick>
            <Num id="ru-partial-max" label="Longest time off, in minutes" min={15} max={240} disabled={!r.partial_day.enabled} value={r.partial_day.max_minutes} onChange={(v) => set({ partial_day: { ...r.partial_day, max_minutes: v } })} />
            <Num id="ru-partial" label="Times a month" min={0} max={31} disabled={!r.partial_day.enabled} value={r.partial_day.monthly_limit} onChange={(v) => set({ partial_day: { ...r.partial_day, monthly_limit: v } })} />
          </div>
          <div className="grid gap-3 py-4 md:grid-cols-[220px_1fr_170px] md:items-center">
            <Tick checked={r.overtime.enabled} onChange={(v) => set({ overtime: { ...r.overtime, enabled: v } })}><span className="font-semibold">Overtime</span></Tick>
            <p className="text-[13px] text-slate-600">Approved overtime goes to payroll as a proposal, for people who are eligible for it.</p>
            <Num id="ru-ot" label="Counts from (minutes)" min={1} max={240} disabled={!r.overtime.enabled} value={r.overtime.min_minutes} onChange={(v) => set({ overtime: { ...r.overtime, min_minutes: v } })} />
          </div>
        </div>
      </>
    )}
  </RulesForm>
);

export const PenaltyCard: React.FC = () => (
  <RulesForm title="Late arrival penalty" note="Late means after the grace time of the shift. An approved partial day or regularization takes a penalty away.">
    {(r, set) => {
      const p = r.penalty;
      const put = (x: Partial<AttendanceRules['penalty']>) => set({ penalty: { ...p, ...x } });
      return (
        <>
          <Tick checked={p.enabled} onChange={(v) => put({ enabled: v })}><span className="font-semibold">Penalise late arrivals</span></Tick>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Num id="pe-free" label="Free late arrivals a month" min={0} max={31} disabled={!p.enabled} value={p.free_lates} onChange={(v) => put({ free_lates: v })} />
            <Num id="pe-every" label="Then a penalty for every" hint="1 means each late arrival, 3 every third one." min={1} max={10} disabled={!p.enabled} value={p.every} onChange={(v) => put({ every: v })} />
            <Field label="Penalty" htmlFor="pe-days">
              <select id="pe-days" disabled={!p.enabled} value={p.days} onChange={(e) => put({ days: Number(e.target.value) as 0.5 | 1 })} className={`${inputCls} disabled:bg-slate-50`}>
                <option value={0.5}>Half a day</option>
                <option value={1}>A full day</option>
              </select>
            </Field>
          </div>
          <Tick checked={p.affects_pay} onChange={(v) => put({ affects_pay: v })}>Take the penalty off the paid days in payroll</Tick>
          {p.enabled && !Number.isNaN(p.free_lates) && !Number.isNaN(p.every) && <p className="rounded-lg bg-slate-50 px-4 py-3 text-[13px] text-slate-800">{penaltyRuleText(p)}</p>}
        </>
      );
    }}
  </RulesForm>
);

export const RemindersCard: React.FC = () => (
  <RulesForm title="Reminders" note="Sent as a notification in the app, and to phones that allow it. Nobody is reminded on leave, a holiday or a day off.">
    {(r, set) => {
      const m = r.reminders;
      const put = (x: Partial<AttendanceRules['reminders']>) => set({ reminders: { ...m, ...x } });
      return (
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          <div className="grid gap-3 py-4 sm:grid-cols-[1fr_220px] sm:items-center">
            <Tick checked={m.clock_in} onChange={(v) => put({ clock_in: v })}>Remind people who have not clocked in</Tick>
            <Num id="re-in" label="Minutes after the shift starts" min={5} max={240} disabled={!m.clock_in} value={m.clock_in_after} onChange={(v) => put({ clock_in_after: v })} />
          </div>
          <div className="grid gap-3 py-4 sm:grid-cols-[1fr_220px] sm:items-center">
            <Tick checked={m.clock_out} onChange={(v) => put({ clock_out: v })}>Remind people who forgot to clock out, the same day and the next morning</Tick>
            <Num id="re-out" label="Minutes after the shift ends" min={5} max={240} disabled={!m.clock_out} value={m.clock_out_after} onChange={(v) => put({ clock_out_after: v })} />
          </div>
          <div className="py-4"><Tick checked={m.approvals} onChange={(v) => put({ approvals: v })}>Remind approvers once a day about requests that wait since yesterday or longer</Tick></div>
        </div>
      );
    }}
  </RulesForm>
);
