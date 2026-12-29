import { TaskEntity, TaskStage } from '../../domain/entities/task.entity';
import type { TaskAutomationContext } from '../../domain/ports/automation-event.port';
import {
  InvalidStageTransitionError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ApproverResolverPort } from '../../domain/ports/approver-resolver.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { canTransitionStage } from '../../domain/services/task-rules';
import { resolveWatcherNotificationRecipients } from '../../domain/services/task-watcher-rules';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { TaskAudienceService } from '../services/task-audience.service';
import type { TaskEmailOutboxService } from '../services/task-email-outbox.service';
import { notifyParentAdvance } from './notify-parent-advance';

export interface MoveTaskStageCommand {
  taskId: number;
  targetStage: TaskStage;
  actorEmpId: number;
  actorName: string;
  isAdmin: boolean;
  note?: string | null;
  hold_reason?: string | null;
  automationContext?: TaskAutomationContext;
}

export class MoveTaskStageUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly approverResolver: ApproverResolverPort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
    private readonly taskAudience?: TaskAudienceService,
    private readonly emailOutbox?: TaskEmailOutboxService,
  ) {}

  async execute(command: MoveTaskStageCommand): Promise<TaskEntity> {
    const existing = await this.taskRepo.findById(command.taskId);
    if (!existing) {
      throw new TaskNotFoundError(command.taskId);
    }

    const isAssignee = existing.assignees.some((a) => a.employee_id === command.actorEmpId);
    const isLead = existing.lead_employee_id === command.actorEmpId;

    // Jira-style QA step: a developer who finishes a task that has a QA assignee sends it to QA, not to approval.
    let targetStage = command.targetStage;
    if (existing.stage === 'in_progress' && targetStage === 'requested' && existing.qa_assignee_id && (isAssignee || isLead)) {
      targetStage = 'in_qa';
    }
    if (targetStage === 'in_qa' && !existing.qa_assignee_id) {
      throw new InvalidStageTransitionError('This task has no QA assignee, so it cannot be sent to QA.');
    }
    const isQaAction = existing.stage === 'in_qa';
    const isQaTester = existing.qa_assignee_id === command.actorEmpId;

    // Approver actions (BFD Section 3.3): Approving a submitted task, or rejecting back to in_progress with notes
    const isApproverAction =
      (existing.stage === 'requested' && command.targetStage === 'completed') ||
      (existing.stage === 'requested' && command.targetStage === 'in_progress');

    // Approver (BFD 3.4 & Jira-parity 2.6):
    // - Admin for every task; PM for Project Tasks.
    // - Reporter for personal quick tasks (self-approval allowed) or project tasks when NOT an assignee/lead.
    const projectManagerId = await this.taskRepo.getTaskProjectManagerId(existing.task_id);
    const isPm = projectManagerId !== null && projectManagerId === command.actorEmpId;
    const isReporter = existing.created_by !== null && existing.created_by === command.actorEmpId;
    const isReporterApprover =
      isReporter &&
      (existing.project_id === null ? existing.source === 'quick' : !(isAssignee || isLead));
    const isApprover = command.isAdmin || isPm || isReporterApprover;

    const isAutomation = Boolean(command.automationContext);
    if (isAutomation) {
      // Automation must never start work (assigned -> in_progress or hold -> in_progress)
      if ((existing.stage === 'assigned' || existing.stage === 'hold') && targetStage === 'in_progress') {
        throw new InvalidStageTransitionError('Automation rules cannot start work or start a timer.');
      }
    }

    const isAutomationSubmit =
      isAutomation &&
      existing.stage === 'in_progress' &&
      (targetStage === 'requested' || targetStage === 'in_qa');

    if (isQaAction) {
      // Only the tester (or an approver) decides whether the work passes QA.
      if (!isQaTester && !isApprover) {
        throw new TaskPermissionDeniedError('Only the QA assignee of this task can pass it or send it back to the developer.');
      }
      if (targetStage === 'in_progress' && !command.note?.trim()) {
        throw new InvalidStageTransitionError('Please add a note describing what failed in QA.');
      }
    } else if (isApproverAction) {
      if (!isApprover) {
        throw new TaskPermissionDeniedError('Only the Admin, or the Project Manager for Project Tasks, can approve or send back this task.');
      }
      if (isAutomation && (isAssignee || isLead)) {
        throw new TaskPermissionDeniedError('Assignee cannot approve their own task via automation.');
      }
    } else if (!isAutomationSubmit) {
      // Execution actions (moving to In Progress, Hold, or submitting): only assigned employees can perform
      if (!isAssignee && !isLead) {
        throw new TaskPermissionDeniedError('Only assigned employees can move, pause, or submit this task');
      }
    }

    const check = canTransitionStage(existing.stage, targetStage, isApprover);
    if (!check.allowed) {
      throw new InvalidStageTransitionError(check.reason || 'Invalid stage transition');
    }

    // Mandatory hold reason validation
    if (targetStage === 'hold') {
      const reason = command.hold_reason?.trim() || command.note?.trim();
      if (!reason) {
        throw new InvalidStageTransitionError('Hold reason is mandatory when placing a task on hold');
      }
    }

    // Section 3.6: Main task approval requires all sub tasks to be approved
    if (targetStage === 'completed' && existing.has_sub_tasks) {
      const subTasks = await this.taskRepo.getSubTasks(existing.task_id);
      const unapprovedSubTasks = subTasks.filter((st) => st.stage !== 'completed');
      if (unapprovedSubTasks.length > 0) {
        throw new InvalidStageTransitionError(
          `Cannot approve main task: ${unapprovedSubTasks.length} sub task(s) are not yet approved`,
        );
      }
    }

    const parentBefore = existing.parent_task_id ? await this.taskRepo.findById(existing.parent_task_id) : null;

    const updated = await this.taskRepo.moveStage(command.taskId, {
      target_stage: targetStage,
      actor_emp_id: command.actorEmpId,
      note: command.note?.trim() || null,
      hold_reason: targetStage === 'hold' ? (command.hold_reason?.trim() || command.note?.trim() || null) : null,
      self_approved: isApprover && (isAssignee || isLead),
      automation_context: command.automationContext,
    });

    // Handle notifications asynchronously without failing the stage transition
    this.dispatchNotifications(existing.stage, targetStage, updated, { ...command, isAdmin: isApprover }, projectManagerId).catch(() => {});

    // When the last sub-task is submitted the main task moves on by itself (to QA or Submitted): tell who is next.
    notifyParentAdvance(
      { taskRepo: this.taskRepo, approverResolver: this.approverResolver, createNotificationUseCase: this.createNotificationUseCase },
      parentBefore,
      updated,
      { empId: command.actorEmpId, name: command.actorName },
    ).catch(() => {});

    return updated;
  }

  private async dispatchNotifications(
    fromStage: TaskStage,
    toStage: TaskStage,
    task: TaskEntity,
    command: MoveTaskStageCommand,
    projectManagerId: number | null = null,
  ): Promise<void> {
    const notifiedIds = new Set<number>();

    // 0a. Developer finished -> tell the tester the task is ready for QA
    if (toStage === 'in_qa' && task.qa_assignee_id && task.qa_assignee_id !== command.actorEmpId) {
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

    // 0b. QA failed -> send the developer(s) the tester's note
    if (fromStage === 'in_qa' && toStage === 'in_progress') {
      const failed = task.assignees
        .filter((a) => a.employee_id !== command.actorEmpId && !notifiedIds.has(a.employee_id))
        .map((a) => {
          notifiedIds.add(a.employee_id);
          return {
            recipient_id: a.employee_id,
            kind: 'task_qa_failed',
            title: `QA Failed: ${task.task_code}`,
            body: command.note ? `${command.actorName} returned "${task.title}" for rework: "${command.note}"` : `"${task.title}" was returned for rework after QA.`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (failed.length) await this.createNotificationUseCase.executeMany(failed);
    }

    // 0c. QA passed -> let the developer(s) know
    if (fromStage === 'in_qa' && toStage === 'requested') {
      const passed = task.assignees
        .filter((a) => a.employee_id !== command.actorEmpId && !notifiedIds.has(a.employee_id))
        .map((a) => {
          notifiedIds.add(a.employee_id);
          return {
            recipient_id: a.employee_id,
            kind: 'task_qa_passed',
            title: `QA Passed: ${task.task_code}`,
            body: `"${task.title}" passed QA and was sent for approval.`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (passed.length) await this.createNotificationUseCase.executeMany(passed);
    }

    // 1. Moving to requested (Submitted) -> notify admin approvers, PM, and reporter
    if (toStage === 'requested') {
      const approverIds = await this.approverResolver.getAdminApproverIds();
      if (projectManagerId) approverIds.push(projectManagerId);
      if (task.created_by) approverIds.push(task.created_by);
      const notifyApprovers = Array.from(new Set(approverIds))
        .filter((id) => id !== command.actorEmpId && !notifiedIds.has(id))
        .map((id) => {
          notifiedIds.add(id);
          return {
            recipient_id: id,
            kind: 'task_review_requested',
            title: `Submitted for Review: ${task.task_code}`,
            body: fromStage === 'in_qa' ? `${command.actorName} passed QA for "${task.title}". It is ready for your approval.` : `${command.actorName} has submitted "${task.title}" for your review.`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (notifyApprovers.length) {
        await this.createNotificationUseCase.executeMany(notifyApprovers);
      }
    }

    // 2. Moving to completed (Approved) -> notify assignees
    if (toStage === 'completed') {
      const notifyAssignees = task.assignees
        .filter((a) => a.employee_id !== command.actorEmpId && !notifiedIds.has(a.employee_id))
        .map((a) => {
          notifiedIds.add(a.employee_id);
          return {
            recipient_id: a.employee_id,
            kind: 'task_approved',
            title: `Task Approved: ${task.task_code}`,
            body: `Task "${task.title}" was approved and closed`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (notifyAssignees.length) {
        await this.createNotificationUseCase.executeMany(notifyAssignees);
      }
    }

    // 3. Rejected back to in_progress from requested -> notify assignees
    if (fromStage === 'requested' && toStage === 'in_progress' && command.isAdmin) {
      const notifyAssignees = task.assignees
        .filter((a) => a.employee_id !== command.actorEmpId && !notifiedIds.has(a.employee_id))
        .map((a) => {
          notifiedIds.add(a.employee_id);
          return {
            recipient_id: a.employee_id,
            kind: 'task_rejected',
            title: `Changes Requested: ${task.task_code}`,
            body: command.note
              ? `Review note: "${command.note}"`
              : `Task "${task.title}" was returned to In Progress for rework`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (notifyAssignees.length) {
        await this.createNotificationUseCase.executeMany(notifyAssignees);
      }
    }

    // 4. Moving to hold -> notify assignees & admin
    if (toStage === 'hold') {
      const notifyAssignees = task.assignees
        .filter((a) => a.employee_id !== command.actorEmpId && !notifiedIds.has(a.employee_id))
        .map((a) => {
          notifiedIds.add(a.employee_id);
          return {
            recipient_id: a.employee_id,
            kind: 'task_held',
            title: `Task on Hold: ${task.task_code}`,
            body: `Task "${task.title}" was placed on hold. Reason: ${task.hold_reason || 'Work paused'}`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
          };
        });
      if (notifyAssignees.length) {
        await this.createNotificationUseCase.executeMany(notifyAssignees);
      }
    }

    // 5. Watchers -> one deduplicated notification for any remaining watcher who still has view access
    if (this.watcherRepo) {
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
      const STAGE_LABEL: Record<string, string> = {
        assigned: 'To Do',
        in_progress: 'In Progress',
        in_qa: 'In QA',
        hold: 'On Hold',
        requested: 'In Review',
        completed: 'Done',
      };
      const toLabel = STAGE_LABEL[toStage] ?? toStage;
      if (viewable.length > 0) {
        await this.createNotificationUseCase.executeMany(
          viewable.map((recipientId) => ({
            recipient_id: recipientId,
            kind: 'task_stage_changed',
            title: `Status updated: ${task.task_code}`,
            body: `${command.actorName} moved "${task.title}" to ${toLabel}`,
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actorEmpId,
            event_key: 'issue_status_changed' as const,
          })),
        );
      }
      if (this.emailOutbox) {
        const emailRecipients = Array.from(
          new Set([
            ...task.assignees.map((a) => a.employee_id),
            ...(task.created_by ? [task.created_by] : []),
            ...watcherIds,
          ]),
        );
        await this.emailOutbox
          .enqueue({
            recipientIds: emailRecipients,
            actorId: command.actorEmpId,
            actorName: command.actorName,
            eventKey: 'issue_status_changed',
            taskId: task.task_id,
            taskCode: task.task_code,
            taskTitle: task.title,
            summaryLine: `Changed status to ${toLabel}`,
          })
          .catch(() => {});
      }
    } else if (this.emailOutbox) {
      const emailRecipients = Array.from(
        new Set([
          ...task.assignees.map((a) => a.employee_id),
          ...(task.created_by ? [task.created_by] : []),
        ]),
      );
      await this.emailOutbox
        .enqueue({
          recipientIds: emailRecipients,
          actorId: command.actorEmpId,
          actorName: command.actorName,
          eventKey: 'issue_status_changed',
          taskId: task.task_id,
          taskCode: task.task_code,
          taskTitle: task.title,
          summaryLine: `Changed status to ${toStage}`,
        })
        .catch(() => {});
    }
  }
}
