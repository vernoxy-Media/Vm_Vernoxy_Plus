import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  CampaignWhatsAppDetail, NewCampaignWhatsApp, NewWhatsAppAccount, NewWhatsAppReply, SalesWhatsAppRepositoryPort, StatusUpdate, WhatsAppAccountRecord, WhatsAppPerson,
} from '../../application/ports/sales-whatsapp.port';
import { canMove, showNumber, WhatsAppStatus } from '../../domain/services/whatsapp.service';

const sql = Prisma.sql;

/** No answer came for ten minutes. A late update of WhatsApp still puts it right. For `crm_campaign_whatsapp w`. */
const LOST = sql`(w.status = 'Sending' AND w.created_at < now() - interval '10 minutes')`;
export const WHATSAPP_STATUS = sql`CASE WHEN ${LOST} THEN 'Failed' ELSE w.status END`;
export const WHATSAPP_ERROR = sql`CASE WHEN ${LOST} THEN 'WhatsApp gave no answer, so the result is not known.' ELSE w.error END`;

const samePerson = (p: WhatsAppPerson) =>
  sql`(k.phone = ${p.phone ?? null}::text OR k.wa_id = ${p.phone ?? null}::text OR k.wa_user_id = ${p.user_id ?? null}::text)`;

interface Locked {
  message_id: number;
  status: WhatsAppStatus;
  communication_id: number | null;
  company_id: number;
  contact_id: number | null;
  contact_name: string | null;
  to_phone: string;
  body: string;
  sent_by: number;
  template_id: number | null;
}

