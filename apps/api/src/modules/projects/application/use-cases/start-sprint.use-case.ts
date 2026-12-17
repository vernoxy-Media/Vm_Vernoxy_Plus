import type { SprintEntity } from '../../domain/entities/project.entity';
import type {
  ProjectRepositoryPort,
  StartSprintInput,
} from '../../domain/ports/project.repository.port';

export class StartSprintUseCase {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  execute(
    projectId: number,
    sprintId: number,
    input: StartSprintInput,
  ): Promise<SprintEntity> {
    return this.projectRepo.startSprint(projectId, sprintId, input);
  }
}
