import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play, Timer, X } from 'lucide-react';
import { useMyTimer } from '@/features/tasks/hooks/use-my-timer';
import {
  elapsedSeconds,
  formatTimerClock,
  pausedReasonText,
} from '@/features/tasks/utils/my-timer';
import { CARD } from './dashboard-ui';

/**
 * "Current timer" on the home dashboard: the task the person is tracking time on right now, or the one a
 * break / clock-out paused, with one-click Pause or Resume. Renders nothing when no timer is involved.
 */
export const CurrentTimerCard: React.FC = () => {
  const { running, resumable, offsetMs, pause, resume, dismiss } = useMyTimer();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = running[0] ?? null;

  useEffect(() => {
    if (!timer) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer?.task_id]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const e = err as { detail?: string; message?: string };
      setError(e.detail || e.message || 'Could not update the timer');
    } finally {
      setBusy(false);
    }
  };

  if (!timer && !resumable) return null;

  const item = timer ?? resumable!;
  const code = item.task_code || `#${item.task_id}`;
  const tone = timer
    ? 'from-emerald-50 to-white ring-emerald-100'
    : 'from-amber-50 to-white ring-amber-100';

  return (
    <section
      aria-label="Current timer"
      data-testid="current-timer-card"
      className={`${CARD} bg-gradient-to-r ${tone} flex flex-col gap-3 p-4 ring-1 ring-inset sm:flex-row sm:items-center sm:justify-between sm:p-5`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            timer ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
          }`}
        >
          <Timer className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {timer ? (timer.as_tester ? 'Current timer · QA testing' : 'Current timer') : 'Timer paused'}
          </p>
          <Link to={`/my-tasks?task=${item.task_id}`} className="block truncate text-[15px] font-semibold text-slate-900 hover:text-blue-700">
            <span className="font-mono text-slate-500">{code}</span> {item.title}
          </Link>
          {!timer && resumable && (
            <p className="text-xs text-amber-800">
              {code} was {pausedReasonText(resumable.reason)}. Resume it to keep tracking time.
            </p>
          )}
          {error && <p className="text-xs text-rose-700">{error}</p>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {timer ? (
          <>
            <span className="font-mono text-2xl font-bold tabular-nums text-emerald-800" data-testid="current-timer-clock">
              {formatTimerClock(elapsedSeconds(timer.timer_started_at, nowMs, offsetMs))}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => pause(timer.task_id))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-sm font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
            >
              <Pause className="h-4 w-4 fill-current" /> Pause
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => resume(resumable!.task_id))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" /> Resume {code}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => dismiss(resumable!.task_id))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              title="Don't resume"
            >
              <X className="h-4 w-4" /> Dismiss
            </button>
          </>
        )}
      </div>
    </section>
  );
};
