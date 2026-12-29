import { TaskEntity } from '../../domain/entities/task.entity';
import {
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ApproverResolverPort } from '../../domain/ports/approver-resolver.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { resolveWatcherNotificationRecipients } from '../../domain/services/task-watcher-rules';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { TaskAudienceService } from '../services/task-audience.service';
import { notifyParentAdvance } from './notify-parent-advance';
import type { TaskWorkLogRepositoryPort } from '../../domain/ports/task-work-log.repository.port';
import type { BugWorkRepositoryPort } from '../../domain/ports/bug-work.repository.port';
import { notifyOverrun } from './manage-task-work-logs.use-case';

export interface TrackWorkSessionCommand {
  taskId: number;
  action: 'start' | 'pause' | 'finish';
  actorEmpId: number;
  actorName: string;
  isAdmin: boolean;
  note?: string | null;
}

export class TrackWorkSessionUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly approverResolver: ApproverResolverPort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
    private readonly taskAudience?: TaskAudienceService,
    private readonly workLogRepo?: TaskWorkLogRepositoryPort,
    private readonly bugWork?: BugWorkRepositoryPort,
  ) {}

  async execute(command: TrackWorkSessionCommand): Promise<TaskEntity> {
    const existing = await this.taskRepo.findById(command.taskId);
    if (!existing) {
      throw new TaskNotFoundError(command.taskId);
    }

    const isAssignee = existing.assignees.some((a) => a.employee_id === command.actorEmpId);
    const isLead = existing.lead_employee_id === command.actorEmpId;
    // The tester may time their own testing while the task is In QA (start / pause); QA Pass or Fail ends it.
    const isTester = existing.stage === 'in_qa' && existing.qa_assignee_id === command.actorEmpId;
    if (isTester && !isAssignee && !isLead) {
      if (command.action === 'finish') {
        throw new TaskPermissionDeniedError('Use QA Pass or QA Fail to finish testing');
      }
    } else if (!isAssignee && !isLead) {
      throw new TaskPermissionDeniedError('Only assigned employees can start, pause, or finish work on this task');
    }

    const parentBefore = command.action === 'finish' && existing.parent_task_id ? await this.taskRepo.findById(existing.parent_task_id) : null;

    const updated = await this.taskRepo.trackWorkSession(command.taskId, {
      action: command.action,
      actor_emp_id: command.actorEmpId,
      actor_name: command.actorName,
      note: command.note,
    });

    if (command.action === 'start' && this.bugWork) {
      // One timer per person: a bug they were working on is paused too
      const bugs = await this.bugWork.pauseAllForEmployee(command.actorEmpId, new Date(), 'switched').catch(() => []);
      if (bugs.length) updated.paused_other_bugs = bugs;
    }

    if (command.action === 'start' && this.workLogRepo && updated.paused_other_tasks?.length) {
      // Starting this task paused the person's other timer: that session may push it over its estimate
      for (const p of updated.paused_other_tasks) {
        const overrun = await this.workLogRepo.claimOverrunAlerts(p.task_id).catch(() => [] as number[]);
        if (overrun.length) notifyOverrun(this.taskRepo, this.createNotificationUseCase, overrun, command.actorEmpId).catch(() => {});
      }
    }

    if (command.action !== 'start' && this.workLogRepo) {
      // The stopped session may push the task (or its parent) over its estimate: alert once.
      const overrun = await this.workLogRepo.claimOverrunAlerts(updated.task_id).catch(() => [] as number[]);
      if (overrun.length) {
        notifyOverrun(this.taskRepo, this.createNotificationUseCase, overrun, command.actorEmpId).catch(() => {});
      }
    }

    if (command.action === 'finish') {
      const notifiedIds = new Set<number>();
      if (updated.stage === 'in_qa') {
        await this.notifyQa(updated, command, notifiedIds).catch(() => {});
      } else {
        await this.notifyApprovers(updated, command, notifiedIds).catch(() => {});
      }
      this.notifyWatchersStageChange(updated, command, notifiedIds).catch(() => {});
      // When the last sub-task is finished the main task moves on by itself (to QA or Submitted): tell who is next.
      notifyParentAdvance(
        { taskRepo: this.taskRepo, approverResolver: this.approverResolver, createNotificationUseCase: this.createNotificationUseCase },
        parentBefore,
        updated,
        { empId: command.actorEmpId, name: command.actorName },
      ).catch(() => {});
    } else if (command.action === 'start' && updated.stage !== existing.stage) {
      this.notifyWatchersStageChange(updated, command, new Set<number>()).catch(() => {});
    }

    return updated;
  }

  private async notifyQa(
    task: TaskEntity,
    command: TrackWorkSessionCommand,
    notifiedIds: Set<number>,
  ): Promise<void> {
    if (!task.qa_assignee_id || task.qa_assignee_id === command.actorEmpId) return;
    notifiedIds.add(task.qa_assignee_id);
    await this.createNotificationUseCase.execute({
      recipient_id: task.qa_assignee_id,
      kind: 'task_ready_for_qa',
      title: `Submitted for QA: ${task.task_code}`,
      body: `${command.actorName} has submitted "${task.title}" for QA. Please test it and pass or return it.`,
      entity_type: 'task',
      entity_id: task.task_id,
      created_by: command.actorEmpId,
    });
  }

  private async notifyApprovers(
    task: TaskEntity,
    command: TrackWorkSessionCommand,
    notifiedIds: Set<number>,
  ): Promise<void> {
    const approverIds = await this.approverResolver.getAdminApproverIds();
    // The project's manager approves Project Tasks too, so they are told as well
    const managerId = await this.taskRepo.getTaskProjectManagerId(task.task_id);
    if (managerId) approverIds.push(managerId);
    const notifyApprovers = Array.from(new Set(approverIds))
      .filter((id) => id !== command.actorEmpId)
      .map((id) => {
        notifiedIds.add(id);
        return {
          recipient_id: id,
          kind: 'task_review_requested',
          title: `Submitted for Review: ${task.task_code}`,
          body: `${command.actorName} has finished work on "${task.title}" and submitted it for your review.`,
          entity_type: 'task',
          entity_id: task.task_id,
          created_by: command.actorEmpId,
        };
      });

    if (notifyApprovers.length) {
      await Promise.allSettled(
        notifyApprovers.map((n) => this.createNotificationUseCase.execute(n)),
      );
    }
  }

  private async notifyWatchersStageChange(
    task: TaskEntity,
    command: TrackWorkSessionCommand,
    notifiedIds: Set<number>,
  ): Promise<void> {
    if (!this.watcherRepo) return;
    const watcherIds = await this.watcherRepo.listWatcherIds(task.task_id);
    const candidates = resolveWatcherNotificationRecipients({
      actorEmpId: command.actorEmpId,
      watcherIds,
      alreadyNotifiedIds: notifiedIds,
    });
    const viewable =
      candidates.length > 0 && this.taskAudience
        ? await this.taskAudience.filterViewableEmployeeIds(task.task_id, candidates)
        : candidates;
    if (viewable.length === 0) return;

    const STAGE_LABEL: Record<string, string> = {
      assigned: 'To Do',
      in_progress: 'In Progress',
      in_qa: 'In QA',
      hold: 'On Hold',
      requested: 'In Review',
      completed: 'Done',
    };
    const toLabel = STAGE_LABEL[task.stage] ?? task.stage;
    await this.createNotificationUseCase.executeMany(
      viewable.map((recipientId) => ({
        recipient_id: recipientId,
        kind: 'task_stage_changed',
        title: `Status updated: ${task.task_code}`,
        body: `${command.actorName} moved "${task.title}" to ${toLabel}`,
        entity_type: 'task',
        entity_id: task.task_id,
        created_by: command.actorEmpId,
      })),
    );
  }
}
