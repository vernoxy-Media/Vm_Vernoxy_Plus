import React, { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useDepartmentOptionsQuery } from '@/features/organization/hooks/use-organization';
import { Avatar } from '@/shared/ui/Avatar';
import { Pagination } from '@/shared/ui/Pagination';
import { parseApiError } from '@/shared/utils/api-error';
import { localToday } from '@/shared/utils/schedule.utils';
import { attendanceAdminApi } from '../api/work-requests.api';
import { useRefreshRequests } from '../hooks/use-work-requests';
import type { RosterCell, RosterRow } from '../types/work-requests.types';
import { addDays, clock12, startOfWeek } from '../utils/work-requests';
import { Busy, DoneNote, ErrorNote, Field, ListState, SidePanel, cardCls, inputCls, plainBtn, primaryBtn } from './attendance-ui';
import { formatDay } from './regularization-ui';

/** Each shift keeps its own colour through the week */
const TONES = ['bg-sky-50 text-sky-900', 'bg-emerald-50 text-emerald-900', 'bg-amber-50 text-amber-900', 'bg-fuchsia-50 text-fuchsia-900', 'bg-teal-50 text-teal-900', 'bg-orange-50 text-orange-900'];
const short = (t: string) => clock12(t).replace(/^0/, '').replace(':00', '').replace(' ', '').toLowerCase();

interface Target {
  empIds: number[];
  dates: string[];
  title: string;
}

