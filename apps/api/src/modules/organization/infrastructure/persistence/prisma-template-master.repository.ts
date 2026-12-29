import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  CreateTemplateMasterInput,
  TemplateMasterListFilter,
  TemplateMasterRepositoryPort,
  UpdateTemplateMasterInput,
} from '../../application/ports/template-master.repository.port';
import {
  CREATABLE_TEMPLATE_CATEGORIES,
  TemplateMasterCategoryKey,
  TemplateMasterItem,
  getCategoryLabel,
} from '../../domain/entities/template-master';

@Injectable()
export class PrismaTemplateMasterRepository implements TemplateMasterRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private mapDocumentTemplateRow(row: {
    template_id: number;
    code: string;
    name: string;
    document_type: string;
    purpose: string;
    description: string | null;
    content_html: string;
    is_active: boolean | null;
    created_at: Date | null;
    updated_at: Date | null;
  }): TemplateMasterItem {
    const category = row.document_type as TemplateMasterCategoryKey;
    return {
      template_id: row.template_id,
      code: row.code,
      name: row.name,
      category,
      category_label: getCategoryLabel(category),
      purpose: row.purpose || row.description || row.name,
      description: row.description,
      content_html: row.content_html,
      is_active: Boolean(row.is_active),
      is_readonly: false,
      editor_url: null,
      created_at: (row.created_at ?? new Date()).toISOString(),
      updated_at: row.updated_at ? row.updated_at.toISOString() : null,
    };
  }

  async list(filter: TemplateMasterListFilter): Promise<{ items: TemplateMasterItem[]; total: number }> {
    const includeDocTemplates = filter.category !== 'quotation';
    const includeQuotationTemplates = !filter.category || filter.category === 'quotation';
    const searchLower = filter.search?.toLowerCase();

    const docWhereTypes = filter.category && filter.category !== 'quotation'
      ? [filter.category]
      : [...CREATABLE_TEMPLATE_CATEGORIES];

    const statusFilter =
      filter.status === 'active' ? true : filter.status === 'inactive' ? false : undefined;

    const [docRows, quotationRows] = await Promise.all([
      includeDocTemplates
        ? this.prisma.document_templates.findMany({
            where: {
              deleted_at: null,
              document_type: { in: docWhereTypes },
              ...(statusFilter !== undefined ? { is_active: statusFilter } : {}),
              ...(searchLower
                ? {
                    OR: [
                      { name: { contains: filter.search, mode: 'insensitive' } },
                      { purpose: { contains: filter.search, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            orderBy: { created_at: 'desc' },
          })
        : Promise.resolve([]),
      includeQuotationTemplates
        ? this.prisma.quotation_templates.findMany({
            where: {
              deleted_at: null,
              ...(statusFilter !== undefined ? { is_active: statusFilter } : {}),
              ...(searchLower
                ? {
                    OR: [
                      { name: { contains: filter.search, mode: 'insensitive' } },
                      { title: { contains: filter.search, mode: 'insensitive' } },
                      { service_type: { contains: filter.search, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            orderBy: { created_at: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const mappedDocs: TemplateMasterItem[] = docRows.map((r) => this.mapDocumentTemplateRow(r));
    const mappedQuotations: TemplateMasterItem[] = quotationRows.map((q) => ({
      template_id: q.template_id,
      code: `QT-${q.template_id}`,
      name: q.name,
      category: 'quotation',
      category_label: getCategoryLabel('quotation'),
      purpose: q.title ? `${q.service_type} — ${q.title}` : q.service_type,
      description: q.service_type,
      content_html: '',
      is_active: q.is_active,
      is_readonly: true,
      editor_url: `/sales/quotation-master/${q.template_id}/edit`,
      created_at: q.created_at.toISOString(),
      updated_at: q.updated_at ? q.updated_at.toISOString() : null,
    }));

    const combined = [...mappedDocs, ...mappedQuotations].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const total = combined.length;
    const offset = (filter.page - 1) * filter.limit;
    const items = combined.slice(offset, offset + filter.limit);
    return { items, total };
  }

  async findById(templateId: number): Promise<TemplateMasterItem | null> {
    const row = await this.prisma.document_templates.findFirst({
      where: {
        template_id: templateId,
        deleted_at: null,
        document_type: { in: [...CREATABLE_TEMPLATE_CATEGORIES] },
      },
    });
    return row ? this.mapDocumentTemplateRow(row) : null;
  }

  async create(input: CreateTemplateMasterInput): Promise<TemplateMasterItem> {
    const row = await this.prisma.document_templates.create({
      data: {
        code: input.code,
        name: input.name,
        document_type: input.category,
        purpose: input.purpose,
        description: input.description ?? null,
        content_html: input.content_html,
        is_active: input.is_active,
        created_by: input.created_by,
      },
    });
    return this.mapDocumentTemplateRow(row);
  }

  async update(templateId: number, input: UpdateTemplateMasterInput): Promise<TemplateMasterItem> {
    const row = await this.prisma.document_templates.update({
      where: { template_id: templateId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { document_type: input.category } : {}),
        ...(input.purpose !== undefined ? { purpose: input.purpose } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.content_html !== undefined ? { content_html: input.content_html } : {}),
        ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
        updated_at: new Date(),
        updated_by: input.updated_by,
      },
    });
    return this.mapDocumentTemplateRow(row);
  }

  async setActive(templateId: number, isActive: boolean, updatedBy: number): Promise<TemplateMasterItem> {
    const row = await this.prisma.document_templates.update({
      where: { template_id: templateId },
      data: {
        is_active: isActive,
        updated_at: new Date(),
        updated_by: updatedBy,
      },
    });
    return this.mapDocumentTemplateRow(row);
  }

  async softDelete(templateId: number, deletedBy: number): Promise<void> {
    await this.prisma.document_templates.update({
      where: { template_id: templateId },
      data: {
        is_active: false,
        deleted_at: new Date(),
        deleted_by: deletedBy,
        updated_at: new Date(),
        updated_by: deletedBy,
      },
    });
  }
}
