import { GetProjectDetailUseCase, GetProjectsUseCase, ProjectEntity } from '../../../projects/public-api';
import { QuotationRepositoryPort, UpsertQuotationInput } from '../ports/quotation.repository.port';
import { SalesActor } from '../ports/sales-access-policy.port';
import { SalesClientRepositoryPort } from '../ports/sales-client.repository.port';
import { SalesLeadRepositoryPort } from '../ports/sales-lead.repository.port';
import {
  Quotation,
  QuotationStatus,
  QuotationSummary,
  computeOfferMonth,
  formatOfferNumber,
} from '../../domain/entities/quotation';
import {
  ConflictSalesError,
  FieldValidationError,
  ForbiddenSalesError,
  NotFoundSalesError,
} from '../../domain/errors/sales.errors';
import { QuotationUseCases } from './quotation.use-cases';

function makeInMemoryRepo(): QuotationRepositoryPort {
  const store = new Map<number, Quotation>();
  const monthlySeq = new Map<string, number>();
  let nextId = 1;

  const toSummary = (q: Quotation): QuotationSummary => ({
    quotation_id: q.quotation_id,
    offer_number: q.offer_number,
    offer_sequence_month: q.offer_sequence_month,
    offer_sequence_no: q.offer_sequence_no,
    revision: q.revision,
    root_quotation_id: q.root_quotation_id,
    parent_quotation_id: q.parent_quotation_id,
    quotation_date: q.quotation_date,
    valid_until: q.valid_until,
    status: q.status,
    template_id: q.template_id,
    service_type: q.service_type,
    project_id: q.project_id,
    client_id: q.client_id,
    lead_id: q.lead_id,
    company_id: q.company_id,
    kind_attn_client_name: q.kind_attn_client_name,
    kind_attn_company_name: q.kind_attn_company_name,
    kind_attn_location: q.kind_attn_location,
    prepared_by_name: q.prepared_by_name,
    title: q.title,
    gst_percent: q.gst_percent,
    item_count: q.items.length,
    numeric_total: q.items.reduce((s, i) => s + (i.amount ?? 0), 0),
    created_at: q.created_at,
    updated_at: q.updated_at,
  });

  return {
    async list(filter) {
      return [...store.values()]
        .filter((q) => (filter.clientId !== undefined ? q.client_id === filter.clientId : true))
        .filter((q) => (filter.leadId !== undefined ? q.lead_id === filter.leadId : true))
        .filter((q) => !filter.status || q.status === filter.status)
        .map(toSummary);
    },
    async findById(id) {
      return store.get(id) ?? null;
    },
    async getPreparedByDefaults(empId) {
      return { emp_id: empId, name: 'Krishna', date: '2026-12-25', email: 'k@vernoxy.com', phone: '9054682018' };
    },
    async create(input: UpsertQuotationInput, actorEmpId: number) {
      const id = nextId++;
      const mmyy = computeOfferMonth(input.quotation_date);
      const seq = (monthlySeq.get(mmyy) ?? 0) + 1;
      monthlySeq.set(mmyy, seq);
      const q: Quotation = {
        quotation_id: id,
        offer_number: formatOfferNumber({
          company: input.kind_attn_company_name,
          service: input.service_type,
          mmyy,
          sequenceNo: seq,
          revision: 0,
        }),
        offer_sequence_month: mmyy,
        offer_sequence_no: seq,
        revision: 0,
        root_quotation_id: id,
        parent_quotation_id: null,
        quotation_date: input.quotation_date,
        valid_until: input.valid_until ?? null,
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
        prepared_by_date: input.prepared_by_date,
        prepared_by_email: input.prepared_by_email ?? null,
        prepared_by_phone: input.prepared_by_phone ?? null,
        title: input.title,
        gst_percent: input.gst_percent ?? 0,
        about_us: input.about_us,
        major_services: input.major_services,
        system_overview: input.system_overview ?? null,
        key_highlights: input.key_highlights ?? null,
        objective: input.objective ?? null,
        terms_and_conditions: input.terms_and_conditions ?? null,
        signature_block: input.signature_block ?? null,
        item_count: input.items.length,
        numeric_total: input.items.reduce((s, i) => s + (i.amount ?? 0), 0),
        created_at: new Date(),
        updated_at: null,
        items: input.items.map((it, idx) => ({
          item_id: idx + 1,
          quotation_id: id,
          sr_no: idx + 1,
          service_name: it.service_name,
          description: it.description ?? null,
          key_features: it.key_features ?? null,
          unit: it.unit ?? null,
          amount: it.amount ?? null,
          amount_note: it.amount_note ?? null,
          sort_order: idx + 1,
        })),
        revisions: [],
      };
      store.set(id, q);
      return q;
    },
    async updateDraft(id, input, _actorEmpId) {
      const cur = store.get(id)!;
      const updated: Quotation = {
        ...cur,
        ...input,
        valid_until: input.valid_until ?? null,
        offer_number: formatOfferNumber({
          company: input.kind_attn_company_name,
          service: input.service_type,
          mmyy: cur.offer_sequence_month,
          sequenceNo: cur.offer_sequence_no,
          revision: cur.revision,
        }),
        items: input.items.map((it, idx) => ({
          item_id: idx + 1,
          quotation_id: id,
          sr_no: idx + 1,
          service_name: it.service_name,
          description: it.description ?? null,
          key_features: it.key_features ?? null,
          unit: it.unit ?? null,
          amount: it.amount ?? null,
          amount_note: it.amount_note ?? null,
          sort_order: idx + 1,
        })),
        updated_at: new Date(),
      };
      store.set(id, updated);
      return updated;
    },
    async updateStatus(id, status: QuotationStatus) {
      const cur = store.get(id)!;
      const updated = { ...cur, status };
      store.set(id, updated);
      return updated;
    },
    async revise(id, actorEmpId) {
      const src = store.get(id)!;
      const rev = src.revision + 1;
      const newId = nextId++;
      const copy: Quotation = {
        ...src,
        quotation_id: newId,
        revision: rev,
        parent_quotation_id: src.quotation_id,
        status: 'draft',
        prepared_by_emp_id: actorEmpId,
        offer_number: formatOfferNumber({
          company: src.kind_attn_company_name,
          service: src.service_type,
          mmyy: src.offer_sequence_month,
          sequenceNo: src.offer_sequence_no,
          revision: rev,
        }),
      };
      store.set(newId, copy);
      return copy;
    },
    async softDelete(id) {
      store.delete(id);
    },
  };
}

