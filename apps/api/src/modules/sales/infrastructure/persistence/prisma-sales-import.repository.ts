import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  CommittedRow,
  ExistingCompany,
  ExistingIndex,
  ImportBatch,
  ImportCommitRow,
  ImportLookups,
  MergeImportRow,
  MergedImportRow,
  SalesImportRepositoryPort,
  UndoBlocker,
  UpdateEmptyRow,
  UpdatedRow,
} from '../../application/ports/sales-import.repository.port';
import { ImportedHistoryIds } from '../../application/ports/sales-import-history.repository.port';
import { CompanyFields } from '../../domain/entities/sales-company';
import { joinServiceFit } from '../../domain/entities/sales-lead';
import { companyNameCityKey } from '../../domain/services/company-duplicate.service';
import type { SavedCompanySnapshot } from '../../domain/services/company-merge.service';
import { isReachable } from '../../domain/services/import-contacts.service';
import { saveErrorMessage } from '../../domain/services/import-save-error.service';
import { nameKey } from '../../domain/services/sales-normalization.service';
import { WriteCtx, insertCommunication, insertFollowUp } from './prisma-import-writers';

type Tx = Prisma.TransactionClient;

const MAX_TITLE = 200;
/** Saved companies updated at the same time; low, so other users keep getting database connections. */
const MERGES_AT_ONCE = 4;
const TX = { timeout: 60_000, maxWait: 10_000 };
/** An undo puts everything back or nothing, so a file with 1,000 changed companies needs more time in one go. */
const UNDO_TX = { ...TX, timeout: 300_000 };

/** Columns that "update empty fields" may fill (never booleans or fields that have a default). */
const FILLABLE: Array<keyof CompanyFields> = [
  'no_of_branches', 'no_of_plants', 'full_address', 'city', 'state', 'pin', 'google_maps_url', 'gidc_name', 'gidc_area_phase',
  'nature_of_business', 'products_services', 'estimated_employees', 'estimated_turnover', 'year_established', 'existing_major_clients',
  'website', 'developed_by', 'linkedin_url', 'instagram_url', 'facebook_url', 'youtube_url', 'google_business_profile_url',
];

const asIds = (v: Prisma.JsonValue | null): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);

