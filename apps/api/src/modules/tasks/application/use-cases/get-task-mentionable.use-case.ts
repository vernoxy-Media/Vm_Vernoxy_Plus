import { MentionableEmployee } from '../../domain/entities/task-comment.entity';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class GetTaskMentionableUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<MentionableEmployee[]> {
    await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    return this.taskAudience.getMentionableEmployees(taskId);
  }
}
