import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  QuotationTemplateInput,
  QuotationTemplateRepositoryPort,
} from '../../application/ports/quotation-template.repository.port';
import { QuotationTemplate, QuotationTemplateSummary } from '../../domain/entities/quotation-template';

const mapTemplate = (row: {
  template_id: number;
  name: string;
  service_type: string;
  title: string;
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date | null;
  quotation_template_items: Array<{
    item_id: number;
    template_id: number;
    sr_no: number;
    service_name: string;
    description: string | null;
    key_features: string | null;
    unit: string | null;
    amount: unknown;
    amount_note: string | null;
    sort_order: number;
  }>;
}): QuotationTemplate => ({
  template_id: row.template_id,
  name: row.name,
  service_type: row.service_type,
  title: row.title,
  about_us: row.about_us,
  major_services: row.major_services,
  system_overview: row.system_overview,
  key_highlights: row.key_highlights,
  objective: row.objective,
  terms_and_conditions: row.terms_and_conditions,
  signature_block: row.signature_block,
  is_active: row.is_active,
  item_count: row.quotation_template_items.length,
  created_at: row.created_at,
  updated_at: row.updated_at,
  items: row.quotation_template_items.map((it) => ({
    item_id: it.item_id,
    template_id: it.template_id,
    sr_no: it.sr_no,
    service_name: it.service_name,
    description: it.description,
    key_features: it.key_features,
    unit: it.unit,
    amount: it.amount === null || it.amount === undefined ? null : Number(it.amount),
    amount_note: it.amount_note,
    sort_order: it.sort_order,
  })),
});

const ITEM_INCLUDE = {
  quotation_template_items: {
    where: { deleted_at: null },
    orderBy: [{ sort_order: 'asc' as const }, { item_id: 'asc' as const }],
  },
};

@Injectable()
export class PrismaQuotationTemplateRepository implements QuotationTemplateRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: { q?: string; is_active?: boolean }): Promise<QuotationTemplateSummary[]> {
    const rows = await this.prisma.quotation_templates.findMany({
      where: {
        deleted_at: null,
        ...(params.is_active !== undefined ? { is_active: params.is_active } : {}),
        ...(params.q
          ? {
              OR: [
                { name: { contains: params.q, mode: 'insensitive' } },
                { service_type: { contains: params.q, mode: 'insensitive' } },
                { title: { contains: params.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ is_active: 'desc' }, { updated_at: 'desc' }, { template_id: 'asc' }],
      include: {
        _count: {
          select: { quotation_template_items: { where: { deleted_at: null } } },
        },
      },
    });
    return rows.map((r) => ({
      template_id: r.template_id,
      name: r.name,
      service_type: r.service_type,
      title: r.title,
      is_active: r.is_active,
      item_count: r._count.quotation_template_items,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  }

  async get(templateId: number): Promise<QuotationTemplate | null> {
    const row = await this.prisma.quotation_templates.findFirst({
      where: { template_id: templateId, deleted_at: null },
      include: ITEM_INCLUDE,
    });
    return row ? mapTemplate(row) : null;
  }

  async create(input: QuotationTemplateInput, actorEmpId: number): Promise<QuotationTemplate> {
    const created = await this.prisma.quotation_templates.create({
      data: {
        name: input.name,
        service_type: input.service_type,
        title: input.title,
        about_us: input.about_us,
        major_services: input.major_services,
        system_overview: input.system_overview,
        key_highlights: input.key_highlights,
        objective: input.objective,
        terms_and_conditions: input.terms_and_conditions,
        signature_block: input.signature_block,
        is_active: input.is_active,
        created_by: actorEmpId,
        quotation_template_items: {
          create: input.items.map((it, idx) => ({
            sr_no: it.sr_no || idx + 1,
            service_name: it.service_name,
            description: it.description,
            key_features: it.key_features,
            unit: it.unit,
            amount: it.amount,
            amount_note: it.amount_note,
            sort_order: it.sort_order ?? idx + 1,
            created_by: actorEmpId,
          })),
        },
      },
      include: ITEM_INCLUDE,
    });
    return mapTemplate(created);
  }

  async update(templateId: number, input: QuotationTemplateInput, actorEmpId: number): Promise<QuotationTemplate | null> {
    const existing = await this.prisma.quotation_templates.findFirst({
      where: { template_id: templateId, deleted_at: null },
      select: { template_id: true },
    });
    if (!existing) return null;

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.quotation_template_items.updateMany({
        where: { template_id: templateId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });
      return tx.quotation_templates.update({
        where: { template_id: templateId },
        data: {
          name: input.name,
          service_type: input.service_type,
          title: input.title,
          about_us: input.about_us,
          major_services: input.major_services,
          system_overview: input.system_overview,
          key_highlights: input.key_highlights,
          objective: input.objective,
          terms_and_conditions: input.terms_and_conditions,
          signature_block: input.signature_block,
          is_active: input.is_active,
          updated_at: now,
          updated_by: actorEmpId,
          quotation_template_items: {
            create: input.items.map((it, idx) => ({
              sr_no: idx + 1,
              service_name: it.service_name,
              description: it.description,
              key_features: it.key_features,
              unit: it.unit,
              amount: it.amount,
              amount_note: it.amount_note,
              sort_order: idx + 1,
              created_by: actorEmpId,
            })),
          },
        },
        include: ITEM_INCLUDE,
      });
    });
    return mapTemplate(updated);
  }

  async duplicate(templateId: number, actorEmpId: number): Promise<QuotationTemplate | null> {
    const source = await this.get(templateId);
    if (!source) return null;

    return this.create(
      {
        name: `${source.name} (Copy)`.slice(0, 200),
        service_type: source.service_type,
        title: source.title,
        about_us: source.about_us,
        major_services: source.major_services,
        system_overview: source.system_overview,
        key_highlights: source.key_highlights,
        objective: source.objective,
        terms_and_conditions: source.terms_and_conditions,
        signature_block: source.signature_block,
        is_active: true,
        items: source.items.map((it, idx) => ({
          sr_no: idx + 1,
          service_name: it.service_name,
          description: it.description,
          key_features: it.key_features,
          unit: it.unit,
          amount: it.amount,
          amount_note: it.amount_note,
          sort_order: idx + 1,
        })),
      },
      actorEmpId,
    );
  }

  async setActive(templateId: number, isActive: boolean, actorEmpId: number): Promise<QuotationTemplate | null> {
    const existing = await this.prisma.quotation_templates.findFirst({
      where: { template_id: templateId, deleted_at: null },
      select: { template_id: true },
    });
    if (!existing) return null;

    const updated = await this.prisma.quotation_templates.update({
      where: { template_id: templateId },
      data: { is_active: isActive, updated_at: new Date(), updated_by: actorEmpId },
      include: ITEM_INCLUDE,
    });
    return mapTemplate(updated);
  }

  async softDelete(templateId: number, actorEmpId: number): Promise<boolean> {
    const now = new Date();
    const res = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.quotation_templates.updateMany({
        where: { template_id: templateId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });
      if (updated.count === 0) return false;
      await tx.quotation_template_items.updateMany({
        where: { template_id: templateId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });
      return true;
    });
    return res;
  }
}