interface UpdatedEntry {
  company_id: number;
  set: Record<string, unknown>;
  prev?: Record<string, unknown>;
  contact_updates?: Array<{
    company_person_id: number;
    person_id: number;
    person_set?: Record<string, unknown>;
    person_prev?: Record<string, unknown>;
    designation_set?: string | null;
    designation_prev?: string | null;
  }>;
  added_company_person_ids?: number[];
  added_person_ids?: number[];
  address_updates?: Array<{
    address_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  added_address_ids?: number[];
  communication_updates?: Array<{
    communication_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  added_communication_ids?: number[];
  follow_up_updates?: Array<{
    follow_up_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  added_follow_up_ids?: number[];
}
const asUpdated = (v: Prisma.JsonValue | null): UpdatedEntry[] =>
  Array.isArray(v) ? (v as unknown as UpdatedEntry[]).filter((e) => e && typeof e.company_id === 'number') : [];

@Injectable()
export class PrismaSalesImportRepository implements SalesImportRepositoryPort {
  private readonly logger = new Logger(PrismaSalesImportRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  // -------------------------------------------------------------- lookups ----

  async loadLookups(): Promise<ImportLookups> {
    const lookup = (type: string) =>
      this.prisma.master_lookup.findMany({
        where: { lookup_type: type, deleted_at: null, is_active: true },
        select: { lookup_id: true, label: true },
      });
    const [industries, nature, designation, gidcNames, gidcAreas, sources, fits, users, stage, customerType] = await Promise.all([
      this.prisma.industries.findMany({ where: { deleted_at: null, is_active: true }, select: { industry_id: true, name: true } }),
      lookup('nature_of_business'),
      lookup('designation'),
      lookup('gidc_name'),
      lookup('gidc_phase'),
      lookup('lead_source'),
      lookup('service_fit'),
      this.prisma.employees.findMany({
        where: {
          deleted_at: null,
          status: 'Active',
          OR: [
            { roles_employees_role_idToroles: { is_admin: true } },
            { departments_employees_dep_idTodepartments: { name: { startsWith: 'Sales', mode: 'insensitive' } } },
          ],
        },
        select: { emp_id: true, name: true, email: true },
      }),
      this.prisma.pipeline_stages.findFirst({ where: { name: { equals: 'New', mode: 'insensitive' }, deleted_at: null }, select: { pipeline_stage_id: true } }),
      this.prisma.customer_types.findFirst({
        where: { name: { equals: 'Prospect', mode: 'insensitive' }, deleted_at: null, is_active: true },
        select: { customer_type_id: true },
      }),
    ]);

    const labelMap = (rows: Array<{ label: string }>) => new Map(rows.map((r) => [r.label.toLowerCase(), r.label]));
    const defIndustry =
      industries.find((i) => i.name.toLowerCase() === 'unclassified') ??
      [...industries].sort((a, b) => a.industry_id - b.industry_id)[0];
    const defCustomerType =
      customerType ??
      (await this.prisma.customer_types.findFirst({ where: { deleted_at: null, is_active: true }, orderBy: { customer_type_id: 'asc' }, select: { customer_type_id: true } }));
    if (!defIndustry) throw new Error('No industry exists in the master list; add one in Settings first.');
    if (!defCustomerType) throw new Error('No customer type exists in the master list; add one in Settings first.');
    if (!stage) throw new Error('Pipeline stage "New" is missing; run the lead module migration.');

    return {
      industries: new Map(industries.map((i) => [i.name.toLowerCase(), { id: i.industry_id, name: i.name }])),
      nature_of_business: labelMap(nature),
      designation: labelMap(designation),
      gidc_names: labelMap(gidcNames),
      gidc_areas: labelMap(gidcAreas),
      lead_sources: new Map(sources.map((s) => [s.label.toLowerCase(), { id: s.lookup_id, label: s.label }])),
      service_fits: labelMap(fits),
      users,
      default_industry_id: defIndustry.industry_id,
      default_customer_type_id: defCustomerType.customer_type_id,
      new_stage_id: stage.pipeline_stage_id,
    };
  }

  async findExisting(keys: { name_city: string[]; mobiles: string[]; emails: string[] }): Promise<ExistingIndex> {
    const index: ExistingIndex = { by_name_city: new Map(), by_mobile: new Map(), by_email: new Map() };
    const select = { company_id: true, company_code: true, name: true, city: true, mobile: true, email: true } as const;
    const make = (r: { company_id: number; company_code: string | null; name: string; city: string | null }, by: ExistingCompany['matched_by']): ExistingCompany => ({
      company_id: r.company_id, company_code: r.company_code, name: r.name, city: r.city, matched_by: by,
    });

    // name + city: narrow by name in the database, then compare name and city in the same way the importer does.
    const names = [...new Set(keys.name_city.map((k) => k.split('|')[0]))];
    for (let i = 0; i < names.length; i += 500) {
      const rows = await this.prisma.companies.findMany({
        where: { deleted_at: null, OR: names.slice(i, i + 500).map((n) => ({ name: { equals: n, mode: 'insensitive' as const } })) },
        select,
      });
      for (const r of rows) {
        const k = companyNameCityKey(r.name, r.city);
        if (!index.by_name_city.has(k)) index.by_name_city.set(k, make(r, 'name_city'));
      }
    }

    const mobiles = [...new Set(keys.mobiles)];
    for (let i = 0; i < mobiles.length; i += 500) {
      const part = mobiles.slice(i, i + 500);
      const [direct, viaPerson] = await Promise.all([
        this.prisma.companies.findMany({ where: { deleted_at: null, mobile: { in: part } }, select }),
        this.prisma.company_persons.findMany({
          where: { deleted_at: null, companies: { deleted_at: null }, persons: { deleted_at: null, mobile: { in: part } } },
          select: { companies: { select }, persons: { select: { mobile: true } } },
        }),
      ]);
      direct.forEach((r) => r.mobile && !index.by_mobile.has(r.mobile) && index.by_mobile.set(r.mobile, make(r, 'mobile')));
      viaPerson.forEach((r) => r.persons.mobile && !index.by_mobile.has(r.persons.mobile) && index.by_mobile.set(r.persons.mobile, make(r.companies, 'mobile')));
    }

    const emails = [...new Set(keys.emails)];
    for (let i = 0; i < emails.length; i += 500) {
      const part = emails.slice(i, i + 500);
      const [direct, viaPerson] = await Promise.all([
        this.prisma.companies.findMany({ where: { deleted_at: null, OR: part.map((e) => ({ email: { equals: e, mode: 'insensitive' as const } })) }, select }),
        this.prisma.company_persons.findMany({
          where: {
            deleted_at: null,
            companies: { deleted_at: null },
            persons: { deleted_at: null, OR: part.map((e) => ({ email: { equals: e, mode: 'insensitive' as const } })) },
          },
          select: { companies: { select }, persons: { select: { email: true } } },
        }),
      ]);
      direct.forEach((r) => r.email && !index.by_email.has(r.email.toLowerCase()) && index.by_email.set(r.email.toLowerCase(), make(r, 'email')));
      viaPerson.forEach((r) => r.persons.email && !index.by_email.has(r.persons.email.toLowerCase()) && index.by_email.set(r.persons.email.toLowerCase(), make(r.companies, 'email')));
    }
    return index;
  }

  // --------------------------------------------------------------- commit ----

  async createBatch(data: { job_id: string; file_name: string; actor_emp_id: number; can_undo_until: Date }): Promise<number> {
    const b = await this.prisma.crm_import_batches.create({
      data: { job_id: data.job_id, file_name: data.file_name.slice(0, 255), imported_by: data.actor_emp_id, can_undo_until: data.can_undo_until },
      select: { batch_id: true },
    });
    return b.batch_id;
  }

  async commitChunk(data: {
    batch_id: number; rows: ImportCommitRow[]; default_industry_id: number; default_customer_type_id: number; new_stage_id: number; actor_emp_id: number;
  }): Promise<CommittedRow[]> {
    if (data.rows.length === 0) return [];
    return this.prisma.$transaction(async (tx) => {
      const actor = data.actor_emp_id;
      const columns = (f: CompanyFields, c: ImportCommitRow['contact']) => ({
        name: f.name, no_of_branches: f.no_of_branches, no_of_plants: f.no_of_plants, full_address: f.full_address, address: f.full_address,
        city: f.city, state: f.state, country: f.country, pin: f.pin, google_maps_url: f.google_maps_url, is_gidc: f.is_gidc,
        gidc_name: f.gidc_name, gidc_area_phase: f.gidc_area_phase, nature_of_business: f.nature_of_business,
        products_services: f.products_services, estimated_employees: f.estimated_employees, estimated_turnover: f.estimated_turnover,
        year_established: f.year_established, existing_major_clients: f.existing_major_clients, website: f.website,
        website_quality: f.website_quality, developed_by: f.developed_by, linkedin_url: f.linkedin_url, instagram_url: f.instagram_url,
        facebook_url: f.facebook_url, youtube_url: f.youtube_url, google_business_profile_url: f.google_business_profile_url,
        contact_person: c.name, designation: c.designation, mobile: c.mobile, email: c.email,
      });

      const companies = await tx.companies.createManyAndReturn({
        data: data.rows.map((r) => ({
          ...columns(r.company, r.contact),
          customer_type_id: data.default_customer_type_id,
          industry_id: r.industry_id ?? data.default_industry_id,
          created_by: actor,
        })),
        select: { company_id: true, company_code: true, name: true },
      });
      if (companies.length !== data.rows.length || companies.some((c, i) => c.name !== data.rows[i].company.name)) {
        throw new Error('The saved companies did not match the rows (unexpected order).');
      }

      const withContact = data.rows.map((r, i) => ({ r, i })).filter(({ r }) => !!r.contact.name && isReachable(r.contact));
      const persons = withContact.length
        ? await tx.persons.createManyAndReturn({
            data: withContact.map(({ r }) => ({ name: r.contact.name as string, mobile: r.contact.mobile, email: r.contact.email, created_by: actor })),
            select: { person_id: true },
          })
        : [];
      const personOfRow = new Map<number, number>(withContact.map(({ i }, k) => [i, persons[k].person_id]));
      if (withContact.length) {
        await tx.company_persons.createMany({
          data: withContact.map(({ r, i }) => ({
            company_id: companies[i].company_id, person_id: personOfRow.get(i) as number,
            designation: r.contact.designation, is_primary: true, created_by: actor,
          })),
        });
      }

      const withLead = data.rows.map((r, i) => ({ r, i })).filter(({ r }) => !!r.lead);
      const leads = withLead.length
        ? await tx.leads.createManyAndReturn({
            data: withLead.map(({ r, i }) => ({
              company_id: companies[i].company_id,
              person_id: personOfRow.get(i) ?? null,
              title: r.company.name.slice(0, MAX_TITLE),
              pipeline_stage_id: data.new_stage_id,
              owner_id: r.lead!.lead_by_id,
              lead_by_id: r.lead!.lead_by_id,
              lead_stage: 'New',
              lead_source: r.lead!.lead_source,
              source_id: r.lead!.lead_source_id,
              service_fit: joinServiceFit(r.lead!.service_fit),
              created_by: actor,
            })),
            select: { lead_id: true, lead_code: true },
          })
        : [];
      const leadOfRow = new Map<number, { lead_id: number; lead_code: string | null }>(withLead.map(({ i }, k) => [i, leads[k]]));

      await tx.activity_logs.createMany({
        data: [
          ...companies.map((c, i) => ({
            entity_type: 'COMPANY', entity_id: c.company_id, event: 'CREATED',
            summary: `Company ${c.company_code} created by import`,
            details: { name: c.name, batch_id: data.batch_id, row: data.rows[i].row_number } as Prisma.InputJsonValue,
            performed_by: actor,
          })),
          ...withLead.map(({ r, i }) => ({
            entity_type: 'LEAD', entity_id: leadOfRow.get(i)!.lead_id, event: 'CREATED',
            summary: `Lead ${leadOfRow.get(i)!.lead_code} created by import (New)`,
            details: { company_id: companies[i].company_id, lead_source: r.lead!.lead_source, batch_id: data.batch_id } as Prisma.InputJsonValue,
            performed_by: actor,
          })),
        ],
      });

      const batch = await tx.crm_import_batches.findUniqueOrThrow({ where: { batch_id: data.batch_id }, select: { companies_created: true, leads_created: true } });
      await tx.crm_import_batches.update({
        where: { batch_id: data.batch_id },
        data: {
          companies_created: [...asIds(batch.companies_created), ...companies.map((c) => c.company_id)],
          leads_created: [...asIds(batch.leads_created), ...leads.map((l) => l.lead_id)],
        },
      });

      return data.rows.map((r, i): CommittedRow => ({
        row_number: r.row_number,
        company_id: companies[i].company_id,
        company_code: companies[i].company_code,
        lead_id: leadOfRow.get(i)?.lead_id ?? null,
        lead_code: leadOfRow.get(i)?.lead_code ?? null,
      }));
    }, TX);
  }

  async updateEmptyFields(data: { batch_id: number; rows: UpdateEmptyRow[]; actor_emp_id: number }): Promise<UpdatedRow[]> {
    return this.prisma.$transaction(async (tx) => {
      const out: UpdatedRow[] = [];
      const entries: UpdatedEntry[] = [];
      for (const row of data.rows) {
        const current = await tx.companies.findFirst({ where: { company_id: row.company_id, deleted_at: null } });
        if (!current) {
          out.push({ row_number: row.row_number, company_id: row.company_id, filled: [] });
          continue;
        }
        const cur = current as unknown as Record<string, unknown>;
        const set: Record<string, unknown> = {};
        for (const key of FILLABLE) {
          const incoming = row.company[key];
          const have = cur[key];
          if (incoming === null || incoming === undefined || incoming === '') continue;
          if (have === null || have === undefined || have === '') set[key] = incoming;
        }
        if (set.full_address !== undefined) set.address = set.full_address;
        const filled = Object.keys(set).filter((k) => k !== 'address');

        // The primary contact: filled the same way.
        const contact = row.contact;
        if (contact?.name) {
          const primary = await tx.company_persons.findFirst({
            where: { company_id: row.company_id, is_primary: true, deleted_at: null },
            select: { company_person_id: true, designation: true, persons: { select: { person_id: true, mobile: true, email: true } } },
          });
          if (!primary && !isReachable(contact)) {
            // A name alone cannot be saved as a contact
          } else if (!primary) {
            const p = await tx.persons.create({ data: { name: contact.name, mobile: contact.mobile, email: contact.email, created_by: data.actor_emp_id }, select: { person_id: true } });
            await tx.company_persons.create({ data: { company_id: row.company_id, person_id: p.person_id, designation: contact.designation, is_primary: true, created_by: data.actor_emp_id } });
            filled.push('Contact Person');
          } else {
            const pSet: Prisma.personsUncheckedUpdateInput = {};
            if (!primary.persons.mobile && contact.mobile) pSet.mobile = contact.mobile;
            if (!primary.persons.email && contact.email) pSet.email = contact.email;
            if (Object.keys(pSet).length > 0) {
              await tx.persons.update({ where: { person_id: primary.persons.person_id }, data: { ...pSet, updated_by: data.actor_emp_id } });
              filled.push(...Object.keys(pSet).map((k) => (k === 'mobile' ? 'Mobile' : 'Email')));
            }
            if (!primary.designation && contact.designation) {
              await tx.company_persons.update({ where: { company_person_id: primary.company_person_id }, data: { designation: contact.designation, updated_by: data.actor_emp_id } });
              filled.push('Designation');
            }
          }
        }

        if (Object.keys(set).length > 0) {
          await tx.companies.update({ where: { company_id: row.company_id }, data: { ...(set as Prisma.companiesUncheckedUpdateInput), updated_by: data.actor_emp_id } });
          entries.push({ company_id: row.company_id, set: Object.fromEntries(Object.entries(set).filter(([k]) => k !== 'address')) });
        }
        if (filled.length > 0) {
          await tx.activity_logs.create({
            data: {
              entity_type: 'COMPANY', entity_id: row.company_id, event: 'UPDATED',
              summary: `Empty fields filled by import (${filled.join(', ')})`,
              details: { batch_id: data.batch_id, filled } as Prisma.InputJsonValue, performed_by: data.actor_emp_id,
            },
          });
        }
        out.push({ row_number: row.row_number, company_id: row.company_id, filled });
      }
      if (entries.length > 0) {
        const batch = await tx.crm_import_batches.findUniqueOrThrow({ where: { batch_id: data.batch_id }, select: { companies_updated: true } });
        await tx.crm_import_batches.update({
          where: { batch_id: data.batch_id },
          data: { companies_updated: [...asUpdated(batch.companies_updated), ...entries] as unknown as Prisma.InputJsonValue },
        });
      }
      return out;
    }, TX);
  }

  async loadExistingSnapshots(companyIds: number[]): Promise<Map<number, SavedCompanySnapshot>> {
    const out = new Map<number, SavedCompanySnapshot>();
    const ids = [...new Set(companyIds)];
    if (ids.length === 0) return out;
    const rows = await this.prisma.companies.findMany({
      where: { company_id: { in: ids }, deleted_at: null },
      include: {
        industries_companies_industry_idToindustries: { select: { name: true } },
        company_persons: {
          where: { deleted_at: null },
          include: { persons: { select: { person_id: true, name: true, mobile: true, email: true } } },
        },
        company_addresses: {
          where: { deleted_at: null },
          select: { address_id: true, label: true, full_address: true, city: true, state: true, country: true, pin: true, google_maps_url: true },
        },
        crm_communications: {
          where: { deleted_at: null },
          select: {
            communication_id: true,
            contact_person_name: true,
            type: true,
            communication_date: true,
            what_discussed: true,
            outcome: true,
            call_status: true,
            not_received_reason: true,
            call_duration_seconds: true,
          },
        },
        crm_follow_ups: {
          where: { deleted_at: null },
          select: {
            follow_up_id: true,
            contact_person_name: true,
            follow_up_on: true,
            type: true,
            purpose: true,
            assigned_to: true,
            status: true,
            done_on: true,
            outcome: true,
            what_happened: true,
            reason: true,
          },
        },
      },
    });
    for (const r of rows) {
      out.set(r.company_id, {
        fields: {
          name: r.name,
          no_of_branches: r.no_of_branches,
          no_of_plants: r.no_of_plants,
          full_address: r.full_address ?? r.address ?? null,
          city: r.city,
          state: r.state,
          country: r.country ?? 'India',
          pin: r.pin,
          google_maps_url: r.google_maps_url,
          is_gidc: r.is_gidc ?? false,
          gidc_name: r.gidc_name,
          gidc_area_phase: r.gidc_area_phase,
          nature_of_business: r.nature_of_business,
          industry: r.industries_companies_industry_idToindustries?.name ?? null,
          products_services: r.products_services,
          estimated_employees: r.estimated_employees,
          estimated_turnover: r.estimated_turnover !== null && r.estimated_turnover !== undefined ? Number(r.estimated_turnover) : null,
          year_established: r.year_established,
          existing_major_clients: r.existing_major_clients,
          website: r.website,
          website_quality: r.website_quality ?? 'No Website',
          developed_by: r.developed_by,
          linkedin_url: r.linkedin_url,
          instagram_url: r.instagram_url,
          facebook_url: r.facebook_url,
          youtube_url: r.youtube_url,
          google_business_profile_url: r.google_business_profile_url,
        },
        contacts: r.company_persons.map((cp) => ({
          company_person_id: cp.company_person_id,
          person_id: cp.persons.person_id,
          name: cp.persons.name,
          designation: cp.designation,
          mobile: cp.persons.mobile,
          email: cp.persons.email,
          is_primary: cp.is_primary,
        })),
        addresses: r.company_addresses.map((a) => ({
          address_id: a.address_id,
          label: a.label,
          full_address: a.full_address,
          city: a.city,
          state: a.state,
          country: a.country,
          pin: a.pin,
          google_maps_url: a.google_maps_url,
        })),
        communications: r.crm_communications.map((c) => ({
          communication_id: c.communication_id,
          contact_person_name: c.contact_person_name,
          type: c.type,
          communication_date: c.communication_date,
          what_discussed: c.what_discussed,
          outcome: c.outcome,
          call_status: c.call_status,
          not_received_reason: c.not_received_reason,
          call_duration_seconds: c.call_duration_seconds,
        })),
        follow_ups: r.crm_follow_ups.map((f) => ({
          follow_up_id: f.follow_up_id,
          contact_person_name: f.contact_person_name,
          follow_up_on: f.follow_up_on,
          type: f.type,
          purpose: f.purpose,
          assigned_to: f.assigned_to,
          status: f.status,
          done_on: f.done_on,
          outcome: f.outcome,
          what_happened: f.what_happened,
          reason: f.reason,
        })),
      });
    }
    return out;
  }

  async mergeCompanies(data: { batch_id: number; rows: MergeImportRow[]; actor_emp_id: number }): Promise<MergedImportRow[]> {
    // Several companies at a time, but rows of the same company one after the other, in the order of the file.
    const byCompany = new Map<number, MergeImportRow[]>();
    for (const row of data.rows) byCompany.set(row.company_id, [...(byCompany.get(row.company_id) ?? []), row]);
    const queue = [...byCompany.values()];
    const results = new Map<MergeImportRow, MergedImportRow>();
    const conflicts: MergeImportRow[] = [];
    const work = async () => {
      for (let rows = queue.shift(); rows; rows = queue.shift()) {
        for (const row of rows) {
          const { result, conflict } = await this.mergeCompany(data, row);
          results.set(row, result);
          if (conflict) conflicts.push(row);
        }
      }
    };
    await Promise.all(Array.from({ length: MERGES_AT_ONCE }, work));
    // Two companies can share a contact and get in each other's way; nothing was kept of these, so try again alone.
    for (const row of conflicts) results.set(row, (await this.mergeCompany(data, row)).result);
    return data.rows.map((row) => results.get(row)!);
  }

  /** One company, all or nothing. `conflict`: it was rolled back only because of another transaction. */
  private async mergeCompany(data: { batch_id: number; actor_emp_id: number }, row: MergeImportRow): Promise<{ result: MergedImportRow; conflict: boolean }> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const { plan } = row;
        const set: Record<string, unknown> = {};
        const prev: Record<string, unknown> = {};
        let industryId: number | undefined;
        let prevIndustryId: number | null | undefined;

        for (const [k, v] of Object.entries(plan.companySet)) {
          if (v === undefined) continue;
          if (k === 'industry') {
            const ind = await tx.industries.findFirst({
              where: { deleted_at: null, is_active: true, name: { equals: String(v), mode: 'insensitive' } },
              select: { industry_id: true },
            });
            if (ind) {
              const cur = await tx.companies.findUnique({ where: { company_id: row.company_id }, select: { industry_id: true } });
              prevIndustryId = cur?.industry_id ?? null;
              industryId = ind.industry_id;
            }
          } else {
            set[k] = v;
            prev[k] = plan.companyPrev[k] ?? null;
          }
        }
        if (set.full_address !== undefined) set.address = set.full_address;

        if (Object.keys(set).length > 0 || industryId !== undefined) {
          await tx.companies.update({
            where: { company_id: row.company_id },
            data: {
              ...(set as Prisma.companiesUncheckedUpdateInput),
              ...(industryId !== undefined ? { industry_id: industryId } : {}),
              updated_by: data.actor_emp_id,
            },
          });
        }

        const contactUpdates: NonNullable<UpdatedEntry['contact_updates']> = [];
        for (const cu of plan.contactUpdates) {
          if (Object.keys(cu.personSet).length > 0) {
            await tx.persons.update({
              where: { person_id: cu.person_id },
              data: { ...cu.personSet, updated_by: data.actor_emp_id },
            });
          }
          if (cu.designationSet !== undefined) {
            await tx.company_persons.update({
              where: { company_person_id: cu.company_person_id },
              data: { designation: cu.designationSet, updated_by: data.actor_emp_id },
            });
          }
          contactUpdates.push({
            company_person_id: cu.company_person_id,
            person_id: cu.person_id,
            person_set: Object.keys(cu.personSet).length > 0 ? cu.personSet : undefined,
            person_prev: Object.keys(cu.personPrev).length > 0 ? cu.personPrev : undefined,
            designation_set: cu.designationSet,
            designation_prev: cu.designationPrev,
          });
        }

        const addedCompanyPersonIds: number[] = [];
        const addedPersonIds: number[] = [];
        for (const add of plan.contactsToAdd) {
          const person = await tx.persons.create({
            data: { name: add.name, mobile: add.mobile, email: add.email, created_by: data.actor_emp_id },
            select: { person_id: true },
          });
          const cp = await tx.company_persons.create({
            data: {
              company_id: row.company_id,
              person_id: person.person_id,
              designation: add.designation,
              is_primary: add.is_primary,
              created_by: data.actor_emp_id,
            },
            select: { company_person_id: true },
          });
          addedPersonIds.push(person.person_id);
          addedCompanyPersonIds.push(cp.company_person_id);
        }

        const addressUpdates: NonNullable<UpdatedEntry['address_updates']> = [];
        for (const au of plan.addressUpdates ?? []) {
          await tx.company_addresses.update({
            where: { address_id: au.address_id },
            data: { ...(au.set as Prisma.company_addressesUncheckedUpdateInput), updated_by: data.actor_emp_id },
          });
          addressUpdates.push(au);
        }

        const addedAddressIds: number[] = [];
        for (const addr of plan.addressesToAdd ?? []) {
          const createdAddr = await tx.company_addresses.create({
            data: {
              company_id: row.company_id,
              label: addr.label,
              full_address: addr.full_address,
              city: addr.city,
              state: addr.state,
              country: addr.country,
              pin: addr.pin,
              google_maps_url: addr.google_maps_url,
              created_by: data.actor_emp_id,
            },
            select: { address_id: true },
          });
          addedAddressIds.push(createdAddr.address_id);
        }

        // Build contact lookup (existing + newly added) for communications and follow-ups
        const commToAdd = plan.communicationsToAdd ?? [];
        const fuToAdd = plan.followUpsToAdd ?? [];
        const personOf = new Map<string, number>();
        if (commToAdd.length > 0 || fuToAdd.length > 0) {
          const links = await tx.company_persons.findMany({
            where: { company_id: row.company_id, deleted_at: null },
            select: { person_id: true, persons: { select: { name: true } } },
          });
          for (const l of links) personOf.set(nameKey(l.persons.name), l.person_id);
        }
        const resolveContactId = (name: string): number => {
          const id = personOf.get(nameKey(name));
          if (id === undefined) throw new Error(`The contact "${name}" was not found for this company.`);
          return id;
        };

        const communicationUpdates: NonNullable<UpdatedEntry['communication_updates']> = [];
        for (const cu of plan.communicationUpdates ?? []) {
          await tx.crm_communications.update({
            where: { communication_id: cu.communication_id },
            data: { ...(cu.set as Prisma.crm_communicationsUncheckedUpdateInput), updated_at: new Date() },
          });
          communicationUpdates.push(cu);
        }

        const writeCtx: WriteCtx = { tx, actor: data.actor_emp_id, batchId: data.batch_id, companyId: row.company_id };
        const addedCommunicationIds: number[] = [];
        for (const ic of commToAdd) {
          const notReceived = ic.type === 'Call' && ic.call_status === 'Not received';
          const what = notReceived
            ? `Call not received: ${ic.not_received_reason ?? ''}${ic.what_discussed ? `. ${ic.what_discussed}` : ''}`
            : (ic.what_discussed as string);
          const cid = await insertCommunication(writeCtx, null, {
            type: ic.type,
            at: ic.at,
            contact_id: resolveContactId(ic.contact_name),
            contact_name: ic.contact_name,
            what,
            outcome: notReceived ? null : ic.outcome,
            call_status: ic.call_status,
            reason: ic.not_received_reason,
            seconds: ic.call_duration_seconds,
            by: ic.done_by_id ?? data.actor_emp_id,
          });
          addedCommunicationIds.push(cid);
        }

        const followUpUpdates: NonNullable<UpdatedEntry['follow_up_updates']> = [];
        for (const fu of plan.followUpUpdates ?? []) {
          await tx.crm_follow_ups.update({
            where: { follow_up_id: fu.follow_up_id },
            data: { ...(fu.set as Prisma.crm_follow_upsUncheckedUpdateInput), updated_at: new Date() },
          });
          followUpUpdates.push(fu);
        }

        const addedFollowUpIds: number[] = [];
        for (const f of fuToAdd) {
          const res = await insertFollowUp(writeCtx, null, { person_id: resolveContactId(f.contact_name), name: f.contact_name }, f);
          addedFollowUpIds.push(res.follow_up_id);
          if (res.communication_id !== null) addedCommunicationIds.push(res.communication_id);
        }

        const changedFields = Object.keys(plan.changes);
        if (changedFields.length > 0) {
          const storedSet = {
            ...Object.fromEntries(Object.entries(set).filter(([k]) => k !== 'address')),
            ...(industryId !== undefined ? { industry_id: industryId } : {}),
          };
          const storedPrev = { ...prev, ...(industryId !== undefined ? { industry_id: prevIndustryId ?? null } : {}) };
          const entry: UpdatedEntry = {
            company_id: row.company_id,
            set: storedSet,
            prev: storedPrev,
            ...(contactUpdates.length > 0 ? { contact_updates: contactUpdates } : {}),
            ...(addedCompanyPersonIds.length > 0 ? { added_company_person_ids: addedCompanyPersonIds } : {}),
            ...(addedPersonIds.length > 0 ? { added_person_ids: addedPersonIds } : {}),
            ...(addressUpdates.length > 0 ? { address_updates: addressUpdates } : {}),
            ...(addedAddressIds.length > 0 ? { added_address_ids: addedAddressIds } : {}),
            ...(communicationUpdates.length > 0 ? { communication_updates: communicationUpdates } : {}),
            ...(addedCommunicationIds.length > 0 ? { added_communication_ids: addedCommunicationIds } : {}),
            ...(followUpUpdates.length > 0 ? { follow_up_updates: followUpUpdates } : {}),
            ...(addedFollowUpIds.length > 0 ? { added_follow_up_ids: addedFollowUpIds } : {}),
          };

          await tx.activity_logs.create({
            data: {
              entity_type: 'COMPANY',
              entity_id: row.company_id,
              event: 'UPDATED',
              summary: `Company ${row.mode === 'update_all' ? 'updated' : 'enriched'} by import (${changedFields.join(', ')})`,
              details: { batch_id: data.batch_id, mode: row.mode, changes: plan.changes } as Prisma.InputJsonValue,
              performed_by: data.actor_emp_id,
            },
          });

          // Appended by the database itself: companies saved at the same time never overwrite each other's entry.
          // Keep this last, the row stays locked until the transaction ends.
          const appended = await tx.$executeRaw`
            UPDATE crm_import_batches
            SET companies_updated = COALESCE(companies_updated, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb
            WHERE batch_id = ${data.batch_id}`;
          if (appended !== 1) throw new Error('This import was not found.');
        }

        return {
          row_number: row.row_number,
          company_id: row.company_id,
          changed_fields: changedFields,
          added_counts: {
            contacts: addedCompanyPersonIds.length,
            addresses: addedAddressIds.length,
            communications: commToAdd.length,
            follow_ups: addedFollowUpIds.length,
          },
        };
      }, TX);

      return { result, conflict: false };
    } catch (err) {
      this.logger.warn(`Import row ${row.row_number} could not update company ${row.company_id}: ${err instanceof Error ? err.message : String(err)}`);
      return {
        conflict: err instanceof Prisma.PrismaClientKnownRequestError && (err.code === 'P2034' || err.code === 'P2028'),
        result: {
          row_number: row.row_number,
          company_id: row.company_id,
          changed_fields: [],
          error: saveErrorMessage(err),
        },
      };
    }
  }

