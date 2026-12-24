import {
  defaultBoardSettings,
  validateAndNormalizeBoardSettings,
  type BoardSettings,
} from '../../domain/entities/board-settings.entity';
import type { BoardSettingsRepositoryPort } from '../../domain/ports/board-settings.repository.port';
import type { ProjectAccessService } from '../services/project-access.service';

export class GetBoardSettingsUseCase {
  constructor(
    private readonly repo: BoardSettingsRepositoryPort,
    private readonly access: ProjectAccessService,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
  }): Promise<BoardSettings> {
    await this.access.assertMember(input.projectId, input.actorEmpId);
    const existing = await this.repo.findByProjectId(input.projectId);
    return existing ?? defaultBoardSettings(input.projectId);
  }
}

export class UpdateBoardSettingsUseCase {
  constructor(
    private readonly repo: BoardSettingsRepositoryPort,
    private readonly access: ProjectAccessService,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
    swimlane?: unknown;
    wip_limits?: unknown;
    card_fields?: unknown;
    quick_filters?: unknown;
  }): Promise<BoardSettings> {
    await this.access.assertManager(input.projectId, input.actorEmpId);
    const normalized = validateAndNormalizeBoardSettings({
      swimlane: input.swimlane,
      wip_limits: input.wip_limits,
      card_fields: input.card_fields,
      quick_filters: input.quick_filters,
    });
    return this.repo.upsert({
      projectId: input.projectId,
      ...normalized,
      actorEmpId: input.actorEmpId,
    });
  }
}
