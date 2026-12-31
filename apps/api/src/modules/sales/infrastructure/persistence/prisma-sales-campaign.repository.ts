import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  AdminOverviewKpis,
  CampaignCallRow,
  CampaignCompanyContext,
  CampaignCompanyFilter,
  CampaignCompanyRow,
  CampaignListFilter,
  CampaignMasters,
  CampaignScope,
  CampaignSummary,
  CampaignTargetInput,
  CampaignTargetRow,
  CampaignWrite,
  CompanySearchFilter,
  CompanySearchRow,
  EmployeeCampaignStats,
  LogCampaignCallData,
  PositiveLeadRow,
  SalesCampaignRepositoryPort,
  UserCallRow,
  UserPerformanceRow,
  UserPerformanceScope,
} from '../../application/ports/sales-campaign.repository.port';
import { FieldValidationError } from '../../domain/errors/sales.errors';
import { deriveCallingStatus } from '../../domain/services/campaign.service';

type Tx = Prisma.TransactionClient;
const sql = Prisma.sql;

/** A day starts and ends at midnight India time, the same as the rest of the Sales module. */
const DAY_START = sql`(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`;
const DAY_END = sql`((date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 day') AT TIME ZONE 'Asia/Kolkata')`;

/** The stage of the company's latest lead, or "No lead". */
const LEAD_STAGE = sql`COALESCE((SELECT l.lead_stage FROM leads l WHERE l.company_id = co.company_id AND l.deleted_at IS NULL ORDER BY l.created_at DESC, l.lead_id DESC LIMIT 1), 'No lead')`;

/** A person who can be given companies to call: an active employee of the Sales department. An Admin who is not in Sales is not on the list. */
const ELIGIBLE_EMPLOYEE = sql`e.status = 'Active' AND e.deleted_at IS NULL AND lower(d.name) LIKE 'sales%'`;

/** An Admin, or a person the Admin gave the "Can manage campaigns" right. */
const ELIGIBLE_MANAGER = sql`e.status = 'Active' AND e.deleted_at IS NULL AND (r.is_admin OR sr.can_manage_campaigns)`;

/** Who manages the campaign: the chosen manager, or the person who created it. */
const MANAGER = sql`COALESCE(c.manager_id, c.created_by)`;

const MAX_ADD = 5000;

