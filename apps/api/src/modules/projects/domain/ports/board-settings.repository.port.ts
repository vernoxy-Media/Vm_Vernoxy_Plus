import type {
  BoardCardField,
  BoardQuickFilter,
  BoardSettings,
  BoardSwimlane,
} from '../entities/board-settings.entity';

export const BOARD_SETTINGS_REPO_TOKEN = Symbol('BoardSettingsRepositoryPort');

export interface BoardSettingsRepositoryPort {
  findByProjectId(projectId: number): Promise<BoardSettings | null>;
  upsert(input: {
    projectId: number;
    swimlane: BoardSwimlane;
    wip_limits: Record<string, number | null>;
    card_fields: BoardCardField[];
    quick_filters: BoardQuickFilter[];
    actorEmpId: number;
  }): Promise<BoardSettings>;
}
