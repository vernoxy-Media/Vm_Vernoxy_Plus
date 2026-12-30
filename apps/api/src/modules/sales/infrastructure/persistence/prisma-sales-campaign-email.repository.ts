import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { CampaignEmailDetail, CampaignEmailRow, NewCampaignEmail, SalesCampaignEmailRepositoryPort } from '../../application/ports/sales-email.port';

const sql = Prisma.sql;

/** The server stopped in the middle of sending: after ten minutes no answer will come any more. For `crm_campaign_emails m`. */
const LOST = sql`(m.status = 'Sending' AND m.created_at < now() - interval '10 minutes')`;
export const EMAIL_STATUS = sql`CASE WHEN ${LOST} THEN 'Failed' ELSE m.status END`;

const COLUMNS = sql`
  m.email_id, m.campaign_id, c.name AS campaign_name, m.campaign_company_id, co.name AS company_name, m.contact_name, m.from_email, m.to_email, m.cc, m.bcc,
  m.subject, m.template_name, ${EMAIL_STATUS} AS status,
  CASE WHEN ${LOST} THEN 'The result is not known. Check your Sent folder before you send it again.' ELSE m.error END AS error,
  m.sent_by, e.name AS sent_by_name, COALESCE(m.sent_at, m.created_at) AS at,
  COALESCE((SELECT json_agg(json_build_object('document_id', d.document_id, 'version_no', v.version_no, 'name', d.name, 'file_name', v.file_name, 'file_size', v.file_size) ORDER BY d.name)
              FROM crm_campaign_email_documents x JOIN sales_document_versions v ON v.version_id = x.version_id JOIN sales_documents d ON d.document_id = x.document_id
             WHERE x.email_id = m.email_id), '[]'::json) AS documents`;
const FROM = sql`
  FROM crm_campaign_emails m
  JOIN crm_campaigns c ON c.campaign_id = m.campaign_id
  JOIN companies co ON co.company_id = m.company_id
  LEFT JOIN employees e ON e.emp_id = m.sent_by`;

@Injectable()
export class PrismaSalesCampaignEmailRepository implements SalesCampaignEmailRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async create(d: NewCampaignEmail) {
    const rows = await this.prisma.$queryRaw<{ email_id: number }[]>(sql`
      WITH made AS (
        INSERT INTO crm_campaign_emails (campaign_id, campaign_company_id, company_id, contact_id, contact_name, from_email, to_email, cc, bcc, subject, body_html,
                                         template_id, template_name, message_id, request_key, sent_by)
        VALUES (${d.campaign_id}, ${d.campaign_company_id}, ${d.company_id}, ${d.contact_id}::int, ${d.contact_name}, ${d.from_email}, ${d.to_email}, ${d.cc}::text[], ${d.bcc}::text[],
                ${d.subject}, ${d.body_html}, ${d.template_id}::int, ${d.template_name}, ${d.message_id}, ${d.request_key}::uuid, ${d.sent_by})
        ON CONFLICT (sent_by, request_key) DO NOTHING RETURNING email_id
      ), files AS (
        INSERT INTO crm_campaign_email_documents (email_id, document_id, version_id)
        SELECT made.email_id, f.document_id, f.version_id FROM made, unnest(${d.documents.map((x) => x.document_id)}::int[], ${d.documents.map((x) => x.version_id)}::int[]) AS f(document_id, version_id)
      )
      SELECT email_id FROM made`);
    return rows[0]?.email_id ?? null;
  }

  async byRequest(empId: number, requestKey: string) {
    const rows = await this.prisma.$queryRaw<{ email_id: number; campaign_company_id: number }[]>(sql`
      SELECT email_id, campaign_company_id FROM crm_campaign_emails WHERE sent_by = ${empId} AND request_key = ${requestKey}::uuid`);
    return rows[0] ?? null;
  }

  async markSent(emailId: number, note: string) {
    await this.prisma.$executeRaw(sql`
      WITH comm AS (
        INSERT INTO crm_communications (company_id, contact_id, contact_person_name, type, communication_date, what_discussed, created_by)
        SELECT company_id, contact_id, contact_name, 'Email', clock_timestamp(), ${note}, sent_by FROM crm_campaign_emails WHERE email_id = ${emailId} AND status = 'Sending'
        RETURNING communication_id
      )
      UPDATE crm_campaign_emails SET status = 'Sent', sent_at = clock_timestamp(), communication_id = comm.communication_id FROM comm WHERE email_id = ${emailId}`);
  }

  async markFailed(emailId: number, error: string) {
    await this.prisma.$executeRaw(sql`UPDATE crm_campaign_emails SET status = 'Failed', error = ${error.slice(0, 500)} WHERE email_id = ${emailId} AND status = 'Sending'`);
  }

  list(campaignCompanyId: number) {
    return this.prisma.$queryRaw<CampaignEmailRow[]>(sql`
      SELECT ${COLUMNS} ${FROM} WHERE m.campaign_company_id = ${campaignCompanyId} ORDER BY m.created_at DESC, m.email_id DESC LIMIT 100`);
  }

  async get(emailId: number) {
    const rows = await this.prisma.$queryRaw<CampaignEmailDetail[]>(sql`SELECT ${COLUMNS}, m.body_html ${FROM} WHERE m.email_id = ${emailId}`);
    return rows[0] ?? null;
  }

  async countLastDay(empId: number) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(sql`
      SELECT count(*)::int AS n FROM crm_campaign_emails WHERE sent_by = ${empId} AND status IN ('Sending', 'Sent', 'Bounced') AND created_at > now() - interval '24 hours'`);
    return rows[0].n;
  }
}
