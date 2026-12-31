import React, { useState } from 'react';
import { AlertCircle, House } from 'lucide-react';
import { Spinner } from '@/shared/ui/Loader';
import { parseApiError } from '@/shared/utils/api-error';
import { useGrantRemoteAccess, useRemoteAccess, useRevokeRemoteAccess } from '@/features/settings/api/network-access.api';
import { endOfDay, formatDateTime, lastDayOf } from '@/features/settings/utils/network-access';

const PERIODS = [
  { label: 'Today', days: 1 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
];

const button = 'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
const secondary = `${button} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const field =
  'mt-1.5 h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** Admin only: lets this employee use the app outside the office until a day, and ends it. */
export const RemoteAccessCard: React.FC<{ empId: number }> = ({ empId }) => {
  const { data, error: loadError } = useRemoteAccess(empId);
  const grant = useGrantRemoteAccess();
  const revoke = useRevokeRemoteAccess();
  const [editing, setEditing] = useState(false);
  const [lastDay, setLastDay] = useState(() => lastDayOf(1));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const until = data?.remote_access_until ? new Date(data.remote_access_until) : null;
  const active = until !== null && until.getTime() > Date.now();
  const busy = grant.isPending || revoke.isPending;

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      setEditing(false);
      setReason('');
    } catch (err) {
      setError(parseApiError(err, 'Could not change the access.').message);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const end = endOfDay(lastDay);
    if (!end || end.getTime() <= Date.now()) return setError('Choose today or a later day.');
    void run(() => grant.mutateAsync({ empId, until: end.toISOString(), reason: reason.trim() }));
  };

  const status = !data
    ? 'Checking access…'
    : data.is_admin
      ? 'Admins can use the app from anywhere.'
      : active
        ? `Can use the app from anywhere until ${formatDateTime(until)}.`
        : 'Can use the app from the office network only, when blocking is on.';

  return (
    <section aria-label="Work from home access" className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs md:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
            <House className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">Work from home access</h3>
            <p className="mt-0.5 text-sm text-slate-600">{loadError ? parseApiError(loadError).message : status}</p>
          </div>
        </div>
        {data && !data.is_admin && !editing && (
          <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
            <button type="button" disabled={busy} onClick={() => { setEditing(true); setError(null); setLastDay(lastDayOf(1)); }} className={secondary}>
              {active ? 'Change end date' : 'Give access'}
            </button>
            {active && (
              <button type="button" disabled={busy} onClick={() => void run(() => revoke.mutateAsync(empId))} className={`${button} border border-red-200 bg-white text-red-700 hover:bg-red-50`}>
                {revoke.isPending && <Spinner className="h-4 w-4" />} End access
              </button>
            )}
          </div>
        )}
      </div>

      {editing && (
        <form onSubmit={save} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick periods">
            {PERIODS.map((p) => {
              const day = lastDayOf(p.days);
              return (
                <button
                  key={p.days}
                  type="button"
                  aria-pressed={lastDay === day}
                  onClick={() => setLastDay(day)}
                  className={`h-10 cursor-pointer rounded-full border px-4 text-sm font-semibold ${lastDay === day ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block min-w-0 text-sm font-medium text-slate-700">
              Last day
              <input type="date" required value={lastDay} min={lastDayOf(1)} max={lastDayOf(365)} onChange={(e) => setLastDay(e.target.value)} className={field} />
            </label>
            <label className="block min-w-0 text-sm font-medium text-slate-700">
              Reason (optional)
              <input type="text" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} className={field} />
            </label>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={secondary}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={`${button} bg-blue-600 text-white hover:bg-blue-700`}>
              {grant.isPending && <Spinner className="h-4 w-4" />} Save access
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="min-w-0">{error}</span>
        </p>
      )}
    </section>
  );
};
