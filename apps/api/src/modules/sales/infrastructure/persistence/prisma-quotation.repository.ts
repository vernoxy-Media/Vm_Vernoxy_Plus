import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  Quotation,
  QuotationItem,
  QuotationPreparedByDefaults,
  QuotationRevisionSummary,
  QuotationStatus,
  QuotationSummary,
  computeOfferMonth,
  formatOfferNumber,
} from '../../domain/entities/quotation';
import { NotFoundSalesError } from '../../domain/errors/sales.errors';
import {
  ListQuotationsFilter,
  QuotationRepositoryPort,
  UpsertQuotationInput,
} from '../../application/ports/quotation.repository.port';

type PrismaQuotationItemRow = {
  item_id: number;
  quotation_id: number;
  sr_no: number;
  service_name: string;
  description: string | null;
  key_features: string | null;
  unit: string | null;
  amount: Prisma.Decimal | null;
  amount_note: string | null;
  sort_order: number;
};

type PrismaQuotationRow = {
  quotation_id: number;
  offer_number: string;
  offer_sequence_month: string;
  offer_sequence_no: number;
  revision: number;
  root_quotation_id: number | null;
  parent_quotation_id: number | null;
  quotation_date: Date;
  valid_until: Date | null;
  status: string;
  template_id: number | null;
  service_type: string;
  project_id: number | null;
  client_id: number | null;
  lead_id: number | null;
  company_id: number | null;
  contact_person: string | null;
  kind_attn_client_name: string | null;
  kind_attn_company_name: string;
  kind_attn_location: string | null;
  prepared_by_emp_id: number | null;
  prepared_by_name: string;
  prepared_by_date: Date;
  prepared_by_email: string | null;
  prepared_by_phone: string | null;
  title: string;
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  cover_photo: string | null;
  about_photo: string | null;
  logo_photo: string | null;
  gst_percent: Prisma.Decimal;
  created_at: Date;
  updated_at: Date | null;
  quotation_items: PrismaQuotationItemRow[];
};

const toDateStr = (d: Date): string => d.toISOString().slice(0, 10);

function mapItem(row: PrismaQuotationItemRow): QuotationItem {
  return {
    item_id: row.item_id,
    quotation_id: row.quotation_id,
    sr_no: row.sr_no,
    service_name: row.service_name,
    description: row.description,
    key_features: row.key_features,
    unit: row.unit,
    amount: row.amount !== null ? Number(row.amount) : null,
    amount_note: row.amount_note,
    sort_order: row.sort_order,
  };
}

