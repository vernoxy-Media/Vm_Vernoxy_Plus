import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import { localToday } from '@/shared/utils/schedule.utils';
import { attendanceAdminApi } from '../api/work-requests.api';
import { useRefreshRequests } from '../hooks/use-work-requests';
import type { DayEdit, DaySnapshot } from '../types/work-requests.types';
import { isoToLabel, isoToTime } from '../utils/regularization-form';
import { clock12, dayEditError, sayMinutes, workedMinutes } from '../utils/work-requests';
import { Busy, ErrorNote, Field, ListState, SidePanel, areaCls, dangerBtn, inputCls, plainBtn, primaryBtn, linkBtn } from './attendance-ui';
import { formatDay } from './regularization-ui';

const BREAKS = ['Lunch Break', 'Tea Break', 'Personal Break', 'Other Break'];
const MODES = [['Web', 'Office'], ['Work From Home', 'Work from home'], ['Remote', 'Remote'], ['On Duty', 'On duty']] as const;

const toForm = (d: DaySnapshot | null): DayEdit => ({
  check_in: d?.check_in ? isoToTime(d.check_in) : null,
  check_out: d?.check_out ? isoToTime(d.check_out) : null,
  // A break that still runs is closed by the server when the person comes back; it cannot be edited here
  breaks: (d?.breaks ?? []).filter((b) => b.end).map((b) => ({ start: isoToTime(b.start), end: isoToTime(b.end!), type: b.type })),
  mode: d?.mode ?? 'Web',
  reason: '',
});
const line = (d: DaySnapshot | null) => (d ? `${isoToLabel(d.check_in) ?? '—'} – ${isoToLabel(d.check_out) ?? 'no check-out'}, ${sayMinutes(d.worked_minutes)} worked` : 'No punches');

