import React, { useMemo, useState } from 'react';
import { Home, MapPin, Search, Users } from 'lucide-react';
import { Avatar } from '@/shared/ui/Avatar';
import { useMyTeam } from '../hooks/use-attendance';
import { describeMinutes } from '../utils/attendance-metrics';
import { isoToLabel, minutesLabel } from '../utils/regularization-form';
import type { TeamMember, TeamMemberState } from '../types/attendance.types';
import { LoadingText } from '@/shared/ui/Loader';

const STATE: Record<TeamMemberState, { label: string; cls: string }> = {
  working: { label: 'In', cls: 'bg-emerald-50 text-emerald-700' },
  on_break: { label: 'On break', cls: 'bg-amber-50 text-amber-700' },
  done: { label: 'Clocked out', cls: 'bg-slate-100 text-slate-600' },
  not_in: { label: 'Not in yet', cls: 'bg-rose-50 text-rose-700' },
  on_leave: { label: 'On leave', cls: 'bg-statusviolet-50 text-statusviolet-700' },
  weekly_off: { label: 'Weekly off', cls: 'bg-slate-100 text-slate-500' },
  holiday: { label: 'Holiday', cls: 'bg-slate-100 text-slate-500' },
};

const isIn = (m: TeamMember) => m.state === 'working' || m.state === 'on_break' || m.state === 'done';
const isRemote = (m: TeamMember) => Boolean(m.check_in_mode && m.check_in_mode !== 'Web');
const FILTERS = {
  all: { label: 'Team', test: () => true },
  in: { label: 'In', test: isIn },
  not_in: { label: 'Not in yet', test: (m: TeamMember) => m.state === 'not_in' },
  late: { label: 'Late', test: (m: TeamMember) => m.late_minutes > 0 },
  on_leave: { label: 'On leave', test: (m: TeamMember) => m.state === 'on_leave' },
  remote: { label: 'Remote / WFH', test: isRemote },
} as const;
type Filter = keyof typeof FILTERS;

/** Who of my direct reports is in, late, away or working from home today */
export const MyTeamPanel: React.FC<{ onOpen: (m: { emp_id: number; name: string }) => void; onOpenApprovals: () => void }> = ({ onOpen, onOpenApprovals }) => {
  const { data, isLoading, isError, refetch } = useMyTeam();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.members ?? []).filter((m) => FILTERS[filter].test(m) && (!q || `${m.name} ${m.employee_code ?? ''} ${m.designation ?? ''}`.toLowerCase().includes(q)));
  }, [data, filter, search]);

  if (isLoading) return <p className="py-20 text-center text-sm text-slate-500"><LoadingText>Loading your team…</LoadingText></p>;
  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-600">
        Your team could not be loaded.{' '}
        <button type="button" onClick={() => refetch()} className="font-semibold text-[color:var(--ac-main,#5B4CF8)] hover:underline cursor-pointer">Try again</button>
      </div>
    );
  }

  const count = (f: Filter) => data.members.filter(FILTERS[f].test).length;
  const times = (m: TeamMember) => (m.check_in_at ? `${isoToLabel(m.check_in_at)} – ${isoToLabel(m.check_out_at) ?? 'now'}` : '—');
  const place = (m: TeamMember) =>
    isRemote(m) ? (
      <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
        {m.check_in_mode === 'Remote' ? <MapPin className="h-3 w-3" /> : <Home className="h-3 w-3" />}
        {m.check_in_mode === 'Remote' ? 'Remote' : 'WFH'}
      </span>
    ) : null;
  const state = (m: TeamMember) => (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATE[m.state].cls}`}>
      {m.state === 'on_leave' && m.leave_type ? m.leave_type : STATE[m.state].label}
    </span>
  );
  const late = (m: TeamMember) => (m.late_minutes > 0 ? <span className="font-medium text-rose-600">{describeMinutes(m.late_minutes)} late</span> : m.check_in_at ? <span className="text-emerald-700">On time</span> : <span className="text-slate-300">—</span>);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">My team today</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">
            Last 30 days: {minutesLabel(data.stats.avg_minutes)} average a day{data.stats.on_time_pct !== null && `, ${data.stats.on_time_pct}% on time`}
          </p>
        </div>
        {data.pending_approvals > 0 && (
          <button type="button" onClick={onOpenApprovals} className="min-h-[40px] self-start rounded-lg bg-[color:var(--ac-main,#5B4CF8)] px-4 text-[13px] font-semibold text-white hover:bg-[color:var(--ac-dark,#4338CA)] cursor-pointer">
            Review {data.pending_approvals} {data.pending_approvals === 1 ? 'request' : 'requests'}
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E8EF] bg-white">
        <div role="group" aria-label="Filter the team" className="grid grid-cols-3 border-b border-slate-200 sm:grid-cols-6">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`px-4 py-3 text-left transition cursor-pointer ${filter === f ? 'bg-[rgb(var(--ac-main-rgb,91_76_248)/0.08)]' : 'hover:bg-slate-50'}`}
            >
              <span className="block text-xl font-semibold tabular-nums text-slate-900">{count(f)}</span>
              <span className={`block text-xs ${filter === f ? 'font-semibold text-[color:var(--ac-main,#5B4CF8)]' : 'text-slate-500'}`}>{FILTERS[f].label}</span>
            </button>
          ))}
        </div>

        {data.members.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <Users className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">Nobody reports to you yet</p>
            <p className="mt-1 text-xs text-slate-500">A person appears here once you are set as their reporting manager.</p>
          </div>
        ) : (
          <>
            <div className="relative border-b border-slate-100 px-4 py-3">
              <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input aria-label="Search the team" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or code" className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-[13px] text-slate-800 focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none sm:max-w-xs" />
            </div>

            {rows.length === 0 && <p className="py-12 text-center text-sm text-slate-500">Nobody matches.</p>}

            {rows.length > 0 && (
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#F8FAFC] text-xs text-slate-500">
                    <tr>{['Employee', 'Status', 'In – out', 'Arrival', 'Worked'].map((h) => <th key={h} className="px-4 py-2.5 font-semibold first:pl-5">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.emp_id} className="border-t border-slate-100 hover:bg-slate-50/70">
                        <td className="py-2.5 pl-5 pr-4">
                          <button type="button" onClick={() => onOpen(m)} className="flex items-center gap-2.5 text-left cursor-pointer">
                            <Avatar name={m.name} size={32} />
                            <span className="min-w-0">
                              <span className="block font-semibold text-slate-900 hover:underline">{m.name}</span>
                              <span className="block text-xs text-slate-500">{[m.employee_code, m.designation].filter(Boolean).join(' · ')}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-2.5"><span className="inline-flex items-center gap-1.5">{state(m)}{place(m)}</span></td>
                        <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-700">{times(m)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5">{late(m)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-700">{m.check_in_at ? minutesLabel(m.worked_minutes) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((m) => (
                <li key={m.emp_id}>
                  <button type="button" onClick={() => onOpen(m)} className="flex w-full items-start gap-3 px-4 py-3.5 text-left active:bg-slate-50">
                    <Avatar name={m.name} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">{m.name}</span>
                        {state(m)}
                      </span>
                      {m.check_in_at && (
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-slate-600">
                          <span>{times(m)}</span>
                          <span>{minutesLabel(m.worked_minutes)}</span>
                          {late(m)}
                          {place(m)}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};
