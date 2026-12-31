import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FieldValidationError } from '../../domain/errors/sales.errors';
import { EmailDocument, EmailTemplateData, EmailTemplateRow, SalesEmailTemplateRepositoryPort } from '../../application/ports/sales-email.port';

const sql = Prisma.sql;
const like = (s: string) => `%${s.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const COLUMNS = sql`t.template_id, t.name, t.category, t.subject, t.body_html, t.document_ids, t.is_active, t.created_at, t.updated_at, e.name AS updated_by`;
const FROM = sql`FROM sales_email_templates t LEFT JOIN employees e ON e.emp_id = COALESCE(t.updated_by, t.created_by)`;

@Injectable()
export class PrismaSalesEmailTemplateRepository implements SalesEmailTemplateRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async list(p: { q?: string; category?: string; is_active?: boolean }) {
    const conds = [sql`true`];
    if (p.q?.trim()) conds.push(sql`(t.name ILIKE ${like(p.q)} OR t.subject ILIKE ${like(p.q)})`);
    if (p.category) conds.push(sql`t.category = ${p.category}`);
    if (p.is_active !== undefined) conds.push(sql`t.is_active = ${p.is_active}`);
    return this.prisma.$queryRaw<EmailTemplateRow[]>(sql`SELECT ${COLUMNS} ${FROM} WHERE ${Prisma.join(conds, ' AND ')} ORDER BY t.is_active DESC, lower(t.name) LIMIT 500`);
  }

  async get(templateId: number) {
    const rows = await this.prisma.$queryRaw<EmailTemplateRow[]>(sql`SELECT ${COLUMNS} ${FROM} WHERE t.template_id = ${templateId}`);
    return rows[0] ?? null;
  }

  async nameTaken(name: string, exceptId?: number) {
    const rows = await this.prisma.$queryRaw<unknown[]>(sql`
      SELECT 1 FROM sales_email_templates WHERE lower(name) = lower(${name}) AND template_id IS DISTINCT FROM ${exceptId ?? null}::int`);
    return rows.length > 0;
  }

  async create(d: EmailTemplateData, actorEmpId: number) {
    const rows = await this.unique(() =>
      this.prisma.$queryRaw<{ template_id: number }[]>(sql`
        INSERT INTO sales_email_templates (name, category, subject, body_html, document_ids, is_active, created_by)
        VALUES (${d.name}, ${d.category}, ${d.subject}, ${d.body_html}, ${d.document_ids}::int[], ${d.is_active}, ${actorEmpId}) RETURNING template_id`),
    );
    await this.log(rows[0].template_id, 'EMAIL_TEMPLATE_ADDED', `Added the template ${d.name}`, actorEmpId);
    return rows[0].template_id;
  }

  async update(templateId: number, d: EmailTemplateData, actorEmpId: number) {
    await this.unique(() =>
      this.prisma.$executeRaw(sql`
        UPDATE sales_email_templates SET name = ${d.name}, category = ${d.category}, subject = ${d.subject}, body_html = ${d.body_html},
               document_ids = ${d.document_ids}::int[], is_active = ${d.is_active}, updated_at = clock_timestamp(), updated_by = ${actorEmpId}
         WHERE template_id = ${templateId}`),
    );
    await this.log(templateId, 'EMAIL_TEMPLATE_UPDATED', `Changed the template ${d.name}`, actorEmpId);
  }

  async documents(ids: number[]) {
    if (ids.length === 0) return [];
    const rows = await this.prisma.$queryRaw<EmailDocument[]>(sql`
      SELECT d.document_id, v.version_id, d.name, v.file_name, v.file_size, v.file_type, v.mime_type, v.file_url, d.available_for, d.is_active
        FROM sales_documents d JOIN sales_document_versions v ON v.version_id = d.current_version_id
       WHERE d.deleted_at IS NULL AND d.document_id = ANY(${ids}::int[])`);
    return ids.flatMap((id) => rows.filter((r) => r.document_id === id));
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (String((err as Error).message).includes('uq_sales_email_templates_name') || JSON.stringify((err as { meta?: unknown }).meta ?? '').includes('23505')) {
        throw new FieldValidationError([{ field: 'name', message: 'A template with this name exists. Use another name.' }]);
      }
      throw err;
    }
  }

  private async log(id: number, event: string, summary: string, actor: number) {
    await this.prisma.activity_logs.create({ data: { entity_type: 'EMAIL_TEMPLATE', entity_id: id, event, summary, performed_by: actor } });
  }
}
