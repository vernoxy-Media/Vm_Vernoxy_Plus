import { stoppedNote, timerRunner } from '../../domain/services/work-time';
import type { TimerPauseReason } from '../../domain/ports/task-timer.repository.port';
import { recordTimerSessionTx } from './work-log-sync.helper';

/** Columns a timer pause needs, for `tasks.findUnique({ select })`. */
export const TIMER_TASK_SELECT = {
  task_id: true,
  task_code: true,
  title: true,
  stage: true,
  is_timer_running: true,
  timer_started_at: true,
  timer_started_by: true,
  work_logs: true,
  actual_minutes: true,
  qa_assignee_id: true,
  lead_employee_id: true,
  issue_type_lookup: { select: { code: true } },
  task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
} as const;

export interface TimerTaskRow {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  is_timer_running: boolean;
  timer_started_at: Date | null;
  timer_started_by: number | null;
  work_logs: unknown;
  actual_minutes: number | null;
  qa_assignee_id: number | null;
  lead_employee_id: number | null;
  issue_type_lookup: { code: string } | null;
  task_assignees: Array<{ employee_id: number }>;
}

const REASON_TEXT: Record<TimerPauseReason, string> = {
  break: 'paused for a break',
  punch_out: 'stopped at punch-out',
  switched: 'paused because another task was started',
  max_session: 'stopped automatically after a full working day',
  day_end: 'stopped automatically at the end of the day',
};

/**
 * Stops a running timer at `endedAt` and logs the session (sessions under 30 s are not logged).
 * `reason` marks a pause the system made (break, punch-out, another task started, forgotten timer);
 * a pause by the person leaves it empty. Returns the minutes logged.
 */
export async function pauseRunningTimerTx(
  tx: any,
  task: TimerTaskRow,
  actor: { id: number; name: string },
  endedAt: Date,
  opts: { note?: string | null; reason?: TimerPauseReason | null } = {},
): Promise<{ loggedMinutes: number }> {
  if (!task.is_timer_running) return { loggedMinutes: 0 };
  const startedAt = task.timer_started_at ? new Date(task.timer_started_at) : null;
  const elapsedSeconds = startedAt ? Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000)) : 0;

  const fallbackRunner = timerRunner(task.work_logs);
  const runnerId = task.timer_started_by ?? fallbackRunner?.id ?? actor.id;
  const runner = { id: runnerId, name: fallbackRunner?.name || actor.name };
  const reasonNote = opts.reason ? `Timer ${REASON_TEXT[opts.reason]}` : null;
  const noteText = stoppedNote(opts.note ?? reasonNote, runner, actor);

  const session = await recordTimerSessionTx(tx, {
    taskId: task.task_id,
    actorEmpId: actor.id,
    startedByEmpId: runnerId,
    stage: task.stage,
    qaAssigneeId: task.qa_assignee_id ?? null,
    assigneeIds: task.task_assignees.map((a) => a.employee_id),
    leadEmployeeId: task.lead_employee_id ?? null,
    issueTypeCode: task.issue_type_lookup?.code ?? null,
    startedAt: task.timer_started_at,
    endedAt,
    elapsedSeconds,
    note: noteText,
  });

  await tx.tasks.update({
    where: { task_id: task.task_id },
    data: {
      actual_minutes: session.newActualMinutes,
      is_timer_running: false,
      timer_started_at: null,
      timer_started_by: null,
      timer_paused_reason: opts.reason ?? null,
      timer_paused_at: opts.reason ? endedAt : null,
      timer_paused_by: opts.reason ? runnerId : null,
      updated_by: actor.id,
      updated_at: new Date(),
    },
  });

  const base =
    session.loggedMinutes > 0
      ? `Work session paused (${session.loggedMinutes}m logged)`
      : `Work session paused (${elapsedSeconds}s elapsed, < 30s not logged)`;
  const summary = opts.reason ? `${base}: ${REASON_TEXT[opts.reason]}` : base;
  await tx.activity_logs.create({
    data: {
      entity_type: 'TASK',
      entity_id: task.task_id,
      event: 'edited',
      summary,
      details: { note: summary, ...(opts.reason ? { auto_pause_reason: opts.reason } : {}) },
      performed_by: actor.id,
    },
  });
  return { loggedMinutes: session.loggedMinutes };
}