  // ----------------------------------------------------------------- undo ----

  async getBatchByJob(jobId: string): Promise<ImportBatch | null> {
    const b = await this.prisma.crm_import_batches.findFirst({ where: { job_id: jobId } });
    if (!b) return null;
    return {
      batch_id: b.batch_id,
      job_id: b.job_id,
      file_name: b.file_name,
      imported_by: b.imported_by,
      imported_at: b.imported_at,
      can_undo_until: b.can_undo_until,
      is_undone: b.is_undone,
      undone_at: b.undone_at,
      companies_created: asIds(b.companies_created),
      leads_created: asIds(b.leads_created),
      companies_updated: asUpdated(b.companies_updated).map((e) => e.company_id),
    };
  }

  async findUndoBlockers(batch: ImportBatch, imported?: ImportedHistoryIds): Promise<UndoBlocker[]> {
    const ids = batch.companies_created;
    if (ids.length === 0) return [];
    const importedLeads = batch.leads_created;
    // Records the import itself saved from the extra sheets are not "work done since the import".
    const own = imported ?? { addresses: [], communications: [], follow_ups: [], notes: [], clients: [], leads: [] };
    const importedClientCompanies = own.clients.length
      ? (await this.prisma.clients.findMany({ where: { client_id: { in: own.clients } }, select: { company_id: true } })).map((c) => c.company_id)
      : [];
    const reasons = new Map<number, Set<string>>();
    const add = (companyId: number | null, reason: string) => {
      if (companyId === null) return;
      if (!reasons.has(companyId)) reasons.set(companyId, new Set());
      reasons.get(companyId)!.add(reason);
    };

    const [otherLeads, comms, notes, followUps, clients] = await Promise.all([
      this.prisma.leads.findMany({ where: { company_id: { in: ids }, deleted_at: null, lead_id: { notIn: importedLeads } }, select: { company_id: true } }),
      this.prisma.crm_communications.findMany({ where: { company_id: { in: ids }, deleted_at: null, communication_id: { notIn: own.communications } }, select: { company_id: true } }),
      this.prisma.crm_lead_notes.findMany({
        where: { company_id: { in: ids }, deleted_at: null, note_id: { notIn: own.notes }, ...(imported ? { note_type: { notIn: ['Win', 'Lost'] } } : {}) },
        select: { company_id: true },
      }),
      this.prisma.crm_follow_ups.findMany({ where: { deleted_at: null, follow_up_id: { notIn: own.follow_ups }, OR: [{ company_id: { in: ids } }, { lead_id: { in: importedLeads } }] }, select: { company_id: true, lead_id: true } }),
      this.prisma.companies.findMany({ where: { company_id: { in: ids, notIn: importedClientCompanies }, is_client: true, deleted_at: null }, select: { company_id: true } }),
    ]);
    otherLeads.forEach((r) => add(r.company_id, 'a lead was added'));
    comms.forEach((r) => add(r.company_id, 'a conversation was logged'));
    notes.forEach((r) => add(r.company_id, 'a note was added'));
    clients.forEach((r) => add(r.company_id, 'it became a client'));
    const leadOwner = followUps.some((f) => f.company_id === null && f.lead_id !== null)
      ? new Map((await this.prisma.leads.findMany({ where: { lead_id: { in: followUps.map((f) => f.lead_id).filter((x): x is number => x !== null) } }, select: { lead_id: true, company_id: true } })).map((l) => [l.lead_id, l.company_id]))
      : new Map<number, number | null>();
    followUps.forEach((f) => add(f.company_id ?? (f.lead_id !== null ? leadOwner.get(f.lead_id) ?? null : null), 'a follow-up was scheduled'));
    // A lead of the import that moved on from "New" has been worked on.
    const moved = await this.prisma.leads.findMany({ where: { lead_id: { in: importedLeads.filter((l) => !own.leads.includes(l)) }, deleted_at: null, lead_stage: { not: 'New' } }, select: { company_id: true } });
    moved.forEach((r) => add(r.company_id, 'its lead was moved on from New'));

    if (reasons.size === 0) return [];
    const companies = await this.prisma.companies.findMany({ where: { company_id: { in: [...reasons.keys()] } }, select: { company_id: true, company_code: true, name: true } });
    return companies.map((c) => ({ company_id: c.company_id, company_code: c.company_code, name: c.name, reason: [...(reasons.get(c.company_id) ?? [])].join(', ') }));
  }

