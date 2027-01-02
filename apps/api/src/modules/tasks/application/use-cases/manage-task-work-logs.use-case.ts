import type { TaskEntity } from '../../domain/entities/task.entity';
import type { WorkLogCategory } from '../../domain/entities/task-work-log.entity';
import {
  AssigneeValidationError,
  TaskPermissionDeniedError,
  TaskWorkLogNotFoundError,
} from '../../domain/errors/task.errors';
import type { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import type {
  TaskWorkLogRepositoryPort,
  WorkLogMutationResult,
  WorkLogRemainingInput,
} from '../../domain/ports/task-work-log.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import {
  DEFAULT_WORKING_HOURS,
  formatJiraDuration,
  parseJiraDuration,
  type WorkingHoursConfig,
} from '../../domain/services/duration-format';
import {
  MAX_ORIGINAL_ESTIMATE_MINUTES,
  MAX_REMAINING_ESTIMATE_MINUTES,
  type RemainingEstimateMode,
} from '../../domain/services/time-tracking-rules';
import { defaultWorkLogCategory } from '../../domain/services/work-time';
import type { CreateNotificationUseCase } from '../../../notifications/public-api';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export const WORK_LOG_CATEGORIES: readonly WorkLogCategory[] = ['development', 'qa', 'bug_fix'];
const CATEGORY_LABEL: Record<WorkLogCategory, string> = { development: 'Development', qa: 'QA', bug_fix: 'Bug-fix' };
const MAX_DESCRIPTION = 2000;
/** A started time a little ahead of the server clock is accepted (device clock drift). */
const FUTURE_TOLERANCE_MS = 2 * 60_000;

export interface WorkLogActor {
  actorEmpId: number;
  actorName: string;
  isAdmin: boolean;
}

export interface RemainingCommand {
  remaining_mode?: RemainingEstimateMode;
  remaining_duration?: string | null;
}

export interface CreateWorkLogCommand extends WorkLogActor, RemainingCommand {
  taskId: number;
  duration: string | number;
  started_at?: string | null;
  category?: WorkLogCategory | null;
  description?: string | null;
  reason?: string | null;
}

export interface UpdateWorkLogCommand extends WorkLogActor, RemainingCommand {
  taskId: number;
  workLogId: number;
  duration?: string | number;
  started_at?: string | null;
  category?: WorkLogCategory | null;
  description?: string | null;
  reason?: string | null;
}

export interface DeleteWorkLogCommand extends WorkLogActor, RemainingCommand {
  taskId: number;
  workLogId: number;
  reason?: string | null;
}

export interface WorkLogChangeResult extends WorkLogMutationResult {
  task: TaskEntity;
}

/**
 * Jira "Log work": manual create, edit and delete of task work logs.
 * Rules (Phase 3 plan §3): anyone who can see the issue logs their OWN work; the author, the project PM
 * and Admin edit/delete; on a Done issue only the PM/Admin, with a reason. Every change keeps
 * tasks.actual_minutes = SUM(logs) and alerts once when the estimate is first exceeded.
 */
export class ManageTaskWorkLogsUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly workLogRepo: TaskWorkLogRepositoryPort,
    private readonly taskRepo: TaskRepositoryPort,
    private readonly createNotification: CreateNotificationUseCase,
    private readonly settingsPort?: TimeTrackingSettingsPort,
  ) {}

  /** Category the dialog pre-selects for this person (rule E); they can still change it. */
  async defaultCategory(task: TaskEntity, actorEmpId: number): Promise<WorkLogCategory> {
    const hist = await this.workLogRepo.getCategoryHistory(task.task_id);
    return defaultWorkLogCategory({
      stage: task.stage,
      qaAssigneeId: task.qa_assignee_id ?? null,
      actorEmpId,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id ?? null,
      issueTypeCode: task.issue_type_code ?? null,
      taskTypeCode: hist.taskTypeCode ?? null,
      hasQaFailHistory: hist.hasQaFailHistory,
      hasReopenHistory: hist.hasReopenHistory,
    });
  }

  async create(cmd: CreateWorkLogCommand): Promise<WorkLogChangeResult> {
    const { task } = await this.getTaskDetail.execute(cmd.taskId, cmd.actorEmpId, cmd.isAdmin);
    const cfg = await this.settings();
    const completed = this.assertCompletedRule(task, cmd, cmd.reason);
    const minutes = this.parseSpent(cmd.duration, cfg);
    const startedAt = this.parseStartedAt(cmd.started_at) ?? new Date(Date.now() - minutes * 60_000);
    const category = cmd.category ? this.parseCategory(cmd.category) : await this.defaultCategory(task, cmd.actorEmpId);
    const description = this.parseDescription(cmd.description);

    const result = await this.workLogRepo.createWorkLog(
      {
        task_id: task.task_id,
        employee_id: cmd.actorEmpId,
        category,
        started_at: startedAt,
        duration_minutes: minutes,
        description,
        source: 'manual',
        actor_emp_id: cmd.actorEmpId,
        history_summary: `Logged ${formatJiraDuration(minutes, cfg)} (${CATEGORY_LABEL[category]})`,
        history_reason: completed ? cmd.reason!.trim() : null,
        allow_completed: completed,
      },
      this.parseRemaining(cmd, cfg),
    );
    return this.afterChange(result, cmd);
  }

  async update(cmd: UpdateWorkLogCommand): Promise<WorkLogChangeResult> {
    const { task } = await this.getTaskDetail.execute(cmd.taskId, cmd.actorEmpId, cmd.isAdmin);
    const log = await this.workLogRepo.findById(cmd.workLogId);
    if (!log || log.task_id !== task.task_id) throw new TaskWorkLogNotFoundError(cmd.workLogId);
    this.assertCanModify(task, log.employee_id, cmd);
    const completed = this.assertCompletedRule(task, cmd, cmd.reason);
    const cfg = await this.settings();

    const minutes = cmd.duration !== undefined ? this.parseSpent(cmd.duration, cfg) : undefined;
    const startedAt = cmd.started_at !== undefined ? this.parseStartedAt(cmd.started_at) ?? undefined : undefined;
    const category = cmd.category ? this.parseCategory(cmd.category) : undefined;
    const description = cmd.description !== undefined ? this.parseDescription(cmd.description) : undefined;

    const changes: string[] = [];
    if (minutes !== undefined && minutes !== log.duration_minutes) {
      changes.push(`${formatJiraDuration(log.duration_minutes, cfg)} → ${formatJiraDuration(minutes, cfg)}`);
    }
    if (category && category !== log.category) changes.push(`${CATEGORY_LABEL[log.category]} → ${CATEGORY_LABEL[category]}`);
    const owner = log.employee_id === cmd.actorEmpId ? '' : ` of ${log.employee_name}`;
    const summary = `Updated work log${owner}${changes.length ? ` (${changes.join(', ')})` : ''}`;

    const result = await this.workLogRepo.updateWorkLog(
      cmd.workLogId,
      {
        duration_minutes: minutes,
        started_at: startedAt,
        category,
        description,
        actor_emp_id: cmd.actorEmpId,
        history_summary: summary,
        history_reason: completed ? cmd.reason!.trim() : null,
        allow_completed: completed,
      },
      this.parseRemaining(cmd, cfg),
    );
    return this.afterChange(result, cmd);
  }

  async remove(cmd: DeleteWorkLogCommand): Promise<WorkLogChangeResult> {
    const { task } = await this.getTaskDetail.execute(cmd.taskId, cmd.actorEmpId, cmd.isAdmin);
    const log = await this.workLogRepo.findById(cmd.workLogId);
    if (!log || log.task_id !== task.task_id) throw new TaskWorkLogNotFoundError(cmd.workLogId);
    this.assertCanModify(task, log.employee_id, cmd);
    const completed = this.assertCompletedRule(task, cmd, cmd.reason);
    const cfg = await this.settings();
    const owner = log.employee_id === cmd.actorEmpId ? '' : ` of ${log.employee_name}`;

    const result = await this.workLogRepo.softDeleteWorkLog(
      cmd.workLogId,
      {
        actor_emp_id: cmd.actorEmpId,
        history_summary: `Deleted work log${owner} (${formatJiraDuration(log.duration_minutes, cfg)}, ${CATEGORY_LABEL[log.category]})`,
        history_reason: completed ? cmd.reason!.trim() : null,
        allow_completed: completed,
      },
      this.parseRemaining(cmd, cfg),
    );
    return this.afterChange(result, cmd);
  }

  // ── rules ────────────────────────────────────────────────────────────────────────────────────

  private isPm(task: TaskEntity, empId: number): boolean {
    return task.project_manager_id != null && task.project_manager_id === empId;
  }

  private assertCanModify(task: TaskEntity, authorId: number, actor: WorkLogActor): void {
    if (authorId === actor.actorEmpId || actor.isAdmin || this.isPm(task, actor.actorEmpId)) return;
    throw new TaskPermissionDeniedError('Only the author, the project manager or an Admin can change this work log.');
  }

  /** Returns true when the change targets a Done issue (and is allowed). */
  private assertCompletedRule(task: TaskEntity, actor: WorkLogActor, reason?: string | null): boolean {
    if (task.stage !== 'completed') return false;
    if (!actor.isAdmin && !this.isPm(task, actor.actorEmpId)) {
      throw new TaskPermissionDeniedError('This issue is Done. Only the project manager or an Admin can change its work log.');
    }
    if (!reason || !reason.trim()) {
      throw new AssigneeValidationError('A reason is required to change the work log of a Done issue.');
    }
    if (reason.trim().length > 500) throw new AssigneeValidationError('Reason must be at most 500 characters.');
    return true;
  }

  private parseSpent(raw: string | number, cfg: WorkingHoursConfig): number {
    const parsed = parseJiraDuration(raw, { allowZero: false, maxMinutes: MAX_ORIGINAL_ESTIMATE_MINUTES, config: cfg });
    if (!parsed.valid || !parsed.minutes) {
      throw new AssigneeValidationError(parsed.error ?? 'Enter the time spent, e.g. 2h 30m.');
    }
    return parsed.minutes;
  }

  private parseStartedAt(raw: string | null | undefined): Date | null {
    if (raw === undefined || raw === null || raw === '') return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) throw new AssigneeValidationError('Date started is not a valid date and time.');
    if (d.getTime() > Date.now() + FUTURE_TOLERANCE_MS) {
      throw new AssigneeValidationError('Date started cannot be in the future.');
    }
    return d;
  }

  private parseCategory(raw: string): WorkLogCategory {
    if (!(WORK_LOG_CATEGORIES as readonly string[]).includes(raw)) {
      throw new AssigneeValidationError('Category must be Development, QA or Rework / bug-fix.');
    }
    return raw as WorkLogCategory;
  }

  private parseDescription(raw: string | null | undefined): string | null {
    const text = (raw ?? '').replace(/\0/g, '').trim();
    if (text.length > MAX_DESCRIPTION) {
      throw new AssigneeValidationError(`Description must be at most ${MAX_DESCRIPTION} characters.`);
    }
    return text || null;
  }

  private parseRemaining(cmd: RemainingCommand, cfg: WorkingHoursConfig): WorkLogRemainingInput {
    const mode = cmd.remaining_mode ?? 'auto';
    if (!['auto', 'leave', 'set'].includes(mode)) {
      throw new AssigneeValidationError('Remaining estimate option must be auto, leave or set.');
    }
    if (mode !== 'set') return { mode };
    const parsed = parseJiraDuration(cmd.remaining_duration ?? '', {
      allowZero: true,
      maxMinutes: MAX_REMAINING_ESTIMATE_MINUTES,
      config: cfg,
    });
    if (!parsed.valid || parsed.minutes === null) {
      throw new AssigneeValidationError(parsed.error ?? 'Enter the new remaining estimate, e.g. 3h.');
    }
    return { mode, set_minutes: parsed.minutes };
  }

  private async settings(): Promise<WorkingHoursConfig> {
    return this.settingsPort ? this.settingsPort.getSettings() : DEFAULT_WORKING_HOURS;
  }

  private async afterChange(result: WorkLogMutationResult, actor: WorkLogActor): Promise<WorkLogChangeResult> {
    if (result.overrun_task_ids.length) {
      await notifyOverrun(this.taskRepo, this.createNotification, result.overrun_task_ids, actor.actorEmpId).catch(() => {});
    }
    const task = await this.taskRepo.findById(result.task_id);
    return { ...result, task: task! };
  }
}

/**
 * One-time "over estimate" alert to the assignees, the lead and the project PM (not the person who
 * caused it). Shared by manual logs and the timer.
 */
export async function notifyOverrun(
  taskRepo: TaskRepositoryPort,
  createNotification: CreateNotificationUseCase,
  taskIds: number[],
  actorEmpId: number,
): Promise<void> {
  for (const id of taskIds) {
    const t = await taskRepo.findById(id);
    if (!t) continue;
    const pm = t.project_manager_id ?? (await taskRepo.getTaskProjectManagerId(id));
    const recipients = new Set<number>(t.assignees.map((a) => a.employee_id));
    if (t.lead_employee_id) recipients.add(t.lead_employee_id);
    if (pm) recipients.add(pm);
    recipients.delete(actorEmpId);
    if (!recipients.size) continue;
    await createNotification.executeMany(
      Array.from(recipients).map((recipientId) => ({
        recipient_id: recipientId,
        kind: 'task_overrun',
        title: `Over estimate: ${t.task_code}`,
        body: `"${t.title}" has gone over its original estimate.`,
        entity_type: 'task',
        entity_id: t.task_id,
        created_by: actorEmpId,
      })),
    );
  }
}