/** Who works which shift on which day of the week. Administrators plan everybody, a manager their own team. */
export const RosterPanel: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const today = localToday();
  const [from, setFrom] = useState(() => startOfWeek(today));
  const [dep, setDep] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [picked, setPicked] = useState<number[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const to = addDays(from, 6);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(t);
  }, [typed]);
  useEffect(() => {
    setPage(1);
    setPicked([]);
  }, [dep, search, pageSize]);

  const { data: departments = [] } = useDepartmentOptionsQuery({ enabled: isAdmin });
  const roster = useQuery({
    queryKey: ['attendance_admin', 'roster', from, dep, search],
    queryFn: () => attendanceAdminApi.roster(from, to, Number(dep) || undefined, search || undefined),
    placeholderData: keepPreviousData,
  });
  const tone = useMemo(() => new Map((roster.data?.shifts ?? []).map((s, i) => [s.shift_id, TONES[i % TONES.length]])), [roster.data?.shifts]);
  const rows = roster.data?.rows ?? [];
  const dates = roster.data?.dates ?? [];
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const shown = rows.slice((Math.min(page, last) - 1) * pageSize, Math.min(page, last) * pageSize);
  const openDates = dates.filter((d) => d >= today);
  const allPicked = shown.length > 0 && shown.every((r) => picked.includes(r.emp_id));

  const planOne = (r: RosterRow, c: RosterCell) => setTarget({ empIds: [r.emp_id], dates: [c.date], title: `${r.name}, ${formatDay(c.date).weekday} ${formatDay(c.date).date}` });

  const cell = (r: RosterRow, c: RosterCell) => {
    const off = c.is_off || Boolean(c.holiday);
    const text = c.leave ? c.leave : c.holiday ? c.holiday : c.is_off ? 'Week off' : c.shift_name;
    const label = `${r.name}, ${formatDay(c.date).weekday} ${formatDay(c.date).date}: ${text}`;
    return (
      <button
        type="button"
        disabled={c.date < today}
        aria-label={label}
        title={c.rostered ? `${text} (set in the roster)` : text}
        onClick={() => planOne(r, c)}
        className={`relative h-12 w-full min-w-0 rounded-md px-2 text-left text-xs leading-tight transition enabled:cursor-pointer enabled:hover:ring-2 enabled:hover:ring-[rgb(var(--ac-main-rgb,91_76_248)/0.35)] disabled:opacity-60 ${
          c.leave ? 'bg-violet-100 text-violet-900' : off ? 'bg-[#F5F0E4] text-[#5F5236]' : tone.get(c.shift_id ?? -1) ?? 'bg-slate-100 text-slate-800'
        }`}
      >
        <span className="block truncate font-medium">{text}</span>
        {!off && !c.leave && c.start && c.end && <span className="block truncate opacity-80">{short(c.start)} – {short(c.end)}</span>}
        {c.rostered && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-current" />}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous week" onClick={() => setFrom(addDays(from, -7))} className={`${plainBtn} !px-2.5`}><ChevronLeft className="h-4 w-4" /></button>
          <h2 className="min-w-0 flex-1 text-center text-[15px] font-semibold text-slate-900 sm:min-w-[210px] sm:flex-none">{formatDay(from).date.replace(/ \d{4}$/, '')} – {formatDay(to).date}</h2>
          <button type="button" aria-label="Next week" onClick={() => setFrom(addDays(from, 7))} className={`${plainBtn} !px-2.5`}><ChevronRight className="h-4 w-4" /></button>
          {from !== startOfWeek(today) && <button type="button" onClick={() => setFrom(startOfWeek(today))} className={plainBtn}>Today</button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:flex">
          {isAdmin && (
            <select aria-label="Department" value={dep} onChange={(e) => setDep(e.target.value)} className={`${inputCls} lg:w-52`}>
              <option value="">All departments</option>
              {departments.map((d) => <option key={d.dep_id} value={d.dep_id}>{d.name}</option>)}
            </select>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input aria-label="Search employees" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name or code" className={`${inputCls} pl-9 lg:w-60`} />
          </div>
        </div>
      </div>

      {notice && <DoneNote onClose={() => setNotice(null)}>{notice}</DoneNote>}

      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[rgb(var(--ac-main-rgb,91_76_248)/0.08)] px-4 py-2.5 text-[13px] text-slate-800">
          <span className="font-medium">{picked.length} {picked.length === 1 ? 'person' : 'people'} selected</span>
          {openDates.length ? (
            <button type="button" onClick={() => setTarget({ empIds: picked, dates: openDates, title: `${picked.length} ${picked.length === 1 ? 'person' : 'people'}` })} className={primaryBtn}>Assign shift</button>
          ) : (
            <span className="text-slate-600">This week is over and can no longer be planned.</span>
          )}
          <button type="button" onClick={() => setPicked([])} className={plainBtn}>Clear</button>
        </div>
      )}

      <div className={`${cardCls} ${roster.isPlaceholderData ? 'opacity-60' : ''}`}>
        {shown.length === 0 ? (
          <ListState loading={roster.isLoading} error={roster.isError ? parseApiError(roster.error, 'The roster could not be loaded.').message : null} onRetry={() => roster.refetch()} empty={search || dep ? 'Nobody matches.' : 'Nobody reports to you yet.'} />
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[980px] table-fixed">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="w-[230px] py-2.5 pl-5 pr-2 text-left font-semibold">
                      <label className="flex items-center gap-3">
                        <input type="checkbox" aria-label="Select everybody on this page" checked={allPicked} onChange={() => setPicked(allPicked ? [] : shown.map((r) => r.emp_id))} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" />
                        Employee
                      </label>
                    </th>
                    {dates.map((d) => (
                      <th key={d} className={`px-1 py-2.5 text-center font-semibold ${d === today ? 'text-[color:var(--ac-main,#5B4CF8)]' : ''}`}>{formatDay(d).weekday} {Number(d.slice(8))}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((r) => (
                    <tr key={r.emp_id}>
                      <td className="py-1.5 pl-5 pr-2">
                        <label className="flex items-center gap-3">
                          <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.emp_id)} onChange={() => setPicked((p) => (p.includes(r.emp_id) ? p.filter((x) => x !== r.emp_id) : [...p, r.emp_id]))} className="h-4 w-4 shrink-0 accent-[color:var(--ac-main,#5B4CF8)]" />
                          <Avatar name={r.name} size={28} />
                          <span className="min-w-0"><span className="block truncate text-[13px] font-medium text-slate-900">{r.name}</span><span className="block truncate text-xs text-slate-500">{r.department ?? r.employee_code}</span></span>
                        </label>
                      </td>
                      {r.days.map((c) => <td key={c.date} className="px-1 py-1.5">{cell(r, c)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-slate-100 lg:hidden">
              {shown.map((r) => (
                <li key={r.emp_id} className="px-4 py-3.5">
                  <label className="flex items-center gap-3">
                    <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.emp_id)} onChange={() => setPicked((p) => (p.includes(r.emp_id) ? p.filter((x) => x !== r.emp_id) : [...p, r.emp_id]))} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" />
                    <Avatar name={r.name} size={28} />
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{r.name}</span><span className="block truncate text-xs text-slate-500">{r.department ?? r.employee_code}</span></span>
                  </label>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {r.days.map((c) => (
                      <div key={c.date} className="min-w-0">
                        <p className={`mb-1 text-xs ${c.date === today ? 'font-semibold text-[color:var(--ac-main,#5B4CF8)]' : 'text-slate-500'}`}>{formatDay(c.date).weekday} {Number(c.date.slice(8))}</p>
                        {cell(r, c)}
                      </div>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {rows.length > 10 && <Pagination page={Math.min(page, last)} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={setPageSize} pageSizes={[10, 20, 50]} />}
          </>
        )}
      </div>
      <p className="text-xs text-slate-500">A dot marks a day that was set in the roster. Every other day follows the usual shift and the weekly off of the company.</p>

      {target && (
        <AssignPanel
          target={target}
          shifts={roster.data?.shifts ?? []}
          onClose={() => setTarget(null)}
          onDone={(m) => {
            setNotice(m);
            setPicked([]);
          }}
        />
      )}
    </div>
  );
};

const AssignPanel: React.FC<{
  target: Target;
  shifts: Array<{ shift_id: number; shift_name: string; start_time: string; end_time: string }>;
  onClose: () => void;
  onDone: (message: string) => void;
}> = ({ target, shifts, onClose, onDone }) => {
  const [set, setSet] = useState(shifts[0] ? String(shifts[0].shift_id) : 'off');
  const [dates, setDates] = useState(target.dates);
  const refresh = useRefreshRequests();
  const save = useMutation({
    mutationFn: () =>
      attendanceAdminApi.saveRoster({ emp_ids: target.empIds, dates, ...(set === 'off' || set === 'usual' ? { set } : { set: 'shift' as const, shift_id: Number(set) }) }),
    onSuccess: (r) => {
      refresh();
      onDone(`Roster saved: ${r.saved} ${r.saved === 1 ? 'day' : 'days'}.`);
      onClose();
    },
  });
  return (
    <SidePanel
      title="Assign shift"
      subtitle={target.title}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {save.isError && <ErrorNote>{parseApiError(save.error, 'The roster could not be saved.').message}</ErrorNote>}
          <div className="flex gap-3 sm:justify-end">
            <button type="button" onClick={onClose} className={`${plainBtn} flex-1 sm:flex-none`}>Cancel</button>
            <button type="button" disabled={save.isPending || dates.length === 0} onClick={() => save.mutate()} className={`${primaryBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Save roster</button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label="Shift" htmlFor="ro-shift" hint={set === 'usual' ? 'Takes the plan away: the usual shift and weekly off count again.' : undefined}>
          <select id="ro-shift" value={set} onChange={(e) => setSet(e.target.value)} className={inputCls}>
            {shifts.map((s) => <option key={s.shift_id} value={s.shift_id}>{`${s.shift_name} (${clock12(s.start_time)} – ${clock12(s.end_time)})`}</option>)}
            <option value="off">Week off</option>
            <option value="usual">Back to the usual shift</option>
          </select>
        </Field>
        {target.dates.length > 1 && (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-slate-700">Days</legend>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {target.dates.map((d) => (
                <label key={d} className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 text-[13px] text-slate-800">
                  <input type="checkbox" checked={dates.includes(d)} onChange={() => setDates((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" />
                  {formatDay(d).weekday}, {formatDay(d).date}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </SidePanel>
  );
};
