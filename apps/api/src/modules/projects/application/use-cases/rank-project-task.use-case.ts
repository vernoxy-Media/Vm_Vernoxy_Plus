import {
  ProjectRepositoryPort,
  RankProjectTaskInput,
  RankProjectTaskResult,
} from '../../domain/ports/project.repository.port';

export class RankProjectTaskUseCase {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  execute(input: RankProjectTaskInput): Promise<RankProjectTaskResult> {
    return this.projectRepo.rankTask(input);
  }
}
