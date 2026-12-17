import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  IssueSearchCriteria,
  SavedFilterEntity,
  SavedFilterShareScope,
} from '../../domain/entities/issue-search.entity';
import { SavedFilterNotFoundError } from '../../domain/errors/task.errors';
import { SavedFilterRepositoryPort } from '../../domain/ports/issue-search.repository.port';
import {
  canDeleteSavedFilter,
  canEditSavedFilter,
} from '../../domain/services/issue-search-rules';

type SavedFilterRow = {
  filter_id: number;
  name: string;
  owner_emp_id: number;
  share_scope: string;
  project_id: number | null;
  criteria: Prisma.JsonValue;
  created_at: Date;
  updated_at: Date | null;
  employees_saved_filters_owner_emp_idToemployees: { name: string } | null;
  projects: { project_no: string; project_name: string; deleted_at: Date | null } | null;
  saved_filter_stars: Array<{ star_id: number }>;
};

@Injectable()
export class PrismaSavedFilterRepository implements SavedFilterRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private mapRow(
    row: SavedFilterRow,
    actorEmpId: number,
    isAdmin: boolean,
  ): SavedFilterEntity {
    return {
      filter_id: row.filter_id,
      name: row.name,
      owner_emp_id: row.owner_emp_id,
      owner_name: row.employees_saved_filters_owner_emp_idToemployees?.name ?? null,
      share_scope: (row.share_scope === 'project' ? 'project' : 'private') as SavedFilterShareScope,
      project_id: row.project_id,
      project_no: row.projects?.project_no ?? null,
      project_name: row.projects?.project_name ?? null,
      criteria: (row.criteria ?? {}) as IssueSearchCriteria,
      is_starred: row.saved_filter_stars.length > 0,
      can_edit: canEditSavedFilter(row.owner_emp_id, actorEmpId),
      can_delete: canDeleteSavedFilter(row.owner_emp_id, actorEmpId, isAdmin),
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at ? row.updated_at.toISOString() : null,
    };
  }

  private includeShape(actorEmpId: number) {
    return {
      employees_saved_filters_owner_emp_idToemployees: {
        select: { name: true },
      },
      projects: {
        select: { project_no: true, project_name: true, deleted_at: true },
      },
      saved_filter_stars: {
        where: { emp_id: actorEmpId, deleted_at: null },
        select: { star_id: true },
      },
    } as const;
  }

  async listVisible(
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<SavedFilterEntity[]> {
    const rows = await this.prisma.saved_filters.findMany({
      where: {
        deleted_at: null,
        OR: [
          { owner_emp_id: actorEmpId, share_scope: 'private' },
          isAdmin
            ? {
                share_scope: 'project',
                projects: { deleted_at: null },
              }
            : {
                share_scope: 'project',
                projects: {
                  deleted_at: null,
                  OR: [
                    { project_manager_id: actorEmpId },
                    {
                      project_members: {
                        some: { employee_id: actorEmpId, deleted_at: null },
                      },
                    },
                  ],
                },
              },
        ],
      },
      include: this.includeShape(actorEmpId),
      orderBy: { name: 'asc' },
    });

    const mapped = rows.map((r) => this.mapRow(r, actorEmpId, isAdmin));
    mapped.sort((a, b) => {
      if (a.is_starred !== b.is_starred) return a.is_starred ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return mapped;
  }

  async findById(
    filterId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<SavedFilterEntity | null> {
    const row = await this.prisma.saved_filters.findFirst({
      where: {
        filter_id: filterId,
        deleted_at: null,
        OR: [
          { owner_emp_id: actorEmpId, share_scope: 'private' },
          isAdmin
            ? {
                share_scope: 'project',
                projects: { deleted_at: null },
              }
            : {
                share_scope: 'project',
                projects: {
                  deleted_at: null,
                  OR: [
                    { project_manager_id: actorEmpId },
                    {
                      project_members: {
                        some: { employee_id: actorEmpId, deleted_at: null },
                      },
                    },
                  ],
                },
              },
        ],
      },
      include: this.includeShape(actorEmpId),
    });

    return row ? this.mapRow(row, actorEmpId, isAdmin) : null;
  }

  async findByIdRaw(filterId: number): Promise<SavedFilterEntity | null> {
    const row = await this.prisma.saved_filters.findFirst({
      where: { filter_id: filterId, deleted_at: null },
      include: {
        employees_saved_filters_owner_emp_idToemployees: {
          select: { name: true },
        },
        projects: {
          select: { project_no: true, project_name: true, deleted_at: true },
        },
        saved_filter_stars: {
          where: { deleted_at: null },
          take: 0,
          select: { star_id: true },
        },
      },
    });
    return row ? this.mapRow(row, row.owner_emp_id, false) : null;
  }

  async create(input: {
    name: string;
    ownerEmpId: number;
    shareScope: SavedFilterShareScope;
    projectId: number | null;
    criteria: IssueSearchCriteria;
  }): Promise<SavedFilterEntity> {
    const created = await this.prisma.saved_filters.create({
      data: {
        name: input.name,
        owner_emp_id: input.ownerEmpId,
        share_scope: input.shareScope,
        project_id: input.projectId,
        criteria: input.criteria as unknown as Prisma.InputJsonValue,
        created_by: input.ownerEmpId,
      },
      include: this.includeShape(input.ownerEmpId),
    });
    return this.mapRow(created, input.ownerEmpId, false);
  }

  async update(input: {
    filterId: number;
    name?: string;
    shareScope?: SavedFilterShareScope;
    projectId?: number | null;
    criteria?: IssueSearchCriteria;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<SavedFilterEntity> {
    const data: Prisma.saved_filtersUncheckedUpdateInput = {
      updated_at: new Date(),
      updated_by: input.actorEmpId,
      row_version: { increment: 1 },
    };
    if (input.name !== undefined) data.name = input.name;
    if (input.shareScope !== undefined) data.share_scope = input.shareScope;
    if (input.projectId !== undefined) data.project_id = input.projectId;
    if (input.criteria !== undefined) {
      data.criteria = input.criteria as unknown as Prisma.InputJsonValue;
    }

    const updated = await this.prisma.saved_filters.updateMany({
      where: { filter_id: input.filterId, deleted_at: null },
      data,
    });
    if (updated.count === 0) {
      throw new SavedFilterNotFoundError(input.filterId);
    }

    const fresh = await this.prisma.saved_filters.findFirst({
      where: { filter_id: input.filterId, deleted_at: null },
      include: this.includeShape(input.actorEmpId),
    });
    if (!fresh) {
      throw new SavedFilterNotFoundError(input.filterId);
    }
    return this.mapRow(fresh, input.actorEmpId, input.isAdmin);
  }

  async softDelete(filterId: number, actorEmpId: number): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.saved_filter_stars.updateMany({
        where: { filter_id: filterId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      }),
      this.prisma.saved_filters.updateMany({
        where: { filter_id: filterId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      }),
    ]);
  }

  async setStar(
    filterId: number,
    empId: number,
    starred: boolean,
  ): Promise<void> {
    if (starred) {
      const existing = await this.prisma.saved_filter_stars.findFirst({
        where: { filter_id: filterId, emp_id: empId, deleted_at: null },
        select: { star_id: true },
      });
      if (!existing) {
        await this.prisma.saved_filter_stars.create({
          data: {
            filter_id: filterId,
            emp_id: empId,
            created_by: empId,
          },
        });
      }
      return;
    }

    await this.prisma.saved_filter_stars.updateMany({
      where: { filter_id: filterId, emp_id: empId, deleted_at: null },
      data: { deleted_at: new Date(), deleted_by: empId },
    });
  }
}
