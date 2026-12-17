import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pause, Play, X, Timer } from 'lucide-react';
import { onTimerChanged, useMyTimer } from '../hooks/use-my-timer';
import { elapsedSeconds, formatTimerClock, pausedOthersMessage, pausedReasonText } from '../utils/my-timer';

const taskLink = (taskId: number) => `/my-tasks?task=${taskId}`;

/**
 * The running task timer in the top bar, on every page (Jira/Tempo style): one timer per person, ticking live,
 * with Pause. After a break or clock-out paused it, it offers a one-click Resume instead.
 */
export const TimerChip: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const navigate = useNavigate();
  const { running, resumable, offsetMs, pause, resume, dismiss } = useMyTimer();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = running[0] ?? null;

  useEffect(() => {
    if (!timer) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer?.task_id, timer?.timer_started_at]);

  // "TASK-12 paused" when starting another task stopped it
  useEffect(
    () =>
      onTimerChanged(({ paused }) => {
        const text = pausedOthersMessage(paused);
        if (text) setMessage(text);
      }),
    [],
  );
  useEffect(() => {
    if (!message && !error) return;
    const id = window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 6000);
    return () => window.clearTimeout(id);
  }, [message, error]);

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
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

  const toast = (message || error) && (
    <div
      role="status"
      data-testid="timer-chip-toast"
      className={`absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg ${
        error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white text-slate-700'
      }`}
    >
      {error ?? message}
    </div>
  );

  if (timer) {
    const code = timer.task_code || `#${timer.task_id}`;
    const clock = formatTimerClock(elapsedSeconds(timer.timer_started_at, nowMs, offsetMs));
    return (
      <div className="relative" data-testid="timer-chip">
        <div
          className="flex h-10 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 pl-2.5 pr-1 text-emerald-900 shadow-sm"
          title={`${code} · ${timer.title}${timer.as_tester ? ' (testing)' : ''}`}
        >
          <button
            type="button"
            onClick={() => navigate(taskLink(timer.task_id))}
            className="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg py-1 pr-1 text-left hover:opacity-80"
            aria-label={`Open ${code}`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {!compact && <span className="max-w-[110px] truncate font-mono text-xs font-bold">{code}</span>}
            {!compact && timer.as_tester && (
              <span className="rounded bg-violet-100 px-1 text-[10px] font-bold text-violet-700">QA</span>
            )}
            <span className="font-mono text-xs font-semibold tabular-nums" data-testid="timer-chip-clock">
              {clock}
            </span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => pause(timer.task_id))}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            title={`Pause ${code}`}
            aria-label={`Pause ${code}`}
          >
            <Pause className="h-3.5 w-3.5 fill-current" />
          </button>
        </div>
        {toast}
      </div>
    );
  }

  if (resumable) {
    const code = resumable.task_code || `#${resumable.task_id}`;
    return (
      <div className="relative" data-testid="timer-chip-resume">
        <div
          className="flex h-10 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 pl-2.5 pr-1 text-amber-900 shadow-sm"
          title={`${code} · ${resumable.title} was ${pausedReasonText(resumable.reason)}`}
        >
          <Timer className="h-4 w-4 shrink-0 text-amber-600" />
          {!compact && (
            <span className="max-w-[170px] truncate text-xs">
              <b className="font-mono">{code}</b> paused
            </span>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => resume(resumable.task_id))}
            className="ml-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-amber-500 px-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
          >
            <Play className="h-3 w-3 fill-current" /> Resume
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => dismiss(resumable.task_id))}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 disabled:opacity-50"
            title="Don't resume"
            aria-label="Don't resume"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {toast}
      </div>
    );
  }

  return toast ? <div className="relative">{toast}</div> : null;
};