function mapSummary(row: PrismaQuotationRow): QuotationSummary {
  const numericTotal = row.quotation_items.reduce(
    (sum, it) => sum + (it.amount !== null ? Number(it.amount) : 0),
    0,
  );
  return {
    quotation_id: row.quotation_id,
    offer_number: row.offer_number,
    offer_sequence_month: row.offer_sequence_month,
    offer_sequence_no: row.offer_sequence_no,
    revision: row.revision,
    root_quotation_id: row.root_quotation_id,
    parent_quotation_id: row.parent_quotation_id,
    quotation_date: toDateStr(row.quotation_date),
    valid_until: row.valid_until ? toDateStr(row.valid_until) : null,
    status: row.status as QuotationStatus,
    template_id: row.template_id,
    service_type: row.service_type,
    project_id: row.project_id,
    client_id: row.client_id,
    lead_id: row.lead_id,
    company_id: row.company_id,
    kind_attn_client_name: row.kind_attn_client_name,
    kind_attn_company_name: row.kind_attn_company_name,
    kind_attn_location: row.kind_attn_location,
    prepared_by_name: row.prepared_by_name,
    title: row.title,
    gst_percent: Number(row.gst_percent ?? 0),
    item_count: row.quotation_items.length,
    numeric_total: Math.round(numericTotal * 100) / 100,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapQuotation(row: PrismaQuotationRow, revisions: QuotationRevisionSummary[]): Quotation {
  return {
    ...mapSummary(row),
    contact_person: row.contact_person,
    prepared_by_emp_id: row.prepared_by_emp_id,
    prepared_by_date: toDateStr(row.prepared_by_date),
    prepared_by_email: row.prepared_by_email,
    prepared_by_phone: row.prepared_by_phone,
    about_us: row.about_us,
    major_services: row.major_services,
    system_overview: row.system_overview,
    key_highlights: row.key_highlights,
    objective: row.objective,
    terms_and_conditions: row.terms_and_conditions,
    signature_block: row.signature_block,
    cover_photo: row.cover_photo,
    about_photo: row.about_photo,
    logo_photo: row.logo_photo,
    items: row.quotation_items.map(mapItem),
    revisions,
  };
}

@Injectable()
export class PrismaQuotationRepository implements QuotationRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: ListQuotationsFilter): Promise<QuotationSummary[]> {
    const where: Prisma.quotationsWhereInput = {
      deleted_at: null,
      ...(filter.clientId !== undefined ? { client_id: filter.clientId } : {}),
      ...(filter.leadId !== undefined ? { lead_id: filter.leadId } : {}),
    };
    if (filter.status) {
      where.status = filter.status;
    }
    if (filter.search) {
      const q = filter.search;
      where.OR = [
        { offer_number: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { kind_attn_company_name: { contains: q, mode: 'insensitive' } },
        { kind_attn_client_name: { contains: q, mode: 'insensitive' } },
        { service_type: { contains: q, mode: 'insensitive' } },
        { prepared_by_name: { contains: q, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.quotations.findMany({
      where,
      include: { quotation_items: { orderBy: [{ sort_order: 'asc' }, { item_id: 'asc' }] } },
      orderBy: [{ created_at: 'desc' }, { quotation_id: 'desc' }],
    });
    return rows.map((r) => mapSummary(r));
  }

  async findById(quotationId: number): Promise<Quotation | null> {
    const row = await this.prisma.quotations.findFirst({
      where: { quotation_id: quotationId, deleted_at: null },
      include: { quotation_items: { orderBy: [{ sort_order: 'asc' }, { item_id: 'asc' }] } },
    });
    if (!row) return null;

    const rootId = row.root_quotation_id ?? row.quotation_id;
    const revRows = await this.prisma.quotations.findMany({
      where: {
        deleted_at: null,
        OR: [{ quotation_id: rootId }, { root_quotation_id: rootId }],
      },
      select: {
        quotation_id: true,
        offer_number: true,
        revision: true,
        status: true,
        quotation_date: true,
        created_at: true,
      },
      orderBy: { revision: 'desc' },
    });

    const revisions: QuotationRevisionSummary[] = revRows.map((r) => ({
      quotation_id: r.quotation_id,
      offer_number: r.offer_number,
      revision: r.revision,
      status: r.status as QuotationStatus,
      quotation_date: toDateStr(r.quotation_date),
      created_at: r.created_at,
    }));

    return mapQuotation(row, revisions);
  }

  async getPreparedByDefaults(empId: number): Promise<QuotationPreparedByDefaults | null> {
    const emp = await this.prisma.employees.findUnique({
      where: { emp_id: empId },
      select: {
        emp_id: true,
        name: true,
        email: true,
        mob: true,
      },
    });
    if (!emp) return null;
    return {
      emp_id: emp.emp_id,
      name: emp.name?.trim() || 'Sales User',
      date: new Date().toISOString().slice(0, 10),
      email: emp.email ?? null,
      phone: emp.mob ?? null,
    };
  }

  async create(input: UpsertQuotationInput, actorEmpId: number): Promise<Quotation> {
    const offerMonth = computeOfferMonth(input.quotation_date);

    const createdId = await this.prisma.$transaction(async (tx) => {
      // Atomic monthly sequence allocation safe against concurrent duplicate offer numbers.
      const seqRows = await tx.$queryRaw<Array<{ last_seq: number }>>`
        INSERT INTO quotation_offer_sequences (offer_month, last_seq)
        VALUES (${offerMonth}, 1)
        ON CONFLICT (offer_month)
        DO UPDATE SET last_seq = quotation_offer_sequences.last_seq + 1
        RETURNING last_seq
      `;
      const seqNo = Number(seqRows[0]?.last_seq ?? 1);
      const offerNumber = formatOfferNumber({
        company: input.kind_attn_company_name,
        service: input.service_type,
        mmyy: offerMonth,
        sequenceNo: seqNo,
        revision: 0,
      });

      const created = await tx.quotations.create({
        data: {
          offer_number: offerNumber,
          offer_sequence_month: offerMonth,
          offer_sequence_no: seqNo,
          revision: 0,
          quotation_date: new Date(`${input.quotation_date}T00:00:00Z`),
          valid_until: input.valid_until ? new Date(`${input.valid_until}T00:00:00Z`) : null,
          status: 'draft',
          template_id: input.template_id ?? null,
          service_type: input.service_type,
          project_id: input.project_id ?? null,
          client_id: input.client_id ?? null,
          lead_id: input.lead_id ?? null,
          company_id: input.company_id ?? null,
          contact_person: input.contact_person ?? null,
          kind_attn_client_name: input.kind_attn_client_name ?? null,
          kind_attn_company_name: input.kind_attn_company_name,
          kind_attn_location: input.kind_attn_location ?? null,
          prepared_by_emp_id: actorEmpId,
          prepared_by_name: input.prepared_by_name,
          prepared_by_date: new Date(`${input.prepared_by_date}T00:00:00Z`),
          prepared_by_email: input.prepared_by_email ?? null,
          prepared_by_phone: input.prepared_by_phone ?? null,
          title: input.title,
          about_us: input.about_us,
          major_services: input.major_services,
          system_overview: input.system_overview ?? null,
          key_highlights: input.key_highlights ?? null,
          objective: input.objective ?? null,
          terms_and_conditions: input.terms_and_conditions ?? null,
          signature_block: input.signature_block ?? null,
          cover_photo: input.cover_photo ?? null,
          about_photo: input.about_photo ?? null,
          logo_photo: input.logo_photo ?? null,
          gst_percent: new Prisma.Decimal(input.gst_percent ?? 0),
          created_by: actorEmpId,
        },
      });

      await tx.quotations.update({
        where: { quotation_id: created.quotation_id },
        data: { root_quotation_id: created.quotation_id },
      });

      if (input.items.length > 0) {
        await tx.quotation_items.createMany({
          data: input.items.map((it, idx) => ({
            quotation_id: created.quotation_id,
            sr_no: idx + 1,
            service_name: it.service_name,
            description: it.description ?? null,
            key_features: it.key_features ?? null,
            unit: it.unit ?? null,
            amount: it.amount !== null && it.amount !== undefined ? new Prisma.Decimal(it.amount) : null,
            amount_note: it.amount_note ?? null,
            sort_order: idx + 1,
          })),
        });
      }

      return created.quotation_id;
    });

    const full = await this.findById(createdId);
    if (!full) throw new NotFoundSalesError(`Quotation ${createdId} not found`);
    return full;
  }

  async updateDraft(quotationId: number, input: UpsertQuotationInput, actorEmpId: number): Promise<Quotation> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.quotations.findFirst({
        where: { quotation_id: quotationId, deleted_at: null },
      });
      if (!current) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);

      const offerNumber = formatOfferNumber({
        company: input.kind_attn_company_name,
        service: input.service_type,
        mmyy: current.offer_sequence_month,
        sequenceNo: current.offer_sequence_no,
        revision: current.revision,
      });

      await tx.quotations.update({
        where: { quotation_id: quotationId },
        data: {
          offer_number: offerNumber,
          quotation_date: new Date(`${input.quotation_date}T00:00:00Z`),
          valid_until: input.valid_until ? new Date(`${input.valid_until}T00:00:00Z`) : null,
          template_id: input.template_id ?? null,
          service_type: input.service_type,
          project_id: input.project_id ?? null,
          client_id: input.client_id ?? null,
          lead_id: input.lead_id ?? null,
          company_id: input.company_id ?? null,
          contact_person: input.contact_person ?? null,
          kind_attn_client_name: input.kind_attn_client_name ?? null,
          kind_attn_company_name: input.kind_attn_company_name,
          kind_attn_location: input.kind_attn_location ?? null,
          prepared_by_name: input.prepared_by_name,
          prepared_by_date: new Date(`${input.prepared_by_date}T00:00:00Z`),
          prepared_by_email: input.prepared_by_email ?? null,
          prepared_by_phone: input.prepared_by_phone ?? null,
          title: input.title,
          about_us: input.about_us,
          major_services: input.major_services,
          system_overview: input.system_overview ?? null,
          key_highlights: input.key_highlights ?? null,
          objective: input.objective ?? null,
          terms_and_conditions: input.terms_and_conditions ?? null,
          signature_block: input.signature_block ?? null,
          cover_photo: input.cover_photo ?? null,
          about_photo: input.about_photo ?? null,
          logo_photo: input.logo_photo ?? null,
          gst_percent: new Prisma.Decimal(input.gst_percent ?? 0),
          updated_at: new Date(),
          updated_by: actorEmpId,
        },
      });

      await tx.quotation_items.deleteMany({ where: { quotation_id: quotationId } });
      if (input.items.length > 0) {
        await tx.quotation_items.createMany({
          data: input.items.map((it, idx) => ({
            quotation_id: quotationId,
            sr_no: idx + 1,
            service_name: it.service_name,
            description: it.description ?? null,
            key_features: it.key_features ?? null,
            unit: it.unit ?? null,
            amount: it.amount !== null && it.amount !== undefined ? new Prisma.Decimal(it.amount) : null,
            amount_note: it.amount_note ?? null,
            sort_order: idx + 1,
          })),
        });
      }
    });

    const full = await this.findById(quotationId);
    if (!full) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);
    return full;
  }

  async updateStatus(quotationId: number, status: QuotationStatus, actorEmpId: number): Promise<Quotation> {
    await this.prisma.quotations.update({
      where: { quotation_id: quotationId },
      data: {
        status,
        updated_at: new Date(),
        updated_by: actorEmpId,
      },
    });
    const full = await this.findById(quotationId);
    if (!full) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);
    return full;
  }

  async revise(quotationId: number, actorEmpId: number): Promise<Quotation> {
    const newId = await this.prisma.$transaction(async (tx) => {
      const source = await tx.quotations.findFirst({
        where: { quotation_id: quotationId, deleted_at: null },
        include: { quotation_items: { orderBy: [{ sort_order: 'asc' }, { item_id: 'asc' }] } },
      });
      if (!source) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);

      const rootId = source.root_quotation_id ?? source.quotation_id;
      const maxRow = await tx.quotations.aggregate({
        where: {
          deleted_at: null,
          OR: [{ quotation_id: rootId }, { root_quotation_id: rootId }],
        },
        _max: { revision: true },
      });
      const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
      const nextRev = (maxRow._max.revision ?? source.revision) + 1;
      const offerNumber = formatOfferNumber({
        company: source.kind_attn_company_name,
        service: source.service_type,
        mmyy: source.offer_sequence_month,
        sequenceNo: source.offer_sequence_no,
        revision: nextRev,
      });

      const created = await tx.quotations.create({
        data: {
          offer_number: offerNumber,
          offer_sequence_month: source.offer_sequence_month,
          offer_sequence_no: source.offer_sequence_no,
          revision: nextRev,
          root_quotation_id: rootId,
          parent_quotation_id: source.quotation_id,
          quotation_date: today,
          // The new revision stays open for as many days as the one before it.
          valid_until: source.valid_until
            ? new Date(today.getTime() + Math.max(0, source.valid_until.getTime() - source.quotation_date.getTime()))
            : null,
          status: 'draft',
          template_id: source.template_id,
          service_type: source.service_type,
          project_id: source.project_id,
          client_id: source.client_id,
          lead_id: source.lead_id,
          company_id: source.company_id,
          contact_person: source.contact_person,
          kind_attn_client_name: source.kind_attn_client_name,
          kind_attn_company_name: source.kind_attn_company_name,
          kind_attn_location: source.kind_attn_location,
          prepared_by_emp_id: actorEmpId,
          prepared_by_name: source.prepared_by_name,
          prepared_by_date: new Date(),
          prepared_by_email: source.prepared_by_email,
          prepared_by_phone: source.prepared_by_phone,
          title: source.title,
          about_us: source.about_us,
          major_services: source.major_services,
          system_overview: source.system_overview,
          key_highlights: source.key_highlights,
          objective: source.objective,
          terms_and_conditions: source.terms_and_conditions,
          signature_block: source.signature_block,
          cover_photo: source.cover_photo,
          about_photo: source.about_photo,
          logo_photo: source.logo_photo,
          gst_percent: source.gst_percent,
          created_by: actorEmpId,
        },
      });

      if (source.quotation_items.length > 0) {
        await tx.quotation_items.createMany({
          data: source.quotation_items.map((it, idx) => ({
            quotation_id: created.quotation_id,
            sr_no: idx + 1,
            service_name: it.service_name,
            description: it.description,
            key_features: it.key_features,
            unit: it.unit,
            amount: it.amount,
            amount_note: it.amount_note,
            sort_order: idx + 1,
          })),
        });
      }

      return created.quotation_id;
    });

    const full = await this.findById(newId);
    if (!full) throw new NotFoundSalesError(`Quotation ${newId} not found`);
    return full;
  }

  async softDelete(quotationId: number, actorEmpId: number): Promise<void> {
    await this.prisma.quotations.update({
      where: { quotation_id: quotationId },
      data: {
        deleted_at: new Date(),
        deleted_by: actorEmpId,
      },
    });
  }
}
