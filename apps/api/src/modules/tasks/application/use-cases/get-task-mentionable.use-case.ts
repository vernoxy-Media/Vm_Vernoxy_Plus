import { MentionableEmployee } from '../../domain/entities/task-comment.entity';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class GetTaskMentionableUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly commentRepo: TaskCommentRepositoryPort,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<MentionableEmployee[]> {
    await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    return this.commentRepo.getMentionableEmployees(taskId);
  }
}
