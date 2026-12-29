import React from 'react';
import { Briefcase, Home, MapPin } from 'lucide-react';
import type { ApprovalFlow, AttendanceRegularization } from '../types/attendance.types';

const STATUS_STYLES: Record<string, { pill: string; dot: string }> = {
  approved: { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-100', dot: 'bg-emerald-500' },
  rejected: { pill: 'bg-rose-50 text-rose-700 ring-rose-100', dot: 'bg-rose-500' },
  cancelled: { pill: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
  pending: { pill: 'bg-amber-50 text-amber-700 ring-amber-100', dot: 'bg-amber-500' },
};

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ${s.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
};

/** "2026-10-20" → { date: "20 Oct 2026", weekday: "Tue" } */
export function formatDay(workDate: string): { date: string; weekday: string } {
  const [y, m, d] = workDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    date: dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    weekday: dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
  };
}

const clock = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
};

/**
 * The day as it will be once approved: "09:40 AM → 06:00 PM". A time the employee asked for is dark and bold;
 * a punch already on record that they did not ask to change is grey (hover says so); "—" means nothing is recorded.
 */
export const RequestedTimes: React.FC<{ r: AttendanceRegularization }> = ({ r }) => {
  const part = (requested?: string | null, recorded?: string | null, what = 'punch') => {
    const asked = clock(requested);
    if (asked) return <span className="font-semibold text-slate-900" title={`Requested ${what}`}>{asked}</span>;
    const had = clock(recorded);
    if (had) return <span className="text-slate-500" title={`Already recorded ${what}, not changed`}>{had}</span>;
    return <span className="text-slate-300" title={`No ${what} recorded`}>—</span>;
  };
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      {part(r.requestedCheckInAt, r.currentCheckInAt, 'check-in')}
      <span className="text-slate-300">→</span>
      {part(r.requestedCheckOutAt, r.currentCheckOutAt, 'check-out')}
    </span>
  );
};

export const submittedOn = (r: AttendanceRegularization) =>
  r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—';

/** Small bordered type chip */
export const TypeChip: React.FC<{ type: string }> = ({ type }) => (
  <span className="inline-flex rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{type}</span>
);

const PLACES: Record<string, { icon: React.ElementType; label: string; cls: string }> = {
  'Work From Home': { icon: Home, label: 'WFH', cls: 'bg-sky-100 text-sky-800' },
  Remote: { icon: MapPin, label: 'REMOTE', cls: 'bg-teal-100 text-teal-800' },
  'On Duty': { icon: Briefcase, label: 'ON DUTY', cls: 'bg-indigo-100 text-indigo-800' },
};

/** The WFH / Remote / On duty tag of a day; nothing for the office */
export const workPlace = (mode?: string | null): React.ReactNode => {
  const p = mode ? PLACES[mode] : undefined;
  if (!p) return null;
  const Icon = p.icon;
  return (
    <span title={mode!} className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${p.cls}`}>
      <Icon className="h-3 w-3" />
      {p.label}
    </span>
  );
};

export const APPROVAL_FLOW_LABEL: Record<ApprovalFlow, string> = {
  manager_hr: 'Reporting manager, then HR',
  manager: 'Reporting manager',
  hr: 'HR',
};

/** What to tell the approver once the server has answered */
export const decisionMessage = (r: AttendanceRegularization): string => {
  if (r.status === 'approved') return `${r.requestId} is approved and the attendance is corrected.`;
  if (r.status === 'rejected') return `${r.requestId} is rejected. ${r.employeeName ?? 'The employee'} has been told why.`;
  return `${r.requestId} is approved by you${r.pendingWith ? ` and now waits for ${r.pendingWith}` : ''}.`;
};
