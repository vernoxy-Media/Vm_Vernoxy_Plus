import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  DEFAULT_CARD_FIELDS,
  type BoardCardField,
  type BoardQuickFilter,
  type BoardSettings,
  type BoardSwimlane,
} from '../../domain/entities/board-settings.entity';
import type { BoardSettingsRepositoryPort } from '../../domain/ports/board-settings.repository.port';

@Injectable()
export class PrismaBoardSettingsRepository implements BoardSettingsRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private mapRow(row: {
    project_id: number;
    swimlane: string;
    wip_limits: unknown;
    card_fields: unknown;
    quick_filters: unknown;
    row_version: number;
    updated_at: Date | null;
  }): BoardSettings {
    return {
      project_id: row.project_id,
      swimlane: (row.swimlane as BoardSwimlane) || 'none',
      wip_limits:
        row.wip_limits && typeof row.wip_limits === 'object' && !Array.isArray(row.wip_limits)
          ? (row.wip_limits as Record<string, number | null>)
          : {},
      card_fields: Array.isArray(row.card_fields)
        ? (row.card_fields as BoardCardField[])
        : [...DEFAULT_CARD_FIELDS],
      quick_filters: Array.isArray(row.quick_filters)
        ? (row.quick_filters as BoardQuickFilter[])
        : [],
      row_version: row.row_version,
      updated_at: row.updated_at ? row.updated_at.toISOString() : null,
    };
  }

  async findByProjectId(projectId: number): Promise<BoardSettings | null> {
    const row = await this.prisma.project_board_settings.findFirst({
      where: { project_id: projectId, deleted_at: null },
    });
    return row ? this.mapRow(row) : null;
  }

  async upsert(input: {
    projectId: number;
    swimlane: BoardSwimlane;
    wip_limits: Record<string, number | null>;
    card_fields: BoardCardField[];
    quick_filters: BoardQuickFilter[];
    actorEmpId: number;
  }): Promise<BoardSettings> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_board_settings.findUnique({
        where: { project_id: input.projectId },
      });

      const wipJson = input.wip_limits as unknown as Prisma.InputJsonValue;
      const fieldsJson = input.card_fields as unknown as Prisma.InputJsonValue;
      const filtersJson = input.quick_filters as unknown as Prisma.InputJsonValue;

      const row = existing
        ? await tx.project_board_settings.update({
            where: { project_id: input.projectId },
            data: {
              swimlane: input.swimlane,
              wip_limits: wipJson,
              card_fields: fieldsJson,
              quick_filters: filtersJson,
              updated_by: input.actorEmpId,
              deleted_at: null,
              deleted_by: null,
              row_version: { increment: 1 },
            },
          })
        : await tx.project_board_settings.create({
            data: {
              project_id: input.projectId,
              swimlane: input.swimlane,
              wip_limits: wipJson,
              card_fields: fieldsJson,
              quick_filters: filtersJson,
              created_by: input.actorEmpId,
            },
          });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: input.projectId,
          event: 'board_settings_updated',
          summary: `Updated board settings (swimlanes: ${input.swimlane}).`,
          details: {
            swimlane: input.swimlane,
            wip_limits: input.wip_limits,
            card_fields: input.card_fields,
            quick_filters_count: input.quick_filters.length,
          } as unknown as Prisma.InputJsonValue,
          performed_by: input.actorEmpId,
        },
      });

      return row;
    });

    return this.mapRow(saved);
  }
}
