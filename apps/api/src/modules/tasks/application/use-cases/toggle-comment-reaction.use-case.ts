import { TaskCommentReactionSummary } from '../../domain/entities/task-comment.entity';
import { TaskCommentNotFoundError } from '../../domain/errors/task.errors';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { validateReactionEmoji } from '../../domain/services/task-comment-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface ToggleCommentReactionCommand {
  taskId: number;
  commentId: number;
  emoji: string;
  actor_emp_id: number;
  is_admin: boolean;
}

export interface ToggleCommentReactionOutput {
  comment_id: number;
  task_id: number;
  project_id: number | null;
  added: boolean;
  reactions: TaskCommentReactionSummary[];
}

export class ToggleCommentReactionUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly commentRepo: TaskCommentRepositoryPort,
  ) {}

  async execute(command: ToggleCommentReactionCommand): Promise<ToggleCommentReactionOutput> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actor_emp_id,
      command.is_admin,
    );

    const existing = await this.commentRepo.findById(command.commentId, command.actor_emp_id);
    if (!existing || existing.task_id !== command.taskId) {
      throw new TaskCommentNotFoundError(command.commentId);
    }

    const emoji = validateReactionEmoji(command.emoji);
    const result = await this.commentRepo.toggleReaction(
      command.commentId,
      command.actor_emp_id,
      emoji,
    );

    return {
      comment_id: command.commentId,
      task_id: command.taskId,
      project_id: task.project_id ?? null,
      added: result.added,
      reactions: result.comments_reactions,
    };
  }
}