const makeClientsRepo = (): SalesClientRepositoryPort =>
  ({
    getClient: jest.fn(async (clientId: number) =>
      clientId === 10 || clientId === 20
        ? { client_id: clientId, company: { company_id: clientId * 10, name: 'Acme Corp' } }
        : null,
    ),
  }) as unknown as SalesClientRepositoryPort;

const sampleProject: ProjectEntity = {
  project_id: 42,
  project_no: 'PRJ-042',
  project_key: 'ACME',
  project_name: 'Acme ERP Portal',
  project_type: 'client',
  category: 'ERP',
  project_status: 'in_progress',
  start_date: '2026-12-01',
  deadline: '2027-02-15',
  project_manager_id: 1,
  project_manager_name: 'Manager',
  project_manager_email: 'mgr@vernoxy.com',
  client_id: 10,
  client_name: 'Acme Corp',
  tech_frontend: 'React',
  tech_backend: 'NestJS',
  tech_cloud: 'AWS',
  tech_database: 'PostgreSQL',
  description: 'Custom ERP platform.',
  members: [{ member_id: 1, project_id: 42, employee_id: 9, name: 'Dev', email: 'dev@vernoxy.com', role_in_project: 'dev' }],
  credentials: [{ credential_id: 1, project_id: 42, admin_label: 'Root', admin_id: 'root', admin_password_encrypted: 'secret' }],
  deployment: { deployment_id: 1, project_id: 42, vercel_account: 'secret-acct' },
  total_tasks_count: 10,
  completed_tasks_count: 5,
  progress_percentage: 50,
  created_at: '2026-12-01T00:00:00Z',
};

const salesActor: SalesActor = { emp_id: 7, is_admin: false, is_sales: true };

const validPayload = {
  quotation_date: '2026-12-25',
  service_type: 'ERP',
  kind_attn_company_name: 'Acme Corp',
  kind_attn_client_name: 'John Doe',
  kind_attn_location: 'Ahmedabad',
  prepared_by_name: 'Krishna',
  prepared_by_date: '2026-12-25',
  title: 'Budgetary Quotation of Acme ERP',
  about_us: 'About Vernoxy Media',
  major_services: 'Major services list',
  items: [{ sr_no: 1, service_name: 'Core Module', unit: 'Each', amount: 50000, sort_order: 1 }],
};

