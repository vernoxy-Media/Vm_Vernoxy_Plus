import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { SalesWhatsAppTemplateRepositoryPort, TemplateUseRow, WhatsAppTemplateData, WhatsAppTemplateRow } from '../../application/ports/sales-whatsapp.port';
import { FieldValidationError } from '../../domain/errors/sales.errors';
import type { ApprovalStatus } from '../../domain/services/whatsapp.service';
import { WHATSAPP_STATUS } from './prisma-sales-whatsapp.repository';

const sql = Prisma.sql;
const SELECT = sql`
  SELECT t.template_id, t.name, t.category, t.language, t.body, t.document_id, t.media_kind, t.provider_name, t.provider_id, t.approval_status, t.approval_reason, t.is_active,
         (SELECT count(*)::int FROM crm_campaign_whatsapp w WHERE w.template_id = t.template_id AND w.status IN ('Sent', 'Delivered', 'Read')) AS sent_count,
         e.name AS updated_by, COALESCE(t.updated_by, t.created_by) AS owner_emp_id
    FROM sales_whatsapp_templates t LEFT JOIN employees e ON e.emp_id = COALESCE(t.updated_by, t.created_by)`;

@Injectable()
export class PrismaSalesWhatsAppTemplateRepository implements SalesWhatsAppTemplateRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  list(p: { usable?: boolean } = {}) {
    const where = p.usable ? sql`t.is_active AND t.approval_status = 'Approved'` : sql`true`;
    return this.prisma.$queryRaw<WhatsAppTemplateRow[]>(sql`${SELECT} WHERE ${where} ORDER BY t.is_active DESC, lower(t.name) LIMIT 500`);
  }
  async get(id: number) {
    return (await this.prisma.$queryRaw<WhatsAppTemplateRow[]>(sql`${SELECT} WHERE t.template_id = ${id}`))[0] ?? null;
  }
  async byProvider(providerId: string) {
    return (await this.prisma.$queryRaw<WhatsAppTemplateRow[]>(sql`${SELECT} WHERE t.provider_id = ${providerId}`))[0] ?? null;
  }
  async nameTaken(name: string, exceptId?: number) {
    return (await this.prisma.$queryRaw<unknown[]>(sql`SELECT 1 FROM sales_whatsapp_templates WHERE lower(name) = lower(${name}) AND template_id IS DISTINCT FROM ${exceptId ?? null}::int`)).length > 0;
  }

  async create(d: WhatsAppTemplateData, actor: number) {
    const rows = await this.unique(() =>
      this.prisma.$queryRaw<{ template_id: number }[]>(sql`
        INSERT INTO sales_whatsapp_templates (name, category, language, body, document_id, media_kind, is_active, created_by)
        VALUES (${d.name}, ${d.category}, ${d.language}, ${d.body}, ${d.document_id}::int, ${d.media_kind}, ${d.is_active}, ${actor}) RETURNING template_id`),
    );
    await this.log(rows[0].template_id, 'WHATSAPP_TEMPLATE_ADDED', `Added the WhatsApp template ${d.name}`, actor);
    return rows[0].template_id;
  }

  async update(id: number, d: WhatsAppTemplateData, actor: number) {
    const done = await this.unique(() =>
      this.prisma.$executeRaw(sql`
        UPDATE sales_whatsapp_templates SET name = ${d.name}, category = ${d.category}, language = ${d.language}, body = ${d.body}, document_id = ${d.document_id}::int, media_kind = ${d.media_kind},
               is_active = ${d.is_active}, updated_at = clock_timestamp(), updated_by = ${actor}
         WHERE template_id = ${id} AND approval_status IN ('Draft', 'Rejected')`),
    );
    if (done > 0) await this.log(id, 'WHATSAPP_TEMPLATE_UPDATED', `Changed the WhatsApp template ${d.name}`, actor);
    return done > 0;
  }

  async setActive(id: number, active: boolean, actor: number) {
    await this.prisma.$executeRaw(sql`UPDATE sales_whatsapp_templates SET is_active = ${active}, updated_at = clock_timestamp() WHERE template_id = ${id}`);
    await this.log(id, 'WHATSAPP_TEMPLATE_UPDATED', `Made the WhatsApp template ${active ? 'active' : 'inactive'}`, actor);
  }

  async claim(id: number, providerName: string, actor: number) {
    const done = await this.prisma.$executeRaw(sql`
      UPDATE sales_whatsapp_templates SET approval_status = 'Pending', approval_reason = NULL, provider_name = ${providerName}, provider_id = NULL, updated_at = clock_timestamp(), updated_by = ${actor}
       WHERE template_id = ${id} AND approval_status IN ('Draft', 'Rejected')`);
    if (done > 0) await this.log(id, 'WHATSAPP_TEMPLATE_SUBMITTED', 'Sent the WhatsApp template to Meta for approval', actor);
    return done > 0;
  }

  async submitted(id: number, providerId: string) {
    await this.prisma.$executeRaw(sql`UPDATE sales_whatsapp_templates SET provider_id = ${providerId} WHERE template_id = ${id}`);
  }

  async setApproval(id: number, status: ApprovalStatus, reason: string | null) {
    await this.prisma.$executeRaw(sql`UPDATE sales_whatsapp_templates SET approval_status = ${status}, approval_reason = ${reason?.slice(0, 500) ?? null} WHERE template_id = ${id}`);
  }

  uses(id: number, managerEmpId?: number) {
    return this.prisma.$queryRaw<TemplateUseRow[]>(sql`
      SELECT w.message_id, w.campaign_id, c.name AS campaign_name, w.campaign_company_id, co.name AS company_name, w.to_phone, e.name AS sent_by_name, ${WHATSAPP_STATUS} AS status, COALESCE(w.sent_at, w.created_at) AS at
        FROM crm_campaign_whatsapp w JOIN crm_campaigns c ON c.campaign_id = w.campaign_id JOIN companies co ON co.company_id = w.company_id LEFT JOIN employees e ON e.emp_id = w.sent_by
       WHERE w.template_id = ${id} AND ${managerEmpId === undefined ? sql`true` : sql`COALESCE(c.manager_id, c.created_by) = ${managerEmpId}`}
       ORDER BY w.created_at DESC, w.message_id DESC LIMIT 100`);
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (String((err as Error).message).includes('uq_sales_whatsapp_templates_name') || JSON.stringify((err as { meta?: unknown }).meta ?? '').includes('23505')) {
        throw new FieldValidationError([{ field: 'name', message: 'A template with this name exists. Use another name.' }]);
      }
      throw err;
    }
  }
  private async log(id: number, event: string, summary: string, actor: number) {
    await this.prisma.activity_logs.create({ data: { entity_type: 'WHATSAPP_TEMPLATE', entity_id: id, event, summary, performed_by: actor } });
  }
}
