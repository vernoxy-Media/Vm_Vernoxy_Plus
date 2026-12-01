import {
  TaskCommentNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { canDeleteComment } from '../../domain/services/task-comment-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface DeleteTaskCommentResult {
  comment_id: number;
  task_id: number;
  project_id: number | null;
}

export class DeleteTaskCommentUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly commentRepo: TaskCommentRepositoryPort,
  ) {}

  async execute(
    taskId: number,
    commentId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<DeleteTaskCommentResult> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);

    const existing = await this.commentRepo.findById(commentId, actorEmpId);
    if (!existing || existing.task_id !== taskId) {
      throw new TaskCommentNotFoundError(commentId);
    }

    if (!canDeleteComment(existing.author_emp_id, actorEmpId, isAdmin)) {
      throw new TaskPermissionDeniedError('Only the author or an admin can delete this comment');
    }

    await this.commentRepo.softDeleteComment(commentId, actorEmpId);

    return {
      comment_id: commentId,
      task_id: taskId,
      project_id: task.project_id ?? null,
    };
  }
}