function makeLeadsRepo(): SalesLeadRepositoryPort {
  return {
    getDetail: async (leadId: number) => {
      if (leadId === 101) {
        return {
          lead_id: 101,
          lead_code: 'LD-0101',
          status: 'Qualified',
          date_added: new Date(),
          lead_source: null,
          service_fit: ['ERP'],
          lead_by: { emp_id: 7, name: 'Sales User' },
          created_by: null,
          company: { company_id: 100, company_code: 'CMP-01', name: 'Lead Corp', city: 'Surat', state: 'Gujarat', is_gidc: false, gidc_name: null },
          primary_contact: { person_id: 1, name: 'Jane', designation: null, mobile: null, email: null },
          counts: { conversations: 0, open_follow_ups: 0, notes: 0 },
          next_follow_up: null,
          won_on: null,
          win_note: null,
          lost_reason: null,
          lost_note: null,
          on_hold_reason: null,
          client_code: null,
          client_id: null,
        };
      }
      if (leadId === 102) {
        return {
          lead_id: 102,
          lead_code: 'LD-0102',
          status: 'Converted',
          date_added: new Date(),
          lead_source: null,
          service_fit: [],
          lead_by: { emp_id: 7, name: 'Sales User' },
          created_by: null,
          company: { company_id: 100, company_code: 'CMP-01', name: 'Lead Corp', city: null, state: null, is_gidc: false, gidc_name: null },
          primary_contact: null,
          counts: { conversations: 0, open_follow_ups: 0, notes: 0 },
          next_follow_up: null,
          won_on: new Date(),
          win_note: 'Won',
          lost_reason: null,
          lost_note: null,
          on_hold_reason: null,
          client_code: 'CLI-0010',
          client_id: 10,
        };
      }
      return null;
    },
  } as unknown as SalesLeadRepositoryPort;
}

