import { CreateNotificationUseCase } from '../../../notifications/public-api';
import type { TaskAutomationContext } from '../../domain/ports/automation-event.port';
import type { TaskEmailOutboxService } from '../services/task-email-outbox.service';
import { TaskCommentEntity } from '../../domain/entities/task-comment.entity';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import {
  normalizeAttachmentIds,
  normalizeMentionedEmpIds,
  resolveCommentNotificationTargets,
  validateCommentBody,
  validateReplyParent,
} from '../../domain/services/task-comment-rules';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface CreateTaskCommentCommand {
  taskId: number;
  parent_comment_id?: number | null;
  body: string;
  mentioned_emp_ids?: number[];
  attachment_ids?: number[];
  actor_emp_id: number;
  is_admin: boolean;
  automationContext?: TaskAutomationContext;
}

export interface TaskCommentMutationResult {
  comment: TaskCommentEntity;
  project_id: number | null;
  viewer_emp_ids: number[];
}

export class CreateTaskCommentUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly commentRepo: TaskCommentRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
    private readonly notifications: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
    private readonly emailOutbox?: TaskEmailOutboxService,
  ) {}

  async execute(command: CreateTaskCommentCommand): Promise<TaskCommentMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actor_emp_id,
      command.is_admin,
    );

    const body = validateCommentBody(command.body);
    const mentionedEmpIds = normalizeMentionedEmpIds(command.mentioned_emp_ids);
    const attachmentIds = normalizeAttachmentIds(command.attachment_ids);

    let parentCommentId: number | null = null;
    if (command.parent_comment_id != null) {
      const pid = Number(command.parent_comment_id);
      const parent = Number.isInteger(pid) && pid > 0
        ? await this.commentRepo.findById(pid, command.actor_emp_id)
        : null;
      validateReplyParent(parent, command.taskId);
      parentCommentId = pid;
    }

    const comment = await this.commentRepo.createComment({
      task_id: command.taskId,
      parent_comment_id: parentCommentId,
      author_emp_id: command.actor_emp_id,
      body,
      mentioned_emp_ids: mentionedEmpIds,
      attachment_ids: attachmentIds,
      author_type: command.automationContext ? 'automation' : 'employee',
      automation_rule_id: command.automationContext?.ruleId ?? null,
    });

    const participantIds = [
      ...task.assignees.map((a) => a.employee_id),
      ...(task.lead_employee_id ? [task.lead_employee_id] : []),
      ...(task.qa_assignee_id ? [task.qa_assignee_id] : []),
    ];
    const watcherIds = this.watcherRepo
      ? await this.watcherRepo.listWatcherIds(command.taskId)
      : [];

    const targets = resolveCommentNotificationTargets({
      actorEmpId: command.actor_emp_id,
      mentionedEmpIds,
      taskParticipantIds: participantIds,
      watcherIds,
    });

    const allCandidates = [...targets.mentionRecipientIds, ...targets.commentRecipientIds];
    let viewableMentionIds: number[] = [];
    if (allCandidates.length > 0) {
      const viewableSet = new Set(
        await this.taskAudience.filterViewableEmployeeIds(command.taskId, allCandidates),
      );
      viewableMentionIds = targets.mentionRecipientIds.filter((id) => viewableSet.has(id));
      const actorName = (await this.commentRepo.getEmployeeName(command.actor_emp_id)) || 'Someone';
      const preview = body.trim().replace(/\s+/g, ' ').slice(0, 140);

      const notifInputs = [
        ...viewableMentionIds.map((recipientId) => ({
            recipient_id: recipientId,
            kind: 'task_comment_mention',
            title: `${actorName} mentioned you on ${task.task_code}`.slice(0, 150),
            body: `${task.title}: ${preview}`.slice(0, 300),
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actor_emp_id,
            event_key: 'issue_mentioned' as const,
          })),
        ...targets.commentRecipientIds
          .filter((id) => viewableSet.has(id))
          .map((recipientId) => ({
            recipient_id: recipientId,
            kind: 'task_comment_added',
            title: `New comment on ${task.task_code}`.slice(0, 150),
            body: `${actorName}: ${preview}`.slice(0, 300),
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actor_emp_id,
            event_key: 'issue_commented' as const,
          })),
      ];

      if (notifInputs.length > 0) {
        await this.notifications.executeMany(notifInputs);
      }

      if (this.emailOutbox) {
        if (viewableMentionIds.length > 0) {
          await this.emailOutbox
            .enqueue({
              recipientIds: viewableMentionIds,
              actorId: command.actor_emp_id,
              actorName,
              eventKey: 'issue_mentioned',
              taskId: task.task_id,
              taskCode: task.task_code,
              taskTitle: task.title,
              summaryLine: `Mentioned you in a comment`,
              commentBody: body.trim(),
            })
            .catch(() => {});
        }
        const commentOnlyIds = targets.commentRecipientIds.filter((id) => viewableSet.has(id));
        if (commentOnlyIds.length > 0) {
          await this.emailOutbox
            .enqueue({
              recipientIds: commentOnlyIds,
              actorId: command.actor_emp_id,
              actorName,
              eventKey: 'issue_commented',
              taskId: task.task_id,
              taskCode: task.task_code,
              taskTitle: task.title,
              summaryLine: `Added a new comment`,
              commentBody: body.trim(),
            })
            .catch(() => {});
        }
      }
    }

    // Auto-watch the commenter and any viewable @mentioned employees.
    if (this.watcherRepo) {
      await this.watcherRepo
        .addWatchersBulk({
          taskId: command.taskId,
          employeeIds: [command.actor_emp_id, ...viewableMentionIds],
          addedBy: command.actor_emp_id,
        })
        .catch(() => {});
    }

    const projectId = task.project_id ?? null;
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);

    return {
      comment,
      project_id: projectId,
      viewer_emp_ids,
    };
  }
}
