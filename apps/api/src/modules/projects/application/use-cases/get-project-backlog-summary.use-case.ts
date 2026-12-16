import { BacklogSummaryEntity } from '../../domain/entities/project.entity';
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port';

export class GetProjectBacklogSummaryUseCase {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  async execute(projectId: number): Promise<BacklogSummaryEntity> {
    return this.projectRepo.getBacklogSummary(projectId);
  }
}