describe('QuotationUseCases (client-scoped)', () => {
  it('generates monthly sequential offer numbers, locks after Sent, and enforces client ownership', async () => {
    const getProjects = { execute: jest.fn(async () => [sampleProject]) } as unknown as GetProjectsUseCase;
    const getDetail = { execute: jest.fn(async () => sampleProject) } as unknown as GetProjectDetailUseCase;
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), getProjects, getDetail);

    const q1 = await uc.create(10, validPayload, salesActor);
    expect(q1.client_id).toBe(10);
    expect(q1.offer_number).toBe('Vernoxy Media/Acme Corp/ERP/1226/001/00');

    // Cross-client access is forbidden
    await expect(uc.get(20, q1.quotation_id, salesActor)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.list(20, {}, salesActor)).resolves.toHaveLength(0);

    // Mark as sent -> locked
    const sent = await uc.setStatus(10, q1.quotation_id, 'sent', salesActor);
    expect(sent.status).toBe('sent');
    await expect(uc.updateDraft(10, q1.quotation_id, validPayload, salesActor)).rejects.toThrow(ConflictSalesError);

    // Revise creates revision 01 in draft
    const rev1 = await uc.revise(10, q1.quotation_id, salesActor);
    expect(rev1.revision).toBe(1);
    expect(rev1.status).toBe('draft');
    expect(rev1.offer_number).toBe('Vernoxy Media/Acme Corp/ERP/1226/001/01');
  });

  it('returns only safe client projects and rejects projects belonging to another client', async () => {
    const getProjects = { execute: jest.fn(async () => [sampleProject]) } as unknown as GetProjectsUseCase;
    const getDetail = {
      execute: jest.fn(async (id: number) => (id === 42 ? sampleProject : null)),
    } as unknown as GetProjectDetailUseCase;
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), getProjects, getDetail);

    const list = await uc.listProjects(10, salesActor, 'Acme');
    expect(list).toHaveLength(1);
    expect((list[0] as unknown as Record<string, unknown>).credentials).toBeUndefined();

    // Project 42 belongs to client 10, so client 20 cannot use it
    await expect(uc.getProjectOverview(20, 42, salesActor)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.create(20, { ...validPayload, project_id: 42 }, salesActor)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.getProjectOverview(10, 999, salesActor)).rejects.toThrow(NotFoundSalesError);
  });

  it('validates required fields and client existence', async () => {
    const getProjects = { execute: jest.fn(async () => []) } as unknown as GetProjectsUseCase;
    const getDetail = { execute: jest.fn(async () => null) } as unknown as GetProjectDetailUseCase;
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), getProjects, getDetail);

    await expect(uc.create(999, validPayload, salesActor)).rejects.toThrow(NotFoundSalesError);
    await expect(
      uc.create(10, { ...validPayload, kind_attn_company_name: '', items: [{ sr_no: 1, service_name: 'X', amount: -5, sort_order: 1 }] }, salesActor),
    ).rejects.toThrow(FieldValidationError);
  });

  it('keeps the valid-until date, and refuses one before the quotation date', async () => {
    const none = { execute: jest.fn(async () => []) };
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), none as never, none as never);
    const q = await uc.create(10, { ...validPayload, quotation_date: '2027-01-02', valid_until: '2027-02-01' }, salesActor);
    expect(q.valid_until).toBe('2027-02-01');
    expect((await uc.create(10, { ...validPayload, valid_until: '' }, salesActor)).valid_until).toBeNull();
    for (const valid_until of ['2027-01-01', '01/02/2027', '2027-13-40']) {
      await expect(uc.create(10, { ...validPayload, quotation_date: '2027-01-02', valid_until }, salesActor)).rejects.toThrow(FieldValidationError);
    }
  });

  it('runs the create-edit-proceed flow twice with the same template without duplicates or mutating other copies', async () => {
    const getProjects = { execute: jest.fn(async () => [sampleProject]) } as unknown as GetProjectsUseCase;
    const getDetail = { execute: jest.fn(async () => sampleProject) } as unknown as GetProjectDetailUseCase;
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), getProjects, getDetail);

    const templateSnapshot = { ...validPayload, template_id: 1, title: 'Master Title' };

    // Flow 1: create from template 1, then edit & proceed on the SAME draft
    const d1 = await uc.create(10, templateSnapshot, salesActor);
    const d1Updated = await uc.updateDraft(
      10,
      d1.quotation_id,
      { ...templateSnapshot, title: 'Client Run 1 Edited', project_id: 42 },
      salesActor,
    );
    expect(d1Updated.quotation_id).toBe(d1.quotation_id);
    expect(d1Updated.title).toBe('Client Run 1 Edited');
    expect(d1Updated.status).toBe('draft');

    // Flow 2: create again from template 1 -> template content is unaffected, gets seq 002
    const d2 = await uc.create(10, templateSnapshot, salesActor);
    expect(d2.quotation_id).not.toBe(d1.quotation_id);
    expect(d2.title).toBe('Master Title');
    expect(d2.offer_number).toBe('Vernoxy Media/Acme Corp/ERP/1226/002/00');

    const d2Updated = await uc.updateDraft(
      10,
      d2.quotation_id,
      { ...templateSnapshot, title: 'Client Run 2 Edited' },
      salesActor,
    );
    expect(d2Updated.quotation_id).toBe(d2.quotation_id);
    expect((await uc.list(10, {}, salesActor)).length).toBe(2);
  });
});

describe('QuotationUseCases (lead-scoped)', () => {
  it('creates and lists lead quotations, enforces lead_by access, and returns no projects when unlinked', async () => {
    const getProjects = { execute: jest.fn(async () => [sampleProject]) } as unknown as GetProjectsUseCase;
    const getDetail = { execute: jest.fn(async () => sampleProject) } as unknown as GetProjectDetailUseCase;
    const uc = new QuotationUseCases(makeInMemoryRepo(), makeClientsRepo(), makeLeadsRepo(), getProjects, getDetail);

    const otherSales: SalesActor = { emp_id: 99, is_admin: false, is_sales: true };

    await expect(uc.listProjectsForLead(101, salesActor)).resolves.toEqual([]);
    await expect(uc.createForLead(101, validPayload, otherSales)).rejects.toThrow(ForbiddenSalesError);

    const q = await uc.createForLead(101, validPayload, salesActor);
    expect(q.lead_id).toBe(101);
    expect(q.client_id).toBeNull();
    await expect(uc.listForLead(101, {}, salesActor)).resolves.toHaveLength(1);
    await expect(uc.createForLead(102, validPayload, salesActor)).rejects.toThrow(ConflictSalesError);
  });
});