const like = (s: string) => `%${s.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const and = (conds: Prisma.Sql[]) => Prisma.join(conds, ' AND ');

const CAMPAIGN_SELECT = sql`
  SELECT c.campaign_id, c.name, c.campaign_type, c.target_cities, c.target_state, c.target_country, c.industry_id, i.name AS industry_name,
         to_char(c.start_date, 'YYYY-MM-DD') AS start_date, to_char(c.end_date, 'YYYY-MM-DD') AS end_date,
         c.objective, c.description, c.status, c.created_at, COALESCE(c.manager_id, c.created_by) AS manager_emp_id, me.name AS manager_name,
         COALESCE(k.total, 0)::int AS total_companies, COALESCE(k.assigned, 0)::int AS assigned_companies, COALESCE(k.called, 0)::int AS called_companies
    FROM crm_campaigns c
    LEFT JOIN industries i ON i.industry_id = c.industry_id
    LEFT JOIN employees me ON me.emp_id = COALESCE(c.manager_id, c.created_by)
    LEFT JOIN LATERAL (
      SELECT count(*) AS total, count(x.assigned_to) AS assigned, count(*) FILTER (WHERE x.call_attempts > 0) AS called
        FROM crm_campaign_companies x
       WHERE x.campaign_id = c.campaign_id AND x.deleted_at IS NULL
    ) k ON true`;

/**
 * Meetings of a company in a campaign: the ones scheduled in the campaign, and the Meeting follow-ups the assigned employee
 * made on the Follow-ups page since the campaign began. A follow-up does not say which campaign it is for, so when the same
 * person has the company in several campaigns it counts for the one that started last, never for two.
 */
const MEETING_LATERAL = sql`
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE x.status <> 'Cancelled') AS scheduled_n, count(*) FILTER (WHERE x.status = 'Completed') AS completed_n
      FROM (
        SELECT g.status FROM crm_campaign_meetings g WHERE g.campaign_company_id = cc.campaign_company_id AND g.deleted_at IS NULL
        UNION ALL
        SELECT f.status
          FROM crm_follow_ups f
         WHERE f.company_id = cc.company_id AND f.type = 'Meeting' AND f.deleted_at IS NULL
           AND f.assigned_to = cc.assigned_to AND f.created_at >= c.start_date
           AND NOT EXISTS (
             SELECT 1 FROM crm_campaign_companies oc JOIN crm_campaigns o ON o.campaign_id = oc.campaign_id AND o.deleted_at IS NULL
              WHERE oc.company_id = cc.company_id AND oc.assigned_to = cc.assigned_to AND oc.deleted_at IS NULL
                AND f.created_at >= o.start_date AND (o.start_date, o.campaign_id) > (c.start_date, c.campaign_id))
      ) x
  ) m ON true`;

type CompanyRowRaw = Omit<CampaignCompanyRow, 'calling_status'>;

@Injectable()
export class PrismaSalesCampaignRepository implements SalesCampaignRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------- campaigns ----

  async listCampaigns(filter: CampaignListFilter, page: number, limit: number, scope: CampaignScope | null) {
    const conds: Prisma.Sql[] = [sql`c.deleted_at IS NULL`];
    if (filter.q?.trim()) conds.push(sql`c.name ILIKE ${like(filter.q)}`);
    if (filter.type) conds.push(sql`strpos(c.campaign_type, ${filter.type}) > 0`);
    if (filter.city?.trim()) conds.push(sql`EXISTS (SELECT 1 FROM unnest(c.target_cities) t WHERE lower(btrim(t)) = lower(btrim(${filter.city})))`);
    if (filter.country?.trim()) conds.push(sql`lower(btrim(c.target_country)) = lower(btrim(${filter.country}))`);
    if (filter.industry_id) conds.push(sql`c.industry_id = ${filter.industry_id}`);
    if (filter.emp_id) {
      conds.push(sql`EXISTS (SELECT 1 FROM crm_campaign_companies x WHERE x.campaign_id = c.campaign_id AND x.assigned_to = ${filter.emp_id} AND x.deleted_at IS NULL)`);
    }
    if (filter.start_from) conds.push(sql`c.start_date >= ${filter.start_from}::date`);
    if (filter.end_to) conds.push(sql`c.end_date <= ${filter.end_to}::date`);
    if (filter.status) conds.push(sql`c.status = ${filter.status}`);
    if (scope !== null) {
      const assigned = sql`(c.status <> 'Draft' AND EXISTS (SELECT 1 FROM crm_campaign_companies x WHERE x.campaign_id = c.campaign_id AND x.assigned_to = ${scope.emp_id} AND x.deleted_at IS NULL))`;
      conds.push(scope.manages ? sql`(${MANAGER} = ${scope.emp_id} OR ${assigned})` : assigned);
    }
    const where = and(conds);

    const [items, total] = await Promise.all([
      this.prisma.$queryRaw<CampaignSummary[]>(sql`${CAMPAIGN_SELECT} WHERE ${where} ORDER BY c.created_at DESC, c.campaign_id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT count(*)::int AS n FROM crm_campaigns c WHERE ${where}`),
    ]);
    return { items, total: total[0]?.n ?? 0 };
  }

  async getCampaign(id: number) {
    const rows = await this.prisma.$queryRaw<CampaignSummary[]>(sql`${CAMPAIGN_SELECT} WHERE c.campaign_id = ${id} AND c.deleted_at IS NULL`);
    return rows[0] ?? null;
  }

  private async assertIndustry(id: number | null | undefined) {
    if (id === null || id === undefined) return;
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT count(*)::int AS n FROM industries WHERE industry_id = ${id} AND deleted_at IS NULL`);
    if (!rows[0]?.n) throw new FieldValidationError([{ field: 'industry_id', message: 'Choose an industry from the list.' }]);
  }

  async createCampaign(d: CampaignWrite, actorEmpId: number) {
    await this.assertIndustry(d.industry_id);
    const rows = await this.prisma.$queryRaw<{ campaign_id: number }[]>(sql`
      INSERT INTO crm_campaigns (name, campaign_type, target_cities, target_state, target_country, manager_id, industry_id, start_date, end_date, objective, description, status, created_by)
      VALUES (${d.name}, ${d.campaign_type}, ${d.target_cities}::text[], ${d.target_state}, ${d.target_country}, ${d.manager_id ?? actorEmpId}::int, ${d.industry_id}::int, ${d.start_date}::date, ${d.end_date}::date,
              ${d.objective}, ${d.description}, ${d.status}, ${actorEmpId})
      RETURNING campaign_id`);
    return rows[0].campaign_id;
  }

  async updateCampaign(id: number, d: Partial<CampaignWrite>, actorEmpId: number) {
    if (d.industry_id !== undefined) await this.assertIndustry(d.industry_id);
    const sets: Prisma.Sql[] = [];
    if (d.name !== undefined) sets.push(sql`name = ${d.name}`);
    if (d.campaign_type !== undefined) sets.push(sql`campaign_type = ${d.campaign_type}`);
    if (d.target_cities !== undefined) sets.push(sql`target_cities = ${d.target_cities}::text[]`);
    if (d.target_state !== undefined) sets.push(sql`target_state = ${d.target_state}`);
    if (d.target_country !== undefined) sets.push(sql`target_country = ${d.target_country}`);
    if (d.manager_id !== undefined) sets.push(sql`manager_id = ${d.manager_id}::int`);
    if (d.industry_id !== undefined) sets.push(sql`industry_id = ${d.industry_id}::int`);
    if (d.start_date !== undefined) sets.push(sql`start_date = ${d.start_date}::date`);
    if (d.end_date !== undefined) sets.push(sql`end_date = ${d.end_date}::date`);
    if (d.objective !== undefined) sets.push(sql`objective = ${d.objective}`);
    if (d.description !== undefined) sets.push(sql`description = ${d.description}`);
    if (d.status !== undefined) sets.push(sql`status = ${d.status}`);
    if (sets.length === 0) return;
    sets.push(sql`updated_by = ${actorEmpId}`);
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.$queryRaw<{ status: string }[]>(sql`SELECT status FROM crm_campaigns WHERE campaign_id = ${id} AND deleted_at IS NULL FOR UPDATE`);
      await tx.$executeRaw(sql`UPDATE crm_campaigns SET ${Prisma.join(sets, ', ')} WHERE campaign_id = ${id} AND deleted_at IS NULL`);
      if (d.status !== undefined && before[0] && before[0].status !== d.status) {
        await tx.$executeRaw(sql`
          INSERT INTO crm_campaign_activities (campaign_id, activity_type, description, status, emp_id)
          VALUES (${id}, 'Status', ${`Campaign status changed from ${before[0].status} to ${d.status}`}, ${d.status}, ${actorEmpId})`);
      }
    });
  }

  async getMasters(): Promise<CampaignMasters> {
    const [industries, customer_types, countries, states, cities, employees, managers, reasons] = await Promise.all([
      this.prisma.$queryRaw<CampaignMasters['industries']>(sql`SELECT industry_id, name FROM industries WHERE deleted_at IS NULL AND is_active ORDER BY name`),
      this.prisma.$queryRaw<CampaignMasters['customer_types']>(sql`SELECT customer_type_id, name FROM customer_types WHERE deleted_at IS NULL AND is_active ORDER BY name`),
      this.prisma.$queryRaw<{ v: string }[]>(sql`
        SELECT DISTINCT ON (lower(btrim(country))) btrim(country) AS v FROM companies
         WHERE deleted_at IS NULL AND country IS NOT NULL AND btrim(country) <> '' ORDER BY lower(btrim(country)) LIMIT 300`),
      this.prisma.$queryRaw<{ v: string }[]>(sql`
        SELECT DISTINCT ON (lower(btrim(state))) btrim(state) AS v FROM companies
         WHERE deleted_at IS NULL AND state IS NOT NULL AND btrim(state) <> '' ORDER BY lower(btrim(state)) LIMIT 500`),
      this.prisma.$queryRaw<{ v: string }[]>(sql`
        SELECT DISTINCT ON (lower(btrim(city))) btrim(city) AS v FROM companies
         WHERE deleted_at IS NULL AND city IS NOT NULL AND btrim(city) <> '' ORDER BY lower(btrim(city)) LIMIT 3000`),
      this.prisma.$queryRaw<CampaignMasters['employees']>(sql`
        SELECT e.emp_id, e.name FROM employees e
          LEFT JOIN roles r ON r.role_id = e.role_id
          LEFT JOIN departments d ON d.dep_id = e.dep_id
         WHERE ${ELIGIBLE_EMPLOYEE} ORDER BY e.name`),
      this.prisma.$queryRaw<CampaignMasters['managers']>(sql`
        SELECT e.emp_id, e.name FROM employees e
          LEFT JOIN roles r ON r.role_id = e.role_id
          LEFT JOIN sales_user_rights sr ON sr.emp_id = e.emp_id
         WHERE ${ELIGIBLE_MANAGER} ORDER BY e.name`),
      this.prisma.$queryRaw<{ label: string }[]>(sql`
        SELECT label FROM master_lookup
         WHERE lookup_type = 'call_not_received_reason' AND deleted_at IS NULL AND is_active ORDER BY sort_order, label`),
    ]);
    return {
      industries,
      customer_types,
      countries: countries.map((c) => c.v),
      states: states.map((s) => s.v),
      cities: cities.map((c) => c.v),
      employees,
      managers,
      not_received_reasons: reasons.map((r) => r.label),
    };
  }

  async isEligibleEmployee(empId: number) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(sql`
      SELECT count(*)::int AS n FROM employees e
        LEFT JOIN roles r ON r.role_id = e.role_id
        LEFT JOIN departments d ON d.dep_id = e.dep_id
       WHERE e.emp_id = ${empId} AND ${ELIGIBLE_EMPLOYEE}`);
    return (rows[0]?.n ?? 0) > 0;
  }

  async isEligibleManager(empId: number) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(sql`
      SELECT count(*)::int AS n FROM employees e
        LEFT JOIN roles r ON r.role_id = e.role_id
        LEFT JOIN sales_user_rights sr ON sr.emp_id = e.emp_id
       WHERE e.emp_id = ${empId} AND ${ELIGIBLE_MANAGER}`);
    return (rows[0]?.n ?? 0) > 0;
  }

  // ------------------------------------------------ choosing companies ----

  private companyWhere(f: CompanySearchFilter, campaignId: number | null): Prisma.Sql {
    const conds: Prisma.Sql[] = [sql`co.deleted_at IS NULL`, sql`co.is_active IS NOT FALSE`];
    if (f.q?.trim()) conds.push(sql`(co.name ILIKE ${like(f.q)} OR co.company_code ILIKE ${like(f.q)})`);
    if (f.cities && f.cities.length > 0) conds.push(sql`lower(btrim(co.city)) = ANY(${f.cities.map((c) => c.trim().toLowerCase())}::text[])`);
    if (f.state?.trim()) conds.push(sql`lower(btrim(co.state)) = lower(btrim(${f.state}))`);
    if (f.industry_ids && f.industry_ids.length > 0) {
      conds.push(sql`(co.industry_id = ANY(${f.industry_ids}::int[]) OR co.sub_industry_id = ANY(${f.industry_ids}::int[]))`);
    }
    if (f.customer_type_id) conds.push(sql`co.customer_type_id = ${f.customer_type_id}`);
    if (f.lead_status) conds.push(sql`${LEAD_STAGE} = ${f.lead_status}`);
    if (f.contacted === 'yes') conds.push(sql`EXISTS (SELECT 1 FROM crm_communications m WHERE m.company_id = co.company_id AND m.deleted_at IS NULL)`);
    if (f.contacted === 'no') conds.push(sql`NOT EXISTS (SELECT 1 FROM crm_communications m WHERE m.company_id = co.company_id AND m.deleted_at IS NULL)`);
    if (f.hide_added && campaignId !== null) {
      conds.push(sql`NOT EXISTS (SELECT 1 FROM crm_campaign_companies x WHERE x.campaign_id = ${campaignId} AND x.company_id = co.company_id AND x.deleted_at IS NULL)`);
    }
    return and(conds);
  }

  async searchCompanies(filter: CompanySearchFilter, campaignId: number | null, page: number, limit: number) {
    const where = this.companyWhere(filter, campaignId);
    const inCampaign = campaignId === null
      ? sql`false`
      : sql`EXISTS (SELECT 1 FROM crm_campaign_companies x WHERE x.campaign_id = ${campaignId} AND x.company_id = co.company_id AND x.deleted_at IS NULL)`;

    const [items, total] = await Promise.all([
      this.prisma.$queryRaw<CompanySearchRow[]>(sql`
        SELECT co.company_id, co.company_code, co.name, co.city, co.state, i.name AS industry, ct.name AS category,
               co.contact_person, co.mobile, ${LEAD_STAGE} AS lead_status,
               EXISTS (SELECT 1 FROM crm_communications m WHERE m.company_id = co.company_id AND m.deleted_at IS NULL) AS contacted,
               ${inCampaign} AS in_campaign
          FROM companies co
          LEFT JOIN industries i ON i.industry_id = co.industry_id
          LEFT JOIN customer_types ct ON ct.customer_type_id = co.customer_type_id
         WHERE ${where}
         ORDER BY co.name, co.company_id
         LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT count(*)::int AS n FROM companies co WHERE ${where}`),
    ]);
    return { items, total: total[0]?.n ?? 0 };
  }

  async addCompanies(campaignId: number, by: { company_ids: number[] } | { filter: CompanySearchFilter }, actorEmpId: number) {
    if ('company_ids' in by) {
      const ids = [...new Set(by.company_ids)];
      const added = await this.prisma.$queryRaw<{ company_id: number }[]>(sql`
        INSERT INTO crm_campaign_companies (campaign_id, company_id, created_by)
        SELECT ${campaignId}, co.company_id, ${actorEmpId} FROM companies co
         WHERE co.company_id = ANY(${ids}::int[]) AND co.deleted_at IS NULL
        ON CONFLICT (campaign_id, company_id) WHERE deleted_at IS NULL DO NOTHING
        RETURNING company_id`);
      return { added: added.length, skipped: ids.length - added.length };
    }

    const where = this.companyWhere(by.filter, campaignId);
    const matched = await this.prisma.$queryRaw<{ n: number }[]>(sql`SELECT least(count(*), ${MAX_ADD})::int AS n FROM companies co WHERE ${where}`);
    const added = await this.prisma.$queryRaw<{ company_id: number }[]>(sql`
      INSERT INTO crm_campaign_companies (campaign_id, company_id, created_by)
      SELECT ${campaignId}, s.company_id, ${actorEmpId}
        FROM (SELECT co.company_id FROM companies co WHERE ${where} ORDER BY co.company_id LIMIT ${MAX_ADD}) s
      ON CONFLICT (campaign_id, company_id) WHERE deleted_at IS NULL DO NOTHING
      RETURNING company_id`);
    return { added: added.length, skipped: Math.max(0, (matched[0]?.n ?? 0) - added.length) };
  }

  async removeCompanies(campaignId: number, campaignCompanyIds: number[], actorEmpId: number) {
    const ids = [...new Set(campaignCompanyIds)];
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.$queryRaw<{ n: number }[]>(sql`
        SELECT count(*)::int AS n FROM crm_campaign_companies
         WHERE campaign_id = ${campaignId} AND campaign_company_id = ANY(${ids}::int[]) AND deleted_at IS NULL`);
      const removed = await tx.$queryRaw<{ campaign_company_id: number }[]>(sql`
        UPDATE crm_campaign_companies SET deleted_at = clock_timestamp(), deleted_by = ${actorEmpId}
         WHERE campaign_id = ${campaignId} AND campaign_company_id = ANY(${ids}::int[]) AND deleted_at IS NULL AND call_attempts = 0
           AND NOT EXISTS (SELECT 1 FROM crm_campaign_meetings g WHERE g.campaign_company_id = crm_campaign_companies.campaign_company_id AND g.deleted_at IS NULL)
        RETURNING campaign_company_id`);
      return { removed: removed.length, kept: (existing[0]?.n ?? 0) - removed.length };
    });
  }

  // ------------------------------------------------------- assignment ----

  private companyRowsSelect(): Prisma.Sql {
    return sql`
      SELECT cc.campaign_company_id, cc.campaign_id, cc.company_id, co.company_code, co.name AS company_name, co.city, co.state,
             co.contact_person, co.mobile, cc.assigned_to, e.name AS assigned_to_name,
             cc.call_attempts, cc.last_call_status, cc.last_outcome, cc.last_called_at, cc.next_follow_up_on,
             COALESCE(m.scheduled_n, 0) > 0 AS meeting_scheduled
        FROM crm_campaign_companies cc
        JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
        JOIN companies co ON co.company_id = cc.company_id
        LEFT JOIN employees e ON e.emp_id = cc.assigned_to
        ${MEETING_LATERAL}`;
  }

  private withStatus(rows: CompanyRowRaw[]): CampaignCompanyRow[] {
    return rows.map((r) => ({ ...r, calling_status: deriveCallingStatus(r) }));
  }

  async listCampaignCompanies(campaignId: number, f: CampaignCompanyFilter, page: number, limit: number) {
    const conds: Prisma.Sql[] = [sql`cc.campaign_id = ${campaignId}`, sql`cc.deleted_at IS NULL`];
    if (f.assigned_to === 'unassigned') conds.push(sql`cc.assigned_to IS NULL`);
    else if (typeof f.assigned_to === 'number') conds.push(sql`cc.assigned_to = ${f.assigned_to}`);
    if (f.q?.trim()) conds.push(sql`(co.name ILIKE ${like(f.q)} OR co.company_code ILIKE ${like(f.q)} OR co.mobile ILIKE ${like(f.q)})`);
    switch (f.calling) {
      case 'pending': conds.push(sql`cc.call_attempts = 0`); break;
      case 'connected': conds.push(sql`cc.last_call_status = 'Received'`); break;
      case 'not_received': conds.push(sql`cc.last_call_status = 'Not received'`); break;
      case 'interested': conds.push(sql`cc.last_outcome = 'Interested'`); break;
      case 'not_interested': conds.push(sql`cc.last_outcome = 'Not interested'`); break;
      case 'follow_up_due': conds.push(sql`cc.next_follow_up_on IS NOT NULL AND cc.next_follow_up_on < ${DAY_END}`); break;
      case 'meeting_scheduled': conds.push(sql`COALESCE(m.scheduled_n, 0) > 0`); break;
      default: break;
    }
    const where = and(conds);

    const [rows, total] = await Promise.all([
      this.prisma.$queryRaw<CompanyRowRaw[]>(sql`${this.companyRowsSelect()} WHERE ${where} ORDER BY co.name, cc.campaign_company_id LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<{ n: number }[]>(sql`
        SELECT count(*)::int AS n
          FROM crm_campaign_companies cc
          JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
          JOIN companies co ON co.company_id = cc.company_id
          ${MEETING_LATERAL}
         WHERE ${where}`),
    ]);
    return { items: this.withStatus(rows), total: total[0]?.n ?? 0 };
  }

  async getCampaignCompanyRow(campaignId: number, campaignCompanyId: number) {
    const rows = await this.prisma.$queryRaw<CompanyRowRaw[]>(sql`
      ${this.companyRowsSelect()} WHERE cc.campaign_id = ${campaignId} AND cc.campaign_company_id = ${campaignCompanyId} AND cc.deleted_at IS NULL`);
    return this.withStatus(rows)[0] ?? null;
  }

  async unassignedIds(campaignId: number) {
    const rows = await this.prisma.$queryRaw<{ id: number }[]>(sql`
      SELECT cc.campaign_company_id AS id FROM crm_campaign_companies cc
       JOIN companies co ON co.company_id = cc.company_id
       WHERE cc.campaign_id = ${campaignId} AND cc.assigned_to IS NULL AND cc.deleted_at IS NULL
       ORDER BY lower(btrim(co.city)), co.name, cc.campaign_company_id`);
    return rows.map((r) => r.id);
  }

  async unassignedCount(campaignId: number) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(sql`
      SELECT count(*)::int AS n FROM crm_campaign_companies WHERE campaign_id = ${campaignId} AND assigned_to IS NULL AND deleted_at IS NULL`);
    return rows[0]?.n ?? 0;
  }

  async assign(campaignId: number, plan: { emp_id: number | null; campaign_company_ids: number[] }[], actorEmpId: number) {
    return this.prisma.$transaction(async (tx) => {
      let changed = 0;
      for (const p of plan) {
        // One statement: the owner changes and the change is written to the history, or neither.
        changed += await tx.$executeRaw(sql`
          WITH old AS (
            SELECT campaign_company_id, company_id, assigned_to FROM crm_campaign_companies
             WHERE campaign_id = ${campaignId} AND campaign_company_id = ANY(${p.campaign_company_ids}::int[]) AND deleted_at IS NULL
               AND assigned_to IS DISTINCT FROM ${p.emp_id}::int
             FOR UPDATE
          ), upd AS (
            UPDATE crm_campaign_companies cc SET assigned_to = ${p.emp_id}::int, updated_by = ${actorEmpId}
              FROM old WHERE cc.campaign_company_id = old.campaign_company_id
            RETURNING cc.campaign_company_id
          )
          INSERT INTO crm_campaign_activities (campaign_id, campaign_company_id, company_id, activity_type, description, status, from_emp_id, to_emp_id, emp_id)
          SELECT ${campaignId}, old.campaign_company_id, old.company_id, 'Assignment',
                 CASE WHEN ${p.emp_id}::int IS NULL THEN 'Taken back from ' || f.name
                      WHEN old.assigned_to IS NULL THEN 'Assigned to ' || t.name
                      ELSE 'Reassigned from ' || f.name || ' to ' || t.name END,
                 CASE WHEN ${p.emp_id}::int IS NULL THEN 'Unassigned' WHEN old.assigned_to IS NULL THEN 'Assigned' ELSE 'Reassigned' END,
                 old.assigned_to, ${p.emp_id}::int, ${actorEmpId}
            FROM old JOIN upd ON upd.campaign_company_id = old.campaign_company_id
            LEFT JOIN employees f ON f.emp_id = old.assigned_to
            LEFT JOIN employees t ON t.emp_id = ${p.emp_id}::int`);
      }
      return changed;
    });
  }

  async setTargets(campaignId: number, targets: CampaignTargetInput[], actorEmpId: number) {
    await this.prisma.$transaction(async (tx) => {
      for (const t of targets) {
        await tx.$executeRaw(sql`
          INSERT INTO crm_campaign_targets AS x (campaign_id, emp_id, daily_target, daily_email_target, daily_whatsapp_target, daily_meeting_target, created_by)
          VALUES (${campaignId}, ${t.emp_id}, ${t.daily_target ?? 0}, ${t.daily_email_target ?? 0}, ${t.daily_whatsapp_target ?? 0}, ${t.daily_meeting_target ?? 0}, ${actorEmpId})
          ON CONFLICT (campaign_id, emp_id) WHERE deleted_at IS NULL
          DO UPDATE SET daily_target = COALESCE(${t.daily_target ?? null}::int, x.daily_target),
                        daily_email_target = COALESCE(${t.daily_email_target ?? null}::int, x.daily_email_target),
                        daily_whatsapp_target = COALESCE(${t.daily_whatsapp_target ?? null}::int, x.daily_whatsapp_target),
                        daily_meeting_target = COALESCE(${t.daily_meeting_target ?? null}::int, x.daily_meeting_target),
                        updated_by = EXCLUDED.created_by`);
      }
    });
  }

  async listTargets(campaignId: number) {
    return this.prisma.$queryRaw<CampaignTargetRow[]>(sql`
      SELECT emp_id, daily_target, daily_email_target, daily_whatsapp_target, daily_meeting_target FROM crm_campaign_targets WHERE campaign_id = ${campaignId} AND deleted_at IS NULL`);
  }

  // ------------------------------------------------------------ numbers ----

  async employeeStats(scope: { campaign_id?: number; emp_id?: number; manager_emp_id?: number; exclude_draft?: boolean }) {
    const conds: Prisma.Sql[] = [sql`cc.deleted_at IS NULL`, sql`cc.assigned_to IS NOT NULL`];
    if (scope.campaign_id !== undefined) conds.push(sql`cc.campaign_id = ${scope.campaign_id}`);
    if (scope.emp_id !== undefined) conds.push(sql`cc.assigned_to = ${scope.emp_id}`);
    if (scope.manager_emp_id !== undefined) conds.push(sql`${MANAGER} = ${scope.manager_emp_id}`);
    if (scope.exclude_draft) conds.push(sql`c.status <> 'Draft'`);

    return this.prisma.$queryRaw<EmployeeCampaignStats[]>(sql`
      WITH today AS (
        SELECT k.campaign_id, k.emp_id, count(*)::int AS n
          FROM crm_campaign_calls k
         WHERE k.deleted_at IS NULL AND k.called_at >= ${DAY_START}
         GROUP BY k.campaign_id, k.emp_id
      ), meet_today AS (
        SELECT g.campaign_id, g.created_by AS emp_id, count(*)::int AS n
          FROM crm_campaign_meetings g
         WHERE g.deleted_at IS NULL AND g.created_at >= ${DAY_START}
         GROUP BY g.campaign_id, g.created_by
      ), email_today AS (
        SELECT m.campaign_id, m.sent_by AS emp_id, count(*)::int AS n
          FROM crm_campaign_emails m
         WHERE m.status = 'Sent' AND m.sent_at >= ${DAY_START}
         GROUP BY m.campaign_id, m.sent_by
      ), whatsapp_today AS (
        SELECT w.campaign_id, w.sent_by AS emp_id, count(*)::int AS n
          FROM crm_campaign_whatsapp w
         WHERE w.status IN ('Sent', 'Delivered', 'Read') AND w.sent_at >= ${DAY_START}
         GROUP BY w.campaign_id, w.sent_by
      )
      SELECT cc.campaign_id, c.name AS campaign_name, c.status AS campaign_status, cc.assigned_to AS emp_id, e.name AS emp_name,
             count(*)::int AS assigned,
             count(*) FILTER (WHERE cc.call_attempts > 0)::int AS called,
             count(*) FILTER (WHERE cc.call_attempts = 0)::int AS pending,
             COALESCE(sum(cc.call_attempts), 0)::int AS call_attempts,
             count(*) FILTER (WHERE cc.last_call_status = 'Received')::int AS connected,
             count(*) FILTER (WHERE cc.last_call_status = 'Not received')::int AS not_received,
             count(*) FILTER (WHERE cc.last_outcome = 'Interested')::int AS interested,
             count(*) FILTER (WHERE cc.next_follow_up_on IS NOT NULL AND cc.next_follow_up_on < ${DAY_END})::int AS follow_ups_due,
             COALESCE(sum(m.scheduled_n), 0)::int AS meetings_scheduled,
             COALESCE(sum(m.completed_n), 0)::int AS meetings_completed,
             COALESCE(t.daily_target, 0)::int AS daily_target,
             COALESCE(t.daily_email_target, 0)::int AS daily_email_target,
             COALESCE(t.daily_whatsapp_target, 0)::int AS daily_whatsapp_target,
             COALESCE(t.daily_meeting_target, 0)::int AS daily_meeting_target,
             COALESCE(td.n, 0)::int AS calls_today,
             COALESCE(mt.n, 0)::int AS meetings_today,
             COALESCE(em.n, 0)::int AS emails_today,
             COALESCE(wt.n, 0)::int AS whatsapp_today
        FROM crm_campaign_companies cc
        JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
        JOIN employees e ON e.emp_id = cc.assigned_to
        LEFT JOIN crm_campaign_targets t ON t.campaign_id = cc.campaign_id AND t.emp_id = cc.assigned_to AND t.deleted_at IS NULL
        LEFT JOIN today td ON td.campaign_id = cc.campaign_id AND td.emp_id = cc.assigned_to
        LEFT JOIN meet_today mt ON mt.campaign_id = cc.campaign_id AND mt.emp_id = cc.assigned_to
        LEFT JOIN email_today em ON em.campaign_id = cc.campaign_id AND em.emp_id = cc.assigned_to
        LEFT JOIN whatsapp_today wt ON wt.campaign_id = cc.campaign_id AND wt.emp_id = cc.assigned_to
        ${MEETING_LATERAL}
       WHERE ${and(conds)}
       GROUP BY cc.campaign_id, c.name, c.status, c.created_at, cc.assigned_to, e.name, t.daily_target, t.daily_email_target, t.daily_whatsapp_target, t.daily_meeting_target, td.n, mt.n, em.n, wt.n
       ORDER BY c.created_at DESC, e.name`);
  }

  async adminOverview(managerEmpId?: number): Promise<AdminOverviewKpis> {
    const mine = managerEmpId === undefined ? sql`true` : sql`${MANAGER} = ${managerEmpId}`;
    const rows = await this.prisma.$queryRaw<AdminOverviewKpis[]>(sql`
      SELECT (SELECT count(*)::int FROM crm_campaigns c WHERE c.deleted_at IS NULL AND ${mine}) AS total_campaigns,
             (SELECT count(*)::int FROM crm_campaigns c WHERE c.deleted_at IS NULL AND c.status = 'Active' AND ${mine}) AS active_campaigns,
             count(DISTINCT cc.company_id)::int AS total_companies,
             count(*) FILTER (WHERE cc.assigned_to IS NOT NULL)::int AS assigned_companies,
             count(*) FILTER (WHERE cc.call_attempts = 0)::int AS pending_calls,
             COALESCE(sum(cc.call_attempts), 0)::int AS total_call_attempts,
             count(*) FILTER (WHERE cc.last_call_status = 'Received')::int AS connected_calls,
             COALESCE(sum(m.scheduled_n), 0)::int AS meetings_scheduled,
             COALESCE(sum(m.completed_n), 0)::int AS meetings_completed,
             count(*) FILTER (WHERE cc.last_outcome = 'Interested')::int AS interested_companies
        FROM crm_campaign_companies cc
        JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
        ${MEETING_LATERAL}
       WHERE cc.deleted_at IS NULL AND ${mine}`);
    return rows[0];
  }

  // --------------------------------------------- user-wise performance ----

  /** [start of the From day, start of the day after To) in India time; either end may be open. */
  private callWindow(scope: UserPerformanceScope, col: Prisma.Sql): Prisma.Sql[] {
    const conds: Prisma.Sql[] = [];
    if (scope.from) conds.push(sql`${col} >= (${scope.from}::date::timestamp AT TIME ZONE 'Asia/Kolkata')`);
    if (scope.to) conds.push(sql`${col} < ((${scope.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`);
    return conds;
  }

  async userPerformance(scope: UserPerformanceScope) {
    // Allotted / pending: companies given to the user in campaigns that run during the range.
    const allot: Prisma.Sql[] = [sql`cc.deleted_at IS NULL`, sql`cc.assigned_to IS NOT NULL`];
    if (scope.from) allot.push(sql`c.end_date >= ${scope.from}::date`);
    if (scope.to) allot.push(sql`c.start_date <= ${scope.to}::date`);
    if (scope.emp_id !== undefined) allot.push(sql`cc.assigned_to = ${scope.emp_id}`);
    if (scope.exclude_draft) allot.push(sql`c.status <> 'Draft'`);
    if (scope.manager_emp_id !== undefined) allot.push(sql`${MANAGER} = ${scope.manager_emp_id}`);
    // Pending = not called by the end of the range.
    const pendingCond = scope.to
      ? sql`NOT EXISTS (SELECT 1 FROM crm_campaign_calls p WHERE p.campaign_company_id = cc.campaign_company_id AND p.deleted_at IS NULL
                          AND p.called_at < ((${scope.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))`
      : sql`cc.call_attempts = 0`;

    const calls: Prisma.Sql[] = [sql`k.deleted_at IS NULL`, ...this.callWindow(scope, sql`k.called_at`)];
    if (scope.emp_id !== undefined) calls.push(sql`k.emp_id = ${scope.emp_id}`);
    if (scope.exclude_draft) calls.push(sql`c.status <> 'Draft'`);
    if (scope.manager_emp_id !== undefined) calls.push(sql`${MANAGER} = ${scope.manager_emp_id}`);

    return this.prisma.$queryRaw<UserPerformanceRow[]>(sql`
      WITH alloc AS (
        SELECT cc.assigned_to AS emp_id, count(*)::int AS calls_allotted, count(*) FILTER (WHERE ${pendingCond})::int AS pending_calls
          FROM crm_campaign_companies cc
          JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
         WHERE ${and(allot)}
         GROUP BY cc.assigned_to
      ), made AS (
        SELECT k.emp_id, count(*)::int AS calls_done,
               count(*) FILTER (WHERE k.call_status = 'Received')::int AS calls_received,
               count(DISTINCT k.campaign_company_id) FILTER (WHERE k.outcome = 'Interested')::int AS positive_responses
          FROM crm_campaign_calls k
          JOIN crm_campaigns c ON c.campaign_id = k.campaign_id AND c.deleted_at IS NULL
         WHERE ${and(calls)}
         GROUP BY k.emp_id
      )
      SELECT e.emp_id, e.name AS emp_name,
             COALESCE(a.calls_allotted, 0)::int AS calls_allotted,
             COALESCE(m.calls_done, 0)::int AS calls_done,
             COALESCE(m.calls_received, 0)::int AS calls_received,
             COALESCE(m.positive_responses, 0)::int AS positive_responses,
             COALESCE(a.pending_calls, 0)::int AS pending_calls
        FROM alloc a
        FULL JOIN made m ON m.emp_id = a.emp_id
        JOIN employees e ON e.emp_id = COALESCE(a.emp_id, m.emp_id)
       ORDER BY e.name, e.emp_id`);
  }

  async userCalls(scope: UserPerformanceScope & { emp_id: number }) {
    const conds: Prisma.Sql[] = [sql`k.deleted_at IS NULL`, sql`k.emp_id = ${scope.emp_id}`, ...this.callWindow(scope, sql`k.called_at`)];
    if (scope.exclude_draft) conds.push(sql`c.status <> 'Draft'`);
    if (scope.manager_emp_id !== undefined) conds.push(sql`${MANAGER} = ${scope.manager_emp_id}`);
    return this.prisma.$queryRaw<UserCallRow[]>(sql`
      SELECT k.call_id, k.campaign_company_id, k.campaign_id, co.name AS company_name, co.contact_person, co.mobile AS contact_number,
             c.name AS campaign_name, k.called_at AS call_date, k.call_status, k.outcome,
             m.what_discussed, m.not_received_reason, ke.name AS called_by
        FROM crm_campaign_calls k
        JOIN crm_campaigns c ON c.campaign_id = k.campaign_id AND c.deleted_at IS NULL
        JOIN companies co ON co.company_id = k.company_id
        LEFT JOIN crm_communications m ON m.communication_id = k.communication_id
        LEFT JOIN employees ke ON ke.emp_id = k.emp_id
       WHERE ${and(conds)}
       ORDER BY k.called_at DESC, k.call_id DESC
       LIMIT 500`);
  }

  async positiveLeads(scope: UserPerformanceScope & { emp_id: number }) {
    const conds: Prisma.Sql[] = [
      sql`k.deleted_at IS NULL`,
      sql`k.outcome = 'Interested'`,
      sql`k.emp_id = ${scope.emp_id}`,
      ...this.callWindow(scope, sql`k.called_at`),
    ];
    if (scope.exclude_draft) conds.push(sql`c.status <> 'Draft'`);
    if (scope.manager_emp_id !== undefined) conds.push(sql`${MANAGER} = ${scope.manager_emp_id}`);

    // One row per company, showing its latest positive call in the range.
    return this.prisma.$queryRaw<PositiveLeadRow[]>(sql`
      SELECT * FROM (
        SELECT DISTINCT ON (k.campaign_company_id)
               k.campaign_company_id, k.campaign_id, k.company_id, co.name AS company_name, co.contact_person,
               co.mobile AS contact_number, c.name AS campaign_name, k.called_at AS call_date,
               ${LEAD_STAGE} AS lead_status, COALESCE(ae.name, ke.name) AS assigned_user
          FROM crm_campaign_calls k
          JOIN crm_campaigns c ON c.campaign_id = k.campaign_id AND c.deleted_at IS NULL
          JOIN companies co ON co.company_id = k.company_id
          LEFT JOIN crm_campaign_companies cc ON cc.campaign_company_id = k.campaign_company_id
          LEFT JOIN employees ae ON ae.emp_id = cc.assigned_to
          LEFT JOIN employees ke ON ke.emp_id = k.emp_id
         WHERE ${and(conds)}
         ORDER BY k.campaign_company_id, k.called_at DESC, k.call_id DESC
      ) t
      ORDER BY t.call_date DESC
      LIMIT 500`);
  }

  // ------------------------------------------------------------- calls ----

  async getCampaignCompany(campaignId: number, campaignCompanyId: number): Promise<CampaignCompanyContext | null> {
    const rows = await this.prisma.$queryRaw<CampaignCompanyContext[]>(sql`
      SELECT cc.campaign_company_id, cc.campaign_id, c.name AS campaign_name, c.status AS campaign_status,
             ${MANAGER} AS manager_emp_id, cc.company_id, co.name AS company_name, cc.assigned_to, co.contact_person
        FROM crm_campaign_companies cc
        JOIN crm_campaigns c ON c.campaign_id = cc.campaign_id AND c.deleted_at IS NULL
        JOIN companies co ON co.company_id = cc.company_id
       WHERE cc.campaign_id = ${campaignId} AND cc.campaign_company_id = ${campaignCompanyId} AND cc.deleted_at IS NULL`);
    return rows[0] ?? null;
  }

  /**
   * One transaction: the call goes into the company's normal history (crm_communications), into the campaign's own call list,
   * and the company's progress in the campaign moves on. Nothing is saved unless all three succeed.
   */
  async logCall(d: LogCampaignCallData) {
    const notReceived = d.call_status === 'Not received';
    await this.prisma.$transaction(async (tx: Tx) => {
      const comm = await tx.crm_communications.create({
        data: {
          company_id: d.company_id,
          contact_person_name: d.contact_person,
          type: 'Call',
          communication_date: new Date(),
          what_discussed: d.what_discussed ?? 'Call not received',
          outcome: d.outcome,
          call_status: d.call_status,
          not_received_reason: d.not_received_reason,
          call_duration_seconds: d.call_duration_seconds,
          created_by: d.actor_emp_id,
        },
        select: { communication_id: true },
      });

      await tx.$executeRaw(sql`
        INSERT INTO crm_campaign_calls (campaign_company_id, campaign_id, company_id, emp_id, communication_id, call_status, outcome, created_by)
        VALUES (${d.campaign_company_id}, ${d.campaign_id}, ${d.company_id}, ${d.actor_emp_id}, ${comm.communication_id}, ${d.call_status}, ${d.outcome}, ${d.actor_emp_id})`);

      // A missed call keeps the result of the last call that was picked up, so an Interested company stays counted.
      await tx.$executeRaw(sql`
        UPDATE crm_campaign_companies
           SET call_attempts = call_attempts + 1,
               last_call_status = ${d.call_status},
               last_outcome = CASE WHEN ${notReceived}::boolean THEN last_outcome ELSE ${d.outcome}::varchar END,
               last_called_at = clock_timestamp(),
               next_follow_up_on = ${d.next_follow_up_on}::timestamptz,
               updated_by = ${d.actor_emp_id}
         WHERE campaign_company_id = ${d.campaign_company_id}`);
    });
    return { campaign_company_id: d.campaign_company_id };
  }

  async listCalls(campaignCompanyId: number) {
    return this.prisma.$queryRaw<CampaignCallRow[]>(sql`
      SELECT k.call_id, k.emp_id, e.name AS emp_name, k.call_status, k.outcome, k.called_at,
             m.what_discussed, m.not_received_reason, m.call_duration_seconds
        FROM crm_campaign_calls k
        LEFT JOIN employees e ON e.emp_id = k.emp_id
        LEFT JOIN crm_communications m ON m.communication_id = k.communication_id
       WHERE k.campaign_company_id = ${campaignCompanyId} AND k.deleted_at IS NULL
       ORDER BY k.called_at DESC, k.call_id DESC
       LIMIT 100`);
  }
}
