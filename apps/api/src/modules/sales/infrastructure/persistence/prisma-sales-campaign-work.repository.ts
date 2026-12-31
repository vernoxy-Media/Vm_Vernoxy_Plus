import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { EMAIL_STATUS } from './prisma-sales-campaign-email.repository';
import { WHATSAPP_ERROR, WHATSAPP_STATUS } from './prisma-sales-whatsapp.repository';
import {
  ActivityRow,
  CampaignCompanyProfile,
  CampaignContact,
  CreateMeetingData,
  DueFollowUpRow,
  MeetingContext,
  MeetingRow,
  OtherInteractionRow,
  SalesCampaignWorkRepositoryPort,
  UpdateMeetingData,
} from '../../application/ports/sales-campaign-work.repository.port';

const sql = Prisma.sql;
const DAY_END = sql`((date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 day') AT TIME ZONE 'Asia/Kolkata')`;
const like = (s: string) => `%${s.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const and = (conds: Prisma.Sql[]) => Prisma.join(conds, ' AND ');

const MEETING_COLUMNS = sql`
  g.meeting_id, g.campaign_id, c.name AS campaign_name, g.campaign_company_id, g.company_id, co.name AS company_name, g.contact_id, g.contact_name,
  g.title, g.meeting_type, g.meeting_at, g.location, g.meeting_link, g.assigned_to, e.name AS assigned_to_name,
  g.description, g.remarks, g.outcome, g.status, g.created_by, g.created_at`;
const MEETING_FROM = sql`
  FROM crm_campaign_meetings g
  JOIN crm_campaigns c ON c.campaign_id = g.campaign_id AND c.deleted_at IS NULL
  JOIN crm_campaign_companies cc ON cc.campaign_company_id = g.campaign_company_id
  JOIN companies co ON co.company_id = g.company_id
  LEFT JOIN employees e ON e.emp_id = g.assigned_to`;

/** The day-to-day work on a campaign company: contacts, meetings, follow-ups and the activity history. */
@Injectable()
export class PrismaSalesCampaignWorkRepository implements SalesCampaignWorkRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async companyProfile(companyId: number) {
    const rows = await this.prisma.$queryRaw<CampaignCompanyProfile[]>(sql`
      SELECT co.email, co.website, i.name AS industry, COALESCE(co.full_address, co.address) AS address,
             COALESCE((SELECT l.lead_stage FROM leads l WHERE l.company_id = co.company_id AND l.deleted_at IS NULL ORDER BY l.created_at DESC, l.lead_id DESC LIMIT 1), 'No lead') AS lead_status
        FROM companies co LEFT JOIN industries i ON i.industry_id = co.industry_id
       WHERE co.company_id = ${companyId}`);
    return rows[0];
  }

  async companyContacts(companyId: number) {
    return this.prisma.$queryRaw<CampaignContact[]>(sql`
      SELECT p.person_id, p.name, cp.designation, p.mobile, p.email, cp.is_primary
        FROM company_persons cp JOIN persons p ON p.person_id = cp.person_id AND p.deleted_at IS NULL
       WHERE cp.company_id = ${companyId} AND cp.deleted_at IS NULL AND cp.is_active
       ORDER BY cp.is_primary DESC, p.name LIMIT 50`);
  }

  async otherInteractions(companyId: number, campaignId: number) {
    return this.prisma.$queryRaw<OtherInteractionRow[]>(sql`
      SELECT m.communication_id, m.type, m.communication_date AS at, m.what_discussed, m.outcome, e.name AS emp_name,
             COALESCE(kc.name, gc.name, mc.name, wc.name) AS campaign_name
        FROM crm_communications m
        LEFT JOIN employees e ON e.emp_id = m.created_by
        LEFT JOIN crm_campaign_calls k ON k.communication_id = m.communication_id
        LEFT JOIN crm_campaigns kc ON kc.campaign_id = k.campaign_id
        LEFT JOIN crm_campaign_meetings g ON g.communication_id = m.communication_id
        LEFT JOIN crm_campaigns gc ON gc.campaign_id = g.campaign_id
        LEFT JOIN crm_campaign_emails ce ON ce.communication_id = m.communication_id
        LEFT JOIN crm_campaigns mc ON mc.campaign_id = ce.campaign_id
        LEFT JOIN crm_campaign_whatsapp cw ON cw.communication_id = m.communication_id
        LEFT JOIN crm_campaigns wc ON wc.campaign_id = cw.campaign_id
       WHERE m.company_id = ${companyId} AND m.deleted_at IS NULL
         AND k.campaign_id IS DISTINCT FROM ${campaignId} AND g.campaign_id IS DISTINCT FROM ${campaignId} AND ce.campaign_id IS DISTINCT FROM ${campaignId}
         AND cw.campaign_id IS DISTINCT FROM ${campaignId}
       ORDER BY m.communication_date DESC, m.communication_id DESC LIMIT 20`);
  }

  async listActivities(
    scope: { campaign_id: number; campaign_company_id?: number; assigned_to?: number; type?: string; emp_id?: number; q?: string },
    page: number,
    limit: number,
  ) {
    const conds: Prisma.Sql[] = [sql`true`];
    if (scope.campaign_company_id !== undefined) conds.push(sql`a.campaign_company_id = ${scope.campaign_company_id}`);
    if (scope.assigned_to !== undefined) conds.push(sql`cc.assigned_to = ${scope.assigned_to}`);
    if (scope.type) conds.push(sql`a.type = ${scope.type}`);
    if (scope.emp_id !== undefined) conds.push(sql`a.emp_id = ${scope.emp_id}`);
    if (scope.q?.trim()) conds.push(sql`co.name ILIKE ${like(scope.q)}`);
    const from = sql`
      FROM (
        SELECT 'call-' || k.call_id AS key, 'Call' AS type, k.campaign_company_id, k.company_id, k.emp_id,
               CASE WHEN k.call_status = 'Not received' THEN COALESCE('Not received: ' || m.not_received_reason, 'Call not received') ELSE COALESCE(m.what_discussed, 'Call')
                    || CASE WHEN m.call_duration_seconds > 0 THEN ' (' || (m.call_duration_seconds / 60) || ' min ' || (m.call_duration_seconds % 60) || ' sec)' ELSE '' END END AS description,
               CASE WHEN k.call_status = 'Not received' THEN 'Not Received' ELSE COALESCE(k.outcome, 'Connected') END AS status,
               k.called_at AS at, k.call_id AS ord
          FROM crm_campaign_calls k LEFT JOIN crm_communications m ON m.communication_id = k.communication_id
         WHERE k.campaign_id = ${scope.campaign_id} AND k.deleted_at IS NULL
        UNION ALL
        SELECT 'act-' || x.activity_id, x.activity_type, x.campaign_company_id, x.company_id, x.emp_id, x.description, x.status, x.occurred_at, x.activity_id
          FROM crm_campaign_activities x WHERE x.campaign_id = ${scope.campaign_id}
        UNION ALL
        SELECT 'email-' || m.email_id, 'Email', m.campaign_company_id, m.company_id, m.sent_by, m.subject || ' (to ' || m.to_email || ')' || COALESCE(E'\\n' || m.error, ''),
               ${EMAIL_STATUS}, COALESCE(m.sent_at, m.created_at), m.email_id
          FROM crm_campaign_emails m WHERE m.campaign_id = ${scope.campaign_id}
        UNION ALL
        SELECT 'whatsapp-' || w.message_id, 'WhatsApp', w.campaign_company_id, w.company_id, w.sent_by, COALESCE(NULLIF(w.body, ''), 'A file') || ' (to +' || w.to_phone || ')' || COALESCE(E'\\n' || ${WHATSAPP_ERROR}, ''),
               ${WHATSAPP_STATUS}, COALESCE(w.sent_at, w.created_at), w.message_id
          FROM crm_campaign_whatsapp w WHERE w.campaign_id = ${scope.campaign_id}
        UNION ALL
        SELECT 'reply-' || COALESCE(r.message_id, 0) || '-' || r.reply_id, 'WhatsApp', r.campaign_company_id, r.company_id, NULL, r.body, 'Replied', r.received_at, r.reply_id
          FROM crm_campaign_whatsapp_replies r WHERE r.campaign_id = ${scope.campaign_id}
      ) a
      LEFT JOIN crm_campaign_companies cc ON cc.campaign_company_id = a.campaign_company_id
      LEFT JOIN companies co ON co.company_id = a.company_id
      LEFT JOIN employees e ON e.emp_id = a.emp_id
      WHERE ${and(conds)}`;
    const [items, total] = await Promise.all([
      this.prisma.$queryRaw<ActivityRow[]>(sql`
        SELECT a.key, a.type, a.campaign_company_id, co.name AS company_name, a.emp_id, CASE WHEN a.status = 'Replied' THEN (SELECT r.from_name FROM crm_campaign_whatsapp_replies r WHERE r.reply_id = a.ord) ELSE e.name END AS emp_name, a.description, a.status, a.at
        ${from} ORDER BY a.at DESC, a.ord DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT count(*)::int AS n ${from}`),
    ]);
    return { items, total: total[0]?.n ?? 0 };
  }

  // ---------------------------------------------------------- meetings ----

  async createMeeting(d: CreateMeetingData) {
    const rows = await this.prisma.$queryRaw<{ meeting_id: number }[]>(sql`
      WITH made AS (
        INSERT INTO crm_campaign_meetings (campaign_company_id, campaign_id, company_id, contact_id, contact_name, title, meeting_type, meeting_at,
                                           location, meeting_link, assigned_to, description, remarks, created_by)
        VALUES (${d.campaign_company_id}, ${d.campaign_id}, ${d.company_id}, ${d.contact_id}::int, ${d.contact_name}, ${d.title}, ${d.meeting_type}, ${d.meeting_at}::timestamptz,
                ${d.location}, ${d.meeting_link}, ${d.assigned_to}, ${d.description}, ${d.remarks}, ${d.actor_emp_id})
        RETURNING meeting_id
      ), logged AS (
        INSERT INTO crm_campaign_activities (campaign_id, campaign_company_id, company_id, activity_type, description, status, meeting_id, emp_id)
        SELECT ${d.campaign_id}, ${d.campaign_company_id}, ${d.company_id}, 'Meeting', ${d.activity}, 'Scheduled', made.meeting_id, ${d.actor_emp_id} FROM made
      )
      SELECT meeting_id FROM made`);
    return rows[0].meeting_id;
  }

  async getMeeting(campaignId: number, meetingId: number) {
    const rows = await this.prisma.$queryRaw<MeetingContext[]>(sql`
      SELECT ${MEETING_COLUMNS}, COALESCE(c.manager_id, c.created_by) AS manager_emp_id, cc.assigned_to AS company_assigned_to, g.calendar_event_id
      ${MEETING_FROM} WHERE g.campaign_id = ${campaignId} AND g.meeting_id = ${meetingId} AND g.deleted_at IS NULL`);
    return rows[0] ?? null;
  }

  async updateMeeting(d: UpdateMeetingData) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ campaign_id: number; campaign_company_id: number; company_id: number; contact_id: number | null; contact_name: string | null }[]>(sql`
        UPDATE crm_campaign_meetings
           SET status = ${d.status}, meeting_at = COALESCE(${d.meeting_at ?? null}::timestamptz, meeting_at),
               outcome = COALESCE(${d.outcome ?? null}::text, outcome), remarks = COALESCE(${d.remarks ?? null}::text, remarks), updated_by = ${d.actor_emp_id}
         WHERE meeting_id = ${d.meeting_id} AND status = ${d.expected_status} AND deleted_at IS NULL
        RETURNING campaign_id, campaign_company_id, company_id, contact_id, contact_name`);
      const m = rows[0];
      if (!m) return false;
      await tx.$executeRaw(sql`
        INSERT INTO crm_campaign_activities (campaign_id, campaign_company_id, company_id, activity_type, description, status, meeting_id, emp_id)
        VALUES (${m.campaign_id}, ${m.campaign_company_id}, ${m.company_id}, 'Meeting', ${d.activity}, ${d.status}, ${d.meeting_id}, ${d.actor_emp_id})`);
      if (d.status === 'Completed') {
        // Like a call: a meeting that took place is part of the company's normal history too.
        await tx.$executeRaw(sql`
          WITH comm AS (
            INSERT INTO crm_communications (company_id, contact_id, contact_person_name, type, communication_date, what_discussed, created_by)
            VALUES (${m.company_id}, ${m.contact_id}::int, ${m.contact_name}, 'Meeting', clock_timestamp(), ${d.outcome ?? ''}, ${d.actor_emp_id})
            RETURNING communication_id
          )
          UPDATE crm_campaign_meetings SET communication_id = comm.communication_id FROM comm WHERE meeting_id = ${d.meeting_id}`);
      }
      return true;
    });
  }

  async setMeetingCalendarEvent(meetingId: number, eventId: number | null) {
    await this.prisma.$executeRaw(sql`UPDATE crm_campaign_meetings SET calendar_event_id = ${eventId}::int WHERE meeting_id = ${meetingId}`);
  }

  async listMeetings(scope: { campaign_id: number; campaign_company_id?: number; emp_id?: number; status?: string; q?: string }, page: number, limit: number) {
    const conds: Prisma.Sql[] = [sql`g.campaign_id = ${scope.campaign_id}`, sql`g.deleted_at IS NULL`];
    if (scope.emp_id !== undefined) conds.push(sql`(g.assigned_to = ${scope.emp_id} OR cc.assigned_to = ${scope.emp_id})`);
    if (scope.campaign_company_id !== undefined) conds.push(sql`g.campaign_company_id = ${scope.campaign_company_id}`);
    if (scope.status) conds.push(sql`g.status = ${scope.status}`);
    if (scope.q?.trim()) conds.push(sql`(co.name ILIKE ${like(scope.q)} OR g.title ILIKE ${like(scope.q)})`);
    const where = and(conds);
    const [items, total] = await Promise.all([
      this.prisma.$queryRaw<MeetingRow[]>(sql`
        SELECT ${MEETING_COLUMNS} ${MEETING_FROM} WHERE ${where} ORDER BY g.meeting_at DESC, g.meeting_id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT count(*)::int AS n ${MEETING_FROM} WHERE ${where}`),
    ]);
    return { items, total: total[0]?.n ?? 0 };
  }

  // -------------------------------------------------------- follow-ups ----

  async setFollowUp(d: { campaign_id: number; campaign_company_id: number; company_id: number; follow_up_on: Date | null; description: string; status: string; actor_emp_id: number }) {
    await this.prisma.$executeRaw(sql`
      WITH upd AS (
        UPDATE crm_campaign_companies SET next_follow_up_on = ${d.follow_up_on}::timestamptz, updated_by = ${d.actor_emp_id}
         WHERE campaign_company_id = ${d.campaign_company_id} AND deleted_at IS NULL RETURNING campaign_company_id
      )
      INSERT INTO crm_campaign_activities (campaign_id, campaign_company_id, company_id, activity_type, description, status, emp_id)
      SELECT ${d.campaign_id}, upd.campaign_company_id, ${d.company_id}, 'Follow-up', ${d.description}, ${d.status}, ${d.actor_emp_id} FROM upd`);
  }

  // ----------------------------------------------------------- my work ----

  async myDueFollowUps(empId: number) {
    return this.prisma.$queryRaw<DueFollowUpRow[]>(sql`
      SELECT cc.campaign_id, c.name AS campaign_name, cc.campaign_company_id, co.name AS company_name, co.city, co.contact_person, co.mobile,
             cc.next_follow_up_on AS follow_up_on, cc.last_outcome
        FROM crm_campaign_companies cc
        JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL AND c.status = 'Active'
        JOIN companies co ON co.company_id = cc.company_id
       WHERE cc.assigned_to = ${empId} AND cc.deleted_at IS NULL AND cc.next_follow_up_on < ${DAY_END}
       ORDER BY cc.next_follow_up_on LIMIT 50`);
  }

  async myOpenMeetings(empId: number) {
    return this.prisma.$queryRaw<MeetingRow[]>(sql`
      SELECT ${MEETING_COLUMNS} ${MEETING_FROM}
       WHERE g.assigned_to = ${empId} AND g.status IN ('Scheduled', 'Rescheduled') AND g.deleted_at IS NULL
       ORDER BY g.meeting_at LIMIT 50`);
  }
}
