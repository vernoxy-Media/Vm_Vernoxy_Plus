import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import {
  serverOffset,
  unwrap,
  mergeTimers,
  type MyTimerResponse,
  type PausedOtherTask,
} from '../utils/my-timer';

export const MY_TIMER_QUERY_KEY = ['my-timer'] as const;
const TIMER_CHANGED_EVENT = 'pulse:timer-changed';

export interface TimerChangedDetail {
  paused: PausedOtherTask[];
}

/**
 * Call after any Start / Pause / Finish of a work session, with the API response. It refreshes the top bar
 * timer and, when starting this task paused another one, lets the top bar say so ("TASK-12 paused").
 */
export function announceTimerChange(response?: unknown): void {
  if (typeof window === 'undefined') return;
  const body = unwrap<
    { paused_other_tasks?: PausedOtherTask[]; paused_other_bugs?: Array<{ bug_id: number; bug_code: string; title: string; logged_minutes: number }> } | undefined
  >(response);
  const paused = [
    ...(Array.isArray(body?.paused_other_tasks) ? body.paused_other_tasks : []),
    ...(Array.isArray(body?.paused_other_bugs) ? body.paused_other_bugs : []).map((b) => ({ task_id: b.bug_id, task_code: b.bug_code, title: b.title, logged_minutes: b.logged_minutes })),
  ];
  window.dispatchEvent(new CustomEvent<TimerChangedDetail>(TIMER_CHANGED_EVENT, { detail: { paused } }));
}

export function onTimerChanged(handler: (detail: TimerChangedDetail) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<TimerChangedDetail>).detail ?? { paused: [] });
  window.addEventListener(TIMER_CHANGED_EVENT, listener);
  return () => window.removeEventListener(TIMER_CHANGED_EVENT, listener);
}

/** A running or paused timer, as the top bar knows it. */
export interface TimerRef {
  kind: 'task' | 'bug';
  task_id: number;
  project_id?: number | null;
}

async function postSession(timer: TimerRef, action: 'start' | 'pause'): Promise<unknown> {
  const taskId = timer.task_id;
  if (timer.kind === 'bug') {
    return customFetch(`/api/v1/projects/${timer.project_id}/bugs/${taskId}/timer`, {
      method: 'PATCH',
      body: JSON.stringify({ action: action === 'start' ? 'resume' : 'pause' }),
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const init = {
    method: 'POST',
    body: JSON.stringify({ action }),
    headers: { 'Content-Type': 'application/json' },
  };
  try {
    return await customFetch(`/api/v1/my-tasks/${taskId}/work-session`, init);
  } catch (err) {
    // A timer an administrator started on a task they are not assigned to lives on the admin route
    const status = (err as { status?: number })?.status;
    if (status === 403 || status === 404) return customFetch(`/api/v1/admin/tasks/${taskId}/work-session`, init);
    throw err;
  }
}

/** The signed-in person's task timer: one runs at a time, and a break or clock-out pauses it. */
export function useMyTimer(enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: MY_TIMER_QUERY_KEY,
    enabled,
    queryFn: async () => {
      const fetchedAt = Date.now();
      const state = unwrap<MyTimerResponse>(await customFetch('/api/v1/my-timer'));
      return {
        ...mergeTimers(state),
        offsetMs: serverOffset(state?.server_time, fetchedAt),
      };
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  useEffect(
    () => onTimerChanged(() => void queryClient.invalidateQueries({ queryKey: MY_TIMER_QUERY_KEY })),
    [queryClient],
  );

  const afterChange = useCallback(
    async (response: unknown) => {
      announceTimerChange(response);
      // Boards, drawers and lists that show this task's timer
      await queryClient.invalidateQueries({
        predicate: (q) => q.queryKey.some((k) => typeof k === 'string' && /task|calendar|my-timer/i.test(k)),
      });
    },
    [queryClient],
  );

  const pause = useCallback(async (timer: TimerRef) => afterChange(await postSession(timer, 'pause')), [afterChange]);
  const resume = useCallback(async (timer: TimerRef) => afterChange(await postSession(timer, 'start')), [afterChange]);
  const dismiss = useCallback(
    async (timer: TimerRef) => {
      await customFetch('/api/v1/my-timer/dismiss-resume', {
        method: 'POST',
        body: JSON.stringify(timer.kind === 'bug' ? { bug_id: timer.task_id } : { task_id: timer.task_id }),
        headers: { 'Content-Type': 'application/json' },
      });
      await queryClient.invalidateQueries({ queryKey: MY_TIMER_QUERY_KEY });
    },
    [queryClient],
  );

  return {
    running: query.data?.running ?? [],
    resumable: query.data?.resumable ?? null,
    offsetMs: query.data?.offsetMs ?? 0,
    isLoading: query.isLoading,
    pause,
    resume,
    dismiss,
  };
}
