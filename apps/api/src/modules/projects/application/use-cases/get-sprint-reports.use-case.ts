import type { ProjectRepositoryPort } from '../../domain/ports/project.repository.port';
import type {
  SprintReportMetric,
  SprintReportResult,
  VelocityReportResult,
} from '../../domain/services/sprint-reports';

export class GetSprintReportUseCase {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  execute(
    projectId: number,
    sprintId: number,
    metric: SprintReportMetric = 'points',
  ): Promise<SprintReportResult> {
    return this.projectRepo.getSprintReport(projectId, sprintId, metric);
  }
}

export class GetVelocityReportUseCase {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  execute(projectId: number): Promise<VelocityReportResult> {
    return this.projectRepo.getVelocityReport(projectId);
  }
}