/** An administrator corrects the punches of one day; every change stays in the history. */
export const EditDayPanel: React.FC<{ empId: number; name: string; date: string; onClose: () => void; onDone: (message: string) => void }> = ({ empId, name, date, onClose, onDone }) => {
  const isToday = date === localToday();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['attendance_admin', 'day', empId, date], queryFn: () => attendanceAdminApi.day(empId, date), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retry: false });
  const refresh = useRefreshRequests();
  const [f, setF] = useState<DayEdit | null>(null);
  const [tried, setTried] = useState(false);
  const [askClear, setAskClear] = useState(false);
  useEffect(() => {
    if (data) setF((x) => x ?? toForm(data.day));
  }, [data]);

  const save = useMutation({
    mutationFn: (d: DayEdit) => attendanceAdminApi.saveDay(empId, date, d),
    onSuccess: (_r, d) => {
      refresh();
      onDone(d.check_in ? `${name}, ${formatDay(date).date}: the day is saved.` : `${name}, ${formatDay(date).date}: the punches are removed.`);
      onClose();
    },
  });
  const set = (p: Partial<DayEdit>) => {
    save.reset();
    setF((x) => (x ? { ...x, ...p } : x));
  };
  const setBreak = (i: number, p: Partial<DayEdit['breaks'][number]>) => set({ breaks: f!.breaks.map((b, n) => (n === i ? { ...b, ...p } : b)) });

  const problem = f ? (f.check_in ? dayEditError(f, isToday) : dayEditError({ ...f, check_out: f.check_out }, isToday) ?? (askClear ? null : 'Enter the check-in time.')) : null;
  const worked = f ? workedMinutes(f) : null;
  const day = formatDay(date);
  const clear = () => {
    setTried(true);
    if (!f || f.reason.trim().length < 3) return;
    save.mutate({ ...f, check_in: null, check_out: null, breaks: [] });
  };

  return (
    <SidePanel
      title="Edit attendance"
      subtitle={`${name} · ${day.weekday}, ${day.date}`}
      onClose={onClose}
      footer={
        f && !data?.blocked ? (
          <div className="space-y-3">
            {(save.isError || (tried && (askClear ? f.reason.trim().length < 3 : problem))) && (
              <ErrorNote>{save.isError ? parseApiError(save.error, 'The day could not be saved.').message : askClear ? 'Say why the day is changed.' : problem}</ErrorNote>
            )}
            {askClear ? (
              <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                <span className="w-full text-[13px] text-slate-700 sm:w-auto">Remove all punches of this day?</span>
                <button type="button" onClick={() => setAskClear(false)} className={`${plainBtn} flex-1 sm:flex-none`}>Keep them</button>
                <button type="button" disabled={save.isPending} onClick={clear} className={`${dangerBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Yes, remove</button>
              </div>
            ) : (
              <div className="flex gap-3 sm:justify-end">
                {data?.day && <button type="button" onClick={() => setAskClear(true)} className={`${dangerBtn} mr-auto`}>Clear day</button>}
                <button type="submit" form="edit-day-form" disabled={save.isPending} className={`${primaryBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Save day</button>
              </div>
            )}
          </div>
        ) : undefined
      }
    >
      {!data || !f ? (
        <ListState loading={isLoading} error={error ? parseApiError(error, 'The day could not be loaded.').message : null} onRetry={() => refetch()} empty="" />
      ) : (
        <div className="space-y-6">
          <p className="text-[13px] text-slate-600">
            {data.shift.name}, {clock12(data.shift.start)} – {clock12(data.shift.end)}
            {(data.holiday || data.is_off) && ` · ${data.holiday ?? 'Weekly off'}`}
          </p>
          {data.blocked ? (
            <ErrorNote>{data.blocked}</ErrorNote>
          ) : (
            <form
              id="edit-day-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setTried(true);
                if (!problem) save.mutate(f);
              }}
              className="space-y-5"
            >
              <div className="grid grid-cols-2 gap-3">
                <Field label="Check-in" htmlFor="ed-in"><input id="ed-in" type="time" value={f.check_in ?? ''} onChange={(e) => set({ check_in: e.target.value || null })} className={inputCls} /></Field>
                <Field label="Check-out" htmlFor="ed-out"><input id="ed-out" type="time" value={f.check_out ?? ''} onChange={(e) => set({ check_out: e.target.value || null })} className={inputCls} /></Field>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Breaks</legend>
                {f.breaks.length === 0 && <p className="text-xs text-slate-500">No breaks on this day.</p>}
                {f.breaks.map((b, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_40px] items-center gap-2 border-b border-slate-100 pb-2 sm:grid-cols-[1fr_1fr_1.2fr_40px]">
                    <input type="time" aria-label={`Break ${i + 1} start`} value={b.start} onChange={(e) => setBreak(i, { start: e.target.value })} className={inputCls} />
                    <input type="time" aria-label={`Break ${i + 1} end`} value={b.end} onChange={(e) => setBreak(i, { end: e.target.value })} className={inputCls} />
                    <select aria-label={`Break ${i + 1} type`} value={b.type ?? 'Other Break'} onChange={(e) => setBreak(i, { type: e.target.value })} className={`${inputCls} order-last col-span-3 sm:order-none sm:col-span-1`}>
                      {[...new Set([...BREAKS, b.type ?? 'Other Break'])].map((t) => <option key={t}>{t}</option>)}
                    </select>
                    <button type="button" aria-label={`Remove break ${i + 1}`} onClick={() => set({ breaks: f.breaks.filter((_, n) => n !== i) })} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => set({ breaks: [...f.breaks, { start: '', end: '', type: 'Lunch Break' }] })} className={`${linkBtn} inline-flex min-h-[36px] items-center gap-1.5 text-[13px]`}><Plus className="h-4 w-4" /> Add break</button>
              </fieldset>

              <Field label="Worked from" htmlFor="ed-mode">
                <select id="ed-mode" value={f.mode} onChange={(e) => set({ mode: e.target.value })} className={inputCls}>{MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </Field>
              {worked !== null && <p className="text-[13px] text-slate-700">After saving: <b className="font-semibold">{sayMinutes(worked)}</b> worked. A full day is {sayMinutes(data.full_day_minutes)}.</p>}
              <Field label="Reason for the change" htmlFor="ed-reason">
                <textarea id="ed-reason" rows={2} maxLength={300} value={f.reason} onChange={(e) => set({ reason: e.target.value })} className={areaCls} />
              </Field>
            </form>
          )}

          {data.edits.length > 0 && (
            <section aria-label="Earlier changes">
              <h3 className="mb-2 text-[13px] font-semibold text-slate-800">Earlier changes</h3>
              <ul className="divide-y divide-slate-100 border-y border-slate-100 text-[13px]">
                {data.edits.map((x) => (
                  <li key={x.edit_id} className="py-3">
                    <p className="text-slate-800">{x.reason}</p>
                    <p className="mt-1 text-xs text-slate-600">{line(x.before_day)} → {line(x.after_day)}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{x.edited_by ?? 'System'}, {new Date(x.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </SidePanel>
  );
};
