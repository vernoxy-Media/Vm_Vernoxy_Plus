import { defaultWorkLogCategory, roundTimerSecondsToMinutes } from '../../domain/services/work-time';
import type { WorkLogCategory } from '../../domain/entities/task-work-log.entity';

export interface RecordTimerSessionParams {
  taskId: number;
  actorEmpId: number;
  startedByEmpId: number;
  stage: string;
  qaAssigneeId: number | null;
  assigneeIds: number[];
  leadEmployeeId: number | null;
  issueTypeCode?: string | null;
  startedAt: Date | null;
  endedAt: Date;
  elapsedSeconds: number;
  note?: string | null;
}

export interface RecordTimerSessionResult {
  loggedMinutes: number;
  workLogId: number | null;
  category: WorkLogCategory;
  newActualMinutes: number;
}

/**
 * Recomputes tasks.actual_minutes = SUM(task_work_logs.duration_minutes) inside the active transaction.
 */
export async function recomputeTaskActualMinutesTx(tx: any, taskId: number): Promise<number> {
  const rows: Array<{ total: number }> = await tx.$queryRaw`
    SELECT COALESCE(SUM(duration_minutes), 0)::int AS total
    FROM task_work_logs
    WHERE task_id = ${taskId} AND deleted_at IS NULL
  `;
  return rows[0]?.total ?? 0;
}

export async function hasQaFailOrReopenHistoryTx(
  tx: any,
  taskId: number,
): Promise<{ hasQaFailHistory: boolean; hasReopenHistory: boolean; taskTypeCode: string | null }> {
  const rows: Array<{ has_qa_fail: boolean; has_reopen: boolean; task_type_code: string | null }> = await tx.$queryRaw`
    SELECT
      EXISTS(
        SELECT 1 FROM activity_logs
        WHERE entity_type = 'TASK'
          AND entity_id = ${taskId}
          AND event = 'rejected'
          AND details->>'from_stage' = 'in_qa'
      ) AS has_qa_fail,
      EXISTS(
        SELECT 1 FROM activity_logs
        WHERE entity_type = 'TASK'
          AND entity_id = ${taskId}
          AND event = 'reopened'
      ) AS has_reopen,
      (SELECT ml.code FROM tasks t JOIN master_lookup ml ON ml.lookup_id = t.task_type_id WHERE t.task_id = ${taskId}) AS task_type_code
  `;
  return {
    hasQaFailHistory: Boolean(rows[0]?.has_qa_fail),
    hasReopenHistory: Boolean(rows[0]?.has_reopen),
    taskTypeCode: rows[0]?.task_type_code ?? null,
  };
}

/**
 * Inserts a timer-sourced task_work_logs row if elapsedSeconds >= 30s,
 * and returns the updated SUM(duration_minutes) for tasks.actual_minutes.
 */
export async function recordTimerSessionTx(
  tx: any,
  params: RecordTimerSessionParams,
): Promise<RecordTimerSessionResult> {
  const loggedMinutes = roundTimerSecondsToMinutes(params.elapsedSeconds);
  const hist = await hasQaFailOrReopenHistoryTx(tx, params.taskId);
  const category = defaultWorkLogCategory({
    stage: params.stage,
    qaAssigneeId: params.qaAssigneeId,
    actorEmpId: params.startedByEmpId,
    assigneeIds: params.assigneeIds,
    leadEmployeeId: params.leadEmployeeId,
    issueTypeCode: params.issueTypeCode ?? null,
    taskTypeCode: hist.taskTypeCode,
    hasQaFailHistory: hist.hasQaFailHistory,
    hasReopenHistory: hist.hasReopenHistory,
  });

  if (loggedMinutes <= 0) {
    const currentActual = await recomputeTaskActualMinutesTx(tx, params.taskId);
    return {
      loggedMinutes: 0,
      workLogId: null,
      category,
      newActualMinutes: currentActual,
    };
  }

  const startedAt =
    params.startedAt && params.startedAt <= params.endedAt
      ? params.startedAt
      : new Date(params.endedAt.getTime() - loggedMinutes * 60_000);

  const created = await tx.task_work_logs.create({
    data: {
      task_id: params.taskId,
      employee_id: params.startedByEmpId,
      category,
      started_at: startedAt,
      duration_minutes: loggedMinutes,
      description: params.note?.trim() || null,
      source: 'timer',
      created_by: params.actorEmpId,
    },
    select: { work_log_id: true },
  });

  const newActualMinutes = await recomputeTaskActualMinutesTx(tx, params.taskId);
  // Jira "Adjust automatically": a stored remaining estimate goes down by the time logged (never below 0).
  // A NULL remaining keeps following max(original - logged, 0) by itself.
  await tx.$executeRaw`
    UPDATE tasks
    SET remaining_estimate_minutes = GREATEST(0, remaining_estimate_minutes - ${loggedMinutes})
    WHERE task_id = ${params.taskId} AND remaining_estimate_minutes IS NOT NULL AND stage <> 'completed'
  `;

  return {
    loggedMinutes,
    workLogId: created.work_log_id,
    category,
    newActualMinutes,
  };
}