  async undo(data: { batch: ImportBatch; actor_emp_id: number }): Promise<{ companies_removed: number; leads_removed: number }> {
    const { batch } = data;
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const by = data.actor_emp_id;
      const leads = await tx.leads.updateMany({ where: { lead_id: { in: batch.leads_created }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      const links = await tx.company_persons.findMany({ where: { company_id: { in: batch.companies_created }, deleted_at: null }, select: { person_id: true } });
      await tx.company_persons.updateMany({ where: { company_id: { in: batch.companies_created }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      const personIds = links.map((l) => l.person_id);
      if (personIds.length > 0) {
        const stillLinked = await tx.company_persons.findMany({ where: { person_id: { in: personIds }, deleted_at: null }, select: { person_id: true } });
        const keep = new Set(stillLinked.map((l) => l.person_id));
        await tx.persons.updateMany({ where: { person_id: { in: personIds.filter((p) => !keep.has(p)) }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      }
      const companies = await tx.companies.updateMany({ where: { company_id: { in: batch.companies_created }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });

      // Put back the fields the import filled or overwrote, but only where nobody has changed them since.
      const stored = await tx.crm_import_batches.findUniqueOrThrow({ where: { batch_id: batch.batch_id }, select: { companies_updated: true } });
      const entries = asUpdated(stored.companies_updated);
      // Read together and removed together: one query per company would not finish in time for a large file.
      const changedIds = entries.filter((e) => Object.keys(e.set).length > 0).map((e) => e.company_id);
      const current = new Map(
        (changedIds.length > 0 ? await tx.companies.findMany({ where: { company_id: { in: changedIds } } }) : [])
          .map((c) => [c.company_id, c as unknown as Record<string, unknown>]),
      );
      const addedLinks = entries.flatMap((e) => e.added_company_person_ids ?? []);
      if (addedLinks.length > 0) {
        await tx.company_persons.updateMany({ where: { company_person_id: { in: addedLinks }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      }
      const addedPersons = entries.flatMap((e) => e.added_person_ids ?? []);
      if (addedPersons.length > 0) {
        const stillLinked = await tx.company_persons.findMany({ where: { person_id: { in: addedPersons }, deleted_at: null }, select: { person_id: true } });
        const keep = new Set(stillLinked.map((l) => l.person_id));
        await tx.persons.updateMany({ where: { person_id: { in: addedPersons.filter((id) => !keep.has(id)) }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      }
      const addedAddresses = entries.flatMap((e) => e.added_address_ids ?? []);
      if (addedAddresses.length > 0) {
        await tx.company_addresses.updateMany({ where: { address_id: { in: addedAddresses }, deleted_at: null }, data: { deleted_at: now, deleted_by: by } });
      }
      const addedCommunications = entries.flatMap((e) => e.added_communication_ids ?? []);
      if (addedCommunications.length > 0) {
        await tx.crm_communications.updateMany({ where: { communication_id: { in: addedCommunications }, deleted_at: null }, data: { deleted_at: now } });
      }
      const addedFollowUps = entries.flatMap((e) => e.added_follow_up_ids ?? []);
      if (addedFollowUps.length > 0) {
        await tx.crm_follow_ups.updateMany({ where: { follow_up_id: { in: addedFollowUps }, deleted_at: null }, data: { deleted_at: now } });
      }

      for (const e of entries) {
        const cur = current.get(e.company_id);
        if (cur) {
          const revert: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(e.set)) {
            const have = cur[k] instanceof Prisma.Decimal ? Number(cur[k]) : cur[k];
            if (have === v) revert[k] = e.prev ? (e.prev[k] ?? null) : null;
          }
          if (Object.keys(revert).length > 0) {
            await tx.companies.update({
              where: { company_id: e.company_id },
              data: {
                ...(revert as Prisma.companiesUncheckedUpdateInput),
                ...(revert.full_address !== undefined ? { address: revert.full_address as string | null } : {}),
                updated_by: by,
              },
            });
            Object.assign(cur, revert);
          }
        }
        for (const cu of e.contact_updates ?? []) {
          if (cu.person_set && cu.person_prev) {
            const pCur = (await tx.persons.findUnique({ where: { person_id: cu.person_id } })) as unknown as Record<string, unknown> | null;
            if (pCur) {
              const pRevert: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(cu.person_set)) {
                if ((pCur[k] ?? null) === (v ?? null)) pRevert[k] = cu.person_prev[k] ?? null;
              }
              if (Object.keys(pRevert).length > 0) {
                await tx.persons.update({ where: { person_id: cu.person_id }, data: { ...pRevert, updated_by: by } });
              }
            }
          }
          if (cu.designation_set !== undefined && cu.designation_prev !== undefined) {
            const cpCur = await tx.company_persons.findUnique({ where: { company_person_id: cu.company_person_id }, select: { designation: true } });
            if (cpCur && (cpCur.designation ?? null) === (cu.designation_set ?? null)) {
              await tx.company_persons.update({ where: { company_person_id: cu.company_person_id }, data: { designation: cu.designation_prev, updated_by: by } });
            }
          }
        }
        for (const au of e.address_updates ?? []) {
          const aCur = (await tx.company_addresses.findUnique({ where: { address_id: au.address_id } })) as unknown as Record<string, unknown> | null;
          if (aCur) {
            const aRevert: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(au.set)) {
              if ((aCur[k] ?? null) === (v ?? null)) aRevert[k] = au.prev[k] ?? null;
            }
            if (Object.keys(aRevert).length > 0) {
              await tx.company_addresses.update({ where: { address_id: au.address_id }, data: { ...aRevert, updated_by: by } });
            }
          }
        }
        for (const cu of e.communication_updates ?? []) {
          const cCur = (await tx.crm_communications.findUnique({ where: { communication_id: cu.communication_id } })) as unknown as Record<string, unknown> | null;
          if (cCur) {
            const cRevert: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(cu.set)) {
              if ((cCur[k] ?? null) === (v ?? null)) cRevert[k] = cu.prev[k] ?? null;
            }
            if (Object.keys(cRevert).length > 0) {
              await tx.crm_communications.update({ where: { communication_id: cu.communication_id }, data: { ...cRevert, updated_at: now } });
            }
          }
        }
        for (const fu of e.follow_up_updates ?? []) {
          const fCur = (await tx.crm_follow_ups.findUnique({ where: { follow_up_id: fu.follow_up_id } })) as unknown as Record<string, unknown> | null;
          if (fCur) {
            const fRevert: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(fu.set)) {
              const curVal = fCur[k] instanceof Date ? (fCur[k] as Date).toISOString() : (fCur[k] ?? null);
              const setVal = v instanceof Date ? v.toISOString() : (v ?? null);
              if (curVal === setVal) fRevert[k] = fu.prev[k] ?? null;
            }
            if (Object.keys(fRevert).length > 0) {
              await tx.crm_follow_ups.update({ where: { follow_up_id: fu.follow_up_id }, data: { ...fRevert, updated_at: now } });
            }
          }
        }
      }

      await tx.crm_import_batches.update({ where: { batch_id: batch.batch_id }, data: { is_undone: true, undone_at: now, undone_by: by } });
      await tx.activity_logs.createMany({
        data: batch.companies_created.map((id) => ({
          entity_type: 'COMPANY', entity_id: id, event: 'DELETED', summary: 'Company removed by undoing an import',
          details: { batch_id: batch.batch_id } as Prisma.InputJsonValue, performed_by: by,
        })),
      });
      return { companies_removed: companies.count, leads_removed: leads.count };
    }, UNDO_TX);
  }

  // -------------------------------------------------------------- helpers ----

  async employeeNames(ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.employees.findMany({ where: { emp_id: { in: ids } }, select: { emp_id: true, name: true } });
    return new Map(rows.map((r) => [r.emp_id, r.name]));
  }

  async listAdminIds(): Promise<number[]> {
    const rows = await this.prisma.employees.findMany({
      where: { deleted_at: null, status: 'Active', roles_employees_role_idToroles: { is_admin: true } },
      select: { emp_id: true },
    });
    return rows.map((r) => r.emp_id);
  }
}