@Injectable()
export class PrismaSalesWhatsAppRepository implements SalesWhatsAppRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  // ----------------------------------------------------------- account ----

  async account() {
    const rows = await this.prisma.$queryRaw<WhatsAppAccountRecord[]>(sql`
      SELECT phone_number_id, waba_id, app_id, display_phone, verified_name, token_enc, app_secret_enc, verify_token, status, token_expires_at, last_error, last_webhook_at, connected_at
        FROM sales_whatsapp_account WHERE account_id = 1`);
    return rows[0] ?? null;
  }

  async connect(a: NewWhatsAppAccount, actor: number) {
    await this.prisma.$executeRaw(sql`
      INSERT INTO sales_whatsapp_account (phone_number_id, waba_id, app_id, display_phone, verified_name, token_enc, app_secret_enc, token_expires_at, verify_token, updated_by)
      VALUES (${a.phone_number_id}, ${a.waba_id}, ${a.app_id}, ${a.display_phone}, ${a.verified_name}, ${a.token_enc}, ${a.app_secret_enc}, ${a.token_expires_at}::timestamptz, ${a.verify_token}, ${actor})
      ON CONFLICT (account_id) DO UPDATE SET phone_number_id = EXCLUDED.phone_number_id, waba_id = EXCLUDED.waba_id, app_id = EXCLUDED.app_id,
        display_phone = EXCLUDED.display_phone, verified_name = EXCLUDED.verified_name, token_enc = EXCLUDED.token_enc, app_secret_enc = EXCLUDED.app_secret_enc,
        token_expires_at = EXCLUDED.token_expires_at, status = 'Connected', last_error = NULL, connected_at = clock_timestamp(), updated_at = clock_timestamp(), updated_by = EXCLUDED.updated_by`);
    await this.log('WHATSAPP_CONNECTED', `Connected WhatsApp Business (${a.display_phone})`, actor);
  }

  async needsReconnect(reason: string) {
    await this.prisma.$executeRaw(sql`
      UPDATE sales_whatsapp_account SET status = 'Reconnect needed', last_error = ${reason.slice(0, 500)}, updated_at = clock_timestamp() WHERE account_id = 1 AND status = 'Connected'`);
  }

  async disconnect(actor: number) {
    const done = await this.prisma.$executeRaw(sql`
      UPDATE sales_whatsapp_account SET status = 'Disconnected', token_enc = NULL, app_secret_enc = NULL, last_error = NULL, token_expires_at = NULL, updated_at = clock_timestamp(), updated_by = ${actor}
       WHERE account_id = 1 AND status <> 'Disconnected'`);
    if (done > 0) await this.log('WHATSAPP_DISCONNECTED', 'Disconnected WhatsApp Business', actor);
  }

  async webhookSeen() {
    await this.prisma.$executeRaw(sql`UPDATE sales_whatsapp_account SET last_webhook_at = clock_timestamp() WHERE account_id = 1`);
  }

  // ---------------------------------------------------------- messages ----

  async create(d: NewCampaignWhatsApp) {
    const rows = await this.prisma.$queryRaw<{ message_id: number }[]>(sql`
      INSERT INTO crm_campaign_whatsapp (campaign_id, campaign_company_id, company_id, contact_id, contact_name, to_phone, body, template_id, template_name, document_id, version_id, request_key, sent_by)
      VALUES (${d.campaign_id}, ${d.campaign_company_id}, ${d.company_id}, ${d.contact_id}::int, ${d.contact_name}, ${d.to_phone}, ${d.body}, ${d.template_id}::int, ${d.template_name},
              ${d.document_id}::int, ${d.version_id}::int, ${d.request_key}::uuid, ${d.sent_by})
      ON CONFLICT (sent_by, request_key) DO NOTHING RETURNING message_id`);
    return rows[0]?.message_id ?? null;
  }

  async byRequest(empId: number, requestKey: string) {
    const rows = await this.prisma.$queryRaw<{ message_id: number; campaign_company_id: number }[]>(sql`
      SELECT message_id, campaign_company_id FROM crm_campaign_whatsapp WHERE sent_by = ${empId} AND request_key = ${requestKey}::uuid`);
    return rows[0] ?? null;
  }

  async get(messageId: number) {
    const rows = await this.prisma.$queryRaw<CampaignWhatsAppDetail[]>(sql`
      SELECT w.message_id, w.campaign_id, c.name AS campaign_name, w.campaign_company_id, co.name AS company_name, w.contact_name, w.to_phone, w.body, w.template_name,
             ${WHATSAPP_STATUS} AS status, ${WHATSAPP_ERROR} AS error, w.provider_message_id, w.sent_by, e.name AS sent_by_name, COALESCE(w.sent_at, w.created_at) AS at, w.delivered_at, w.read_at,
             (SELECT json_build_object('document_id', d.document_id, 'version_no', v.version_no, 'name', d.name, 'file_name', v.file_name, 'file_size', v.file_size)
                FROM sales_document_versions v JOIN sales_documents d ON d.document_id = w.document_id WHERE v.version_id = w.version_id) AS document,
             COALESCE((SELECT json_agg(json_build_object('reply_id', r.reply_id, 'from_name', r.from_name, 'body', r.body, 'received_at', r.received_at) ORDER BY r.received_at, r.reply_id)
                         FROM crm_campaign_whatsapp_replies r WHERE r.message_id = w.message_id), '[]'::json) AS replies
        FROM crm_campaign_whatsapp w
        JOIN crm_campaigns c ON c.campaign_id = w.campaign_id
        JOIN companies co ON co.company_id = w.company_id
        LEFT JOIN employees e ON e.emp_id = w.sent_by
       WHERE w.message_id = ${messageId}`);
    return rows[0] ?? null;
  }

  async note(messageId: number, text: string) {
    await this.prisma.$executeRaw(sql`UPDATE crm_campaign_whatsapp SET error = ${text.slice(0, 500)} WHERE message_id = ${messageId} AND status = 'Sending'`);
  }

  async applyStatus(u: StatusUpdate) {
    const own = u.message_id !== undefined && u.request_key !== undefined ? sql`(w.message_id = ${u.message_id} AND w.request_key = ${u.request_key}::uuid)` : sql`false`;
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Locked[]>(sql`
          SELECT w.message_id, w.status, w.communication_id, w.company_id, w.contact_id, w.contact_name, w.to_phone, w.body, w.sent_by, w.template_id
            FROM crm_campaign_whatsapp w WHERE ${own} OR w.provider_message_id = ${u.provider_message_id ?? null}::text FOR UPDATE`);
        const m = rows[0];
        if (!m) return null;
        const answer = { to_phone: m.to_phone, template_id: m.template_id };
        if (!canMove(m.status, u.status)) {
          // The answer of our own request can come after the first update of WhatsApp
          if (u.provider_message_id) await tx.$executeRaw(sql`UPDATE crm_campaign_whatsapp SET provider_message_id = ${u.provider_message_id} WHERE message_id = ${m.message_id} AND provider_message_id IS NULL`);
          return answer;
        }
        let communication = m.communication_id;
        if (u.status !== 'Failed' && communication === null) {
          const made = await tx.$queryRaw<{ communication_id: number }[]>(sql`
            INSERT INTO crm_communications (company_id, contact_id, contact_person_name, type, communication_date, what_discussed, created_by)
            VALUES (${m.company_id}, ${m.contact_id}::int, ${m.contact_name}, 'WhatsApp', ${u.at}::timestamptz, ${`WhatsApp to ${showNumber(m.to_phone)}: ${m.body || 'a file'}`}, ${m.sent_by}) RETURNING communication_id`);
          communication = made[0].communication_id;
        } else if (u.status === 'Failed' && communication !== null) {
          await tx.$executeRaw(sql`UPDATE crm_communications SET deleted_at = clock_timestamp() WHERE communication_id = ${communication}`);
        }
        await tx.$executeRaw(sql`
          UPDATE crm_campaign_whatsapp
             SET status = ${u.status}, error = ${u.status === 'Failed' ? (u.error ?? 'WhatsApp gave no reason.').slice(0, 500) : null}::text, communication_id = ${communication}::int,
                 provider_message_id = COALESCE(provider_message_id, ${u.provider_message_id ?? null}::text),
                 sent_at = CASE WHEN ${u.status} = 'Failed' THEN sent_at ELSE COALESCE(sent_at, ${u.at}::timestamptz) END,
                 delivered_at = CASE WHEN ${u.status} IN ('Delivered', 'Read') THEN COALESCE(delivered_at, ${u.at}::timestamptz) ELSE delivered_at END,
                 read_at = CASE WHEN ${u.status} = 'Read' THEN ${u.at}::timestamptz ELSE read_at END
           WHERE message_id = ${m.message_id}`);
        return answer;
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  }

  // ------------------------------------------------- people and replies ----

  async person(p: WhatsAppPerson) {
    const rows = await this.prisma.$queryRaw<{ last_reply_at: Date | null; opted_out_at: Date | null }[]>(sql`
      SELECT max(k.last_reply_at) AS last_reply_at, max(k.opted_out_at) AS opted_out_at FROM sales_whatsapp_contacts k WHERE ${samePerson(p)}`);
    return rows[0];
  }

  async remember(p: WhatsAppPerson, change: { replied_at?: Date; opted_out?: Date | null } = {}) {
    if (!p.phone && !p.user_id) return;
    const opted = change.opted_out === undefined ? sql`k.opted_out_at` : sql`${change.opted_out}::timestamptz`;
    const update = () =>
      this.prisma.$executeRaw(sql`
        UPDATE sales_whatsapp_contacts k
           SET last_reply_at = GREATEST(k.last_reply_at, ${change.replied_at ?? null}::timestamptz), opted_out_at = ${opted}, updated_at = clock_timestamp(),
               wa_id = COALESCE(k.wa_id, ${p.phone ?? null}::text),
               wa_user_id = COALESCE(k.wa_user_id, CASE WHEN NOT EXISTS (SELECT 1 FROM sales_whatsapp_contacts o WHERE o.wa_user_id = ${p.user_id ?? null}::text) THEN ${p.user_id ?? null}::text END)
         WHERE ${samePerson(p)}`);
    if ((await update()) > 0) return;
    const made = await this.prisma.$executeRaw(sql`
      INSERT INTO sales_whatsapp_contacts (phone, wa_id, wa_user_id, last_reply_at, opted_out_at)
      VALUES (${p.phone ?? null}, ${p.phone ?? null}, ${p.user_id ?? null}, ${change.replied_at ?? null}::timestamptz, ${change.opted_out ?? null}::timestamptz) ON CONFLICT DO NOTHING`);
    if (made === 0) await update();
  }

  lastReplies(p: WhatsAppPerson, limit: number) {
    return this.prisma.$queryRaw<{ body: string; received_at: Date }[]>(sql`
      SELECT r.body, r.received_at FROM crm_campaign_whatsapp_replies r JOIN sales_whatsapp_contacts k ON k.contact_id = r.contact_id
       WHERE ${samePerson(p)} ORDER BY r.received_at DESC LIMIT ${limit}`);
  }

  async replyKnown(providerMessageId: string) {
    return (await this.prisma.$queryRaw<unknown[]>(sql`SELECT 1 FROM crm_campaign_whatsapp_replies WHERE provider_message_id = ${providerMessageId}`)).length > 0;
  }

  async saveReply(r: NewWhatsAppReply) {
    // The answered message; otherwise the last one that reached this person
    const rows = await this.prisma.$queryRaw<{ campaign_id: number | null; company_name: string | null; notify_emp_id: number | null }[]>(sql`
      WITH who AS (
        SELECT k.contact_id FROM sales_whatsapp_contacts k WHERE ${samePerson(r.person)} ORDER BY k.phone IS NULL, k.contact_id LIMIT 1
      ), numbers AS (
        SELECT unnest(ARRAY[k.phone, k.wa_id]) AS phone FROM sales_whatsapp_contacts k WHERE ${samePerson(r.person)}
      ), ours AS (
        SELECT w.* FROM crm_campaign_whatsapp w
         WHERE w.provider_message_id = ${r.answers}::text OR (w.to_phone IN (SELECT phone FROM numbers) AND w.status <> 'Failed')
         ORDER BY COALESCE(w.provider_message_id = ${r.answers}::text, false) DESC, w.created_at DESC, w.message_id DESC LIMIT 1
      ), made AS (
        INSERT INTO crm_campaign_whatsapp_replies (provider_message_id, message_id, campaign_id, campaign_company_id, company_id, contact_id, from_name, kind, body, received_at)
        SELECT ${r.provider_message_id}, ours.message_id, ours.campaign_id, ours.campaign_company_id, ours.company_id, who.contact_id, COALESCE(ours.contact_name, ${r.from_name}::text), ${r.kind}, ${r.body}, ${r.received_at}::timestamptz
          FROM who LEFT JOIN ours ON true
        ON CONFLICT (provider_message_id) DO NOTHING RETURNING campaign_id, campaign_company_id, company_id, message_id
      )
      SELECT made.campaign_id, co.name AS company_name, COALESCE(cc.assigned_to, w.sent_by) AS notify_emp_id
        FROM made LEFT JOIN companies co ON co.company_id = made.company_id
        LEFT JOIN crm_campaign_companies cc ON cc.campaign_company_id = made.campaign_company_id
        LEFT JOIN crm_campaign_whatsapp w ON w.message_id = made.message_id`);
    return rows[0] ?? null;
  }

  private async log(event: string, summary: string, actor: number) {
    await this.prisma.activity_logs.create({ data: { entity_type: 'WHATSAPP_ACCOUNT', entity_id: 1, event, summary, performed_by: actor } });
  }
}
