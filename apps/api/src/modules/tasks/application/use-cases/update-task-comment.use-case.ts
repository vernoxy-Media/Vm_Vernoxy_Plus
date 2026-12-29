import { CreateNotificationUseCase } from '../../../notifications/public-api';
import {
  TaskCommentNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import {
  canEditComment,
  normalizeAttachmentIds,
  normalizeMentionedEmpIds,
  validateCommentBody,
} from '../../domain/services/task-comment-rules';
import { TaskAudienceService } from '../services/task-audience.service';
import { TaskCommentMutationResult } from './create-task-comment.use-case';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface UpdateTaskCommentCommand {
  taskId: number;
  commentId: number;
  body: string;
  mentioned_emp_ids?: number[];
  attachment_ids?: number[];
  actor_emp_id: number;
  is_admin: boolean;
}

export class UpdateTaskCommentUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly commentRepo: TaskCommentRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
    private readonly notifications: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
  ) {}

  async execute(command: UpdateTaskCommentCommand): Promise<TaskCommentMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actor_emp_id,
      command.is_admin,
    );

    const existing = await this.commentRepo.findById(command.commentId, command.actor_emp_id);
    if (!existing || existing.task_id !== command.taskId) {
      throw new TaskCommentNotFoundError(command.commentId);
    }

    if (existing.author_type === 'automation') {
      throw new TaskPermissionDeniedError('Automation comments cannot be edited');
    }

    if (!canEditComment(existing.author_emp_id, command.actor_emp_id)) {
      throw new TaskPermissionDeniedError('Only the comment author can edit this comment');
    }

    const body = validateCommentBody(command.body);
    const mentionedEmpIds = normalizeMentionedEmpIds(command.mentioned_emp_ids);
    const attachmentIds =
      command.attachment_ids !== undefined
        ? normalizeAttachmentIds(command.attachment_ids)
        : undefined;

    const updated = await this.commentRepo.updateComment(command.commentId, {
      body,
      mentioned_emp_ids: mentionedEmpIds,
      attachment_ids: attachmentIds,
      actor_emp_id: command.actor_emp_id,
    });

    const previouslyMentioned = new Set(existing.mentioned_emp_ids);
    const newlyMentioned = mentionedEmpIds.filter(
      (id) => id !== command.actor_emp_id && !previouslyMentioned.has(id),
    );
    if (newlyMentioned.length > 0) {
      const viewableIds = await this.taskAudience.filterViewableEmployeeIds(
        command.taskId,
        newlyMentioned,
      );
      if (viewableIds.length > 0) {
        const actorName =
          (await this.commentRepo.getEmployeeName(command.actor_emp_id)) || 'Someone';
        const preview = body.trim().replace(/\s+/g, ' ').slice(0, 140);
        await this.notifications.executeMany(
          viewableIds.map((recipientId) => ({
            recipient_id: recipientId,
            kind: 'task_comment_mention',
            title: `${actorName} mentioned you on ${task.task_code}`.slice(0, 150),
            body: `${task.title}: ${preview}`.slice(0, 300),
            entity_type: 'task',
            entity_id: task.task_id,
            created_by: command.actor_emp_id,
          })),
        );
        if (this.watcherRepo) {
          await this.watcherRepo
            .addWatchersBulk({
              taskId: command.taskId,
              employeeIds: viewableIds,
              addedBy: command.actor_emp_id,
            })
            .catch(() => {});
        }
      }
    }

    const projectId = task.project_id ?? null;
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);

    return {
      comment: updated,
      project_id: projectId,
      viewer_emp_ids,
    };
  }
}
