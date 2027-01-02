import sharp from 'sharp';
import { GetProjectDetailUseCase, GetProjectsUseCase, ProjectEntity } from '../../../projects/public-api';
import { sanitizeQuotationHtml } from '../../domain/services/quotation-html.service';
import {
  QUOTATION_STATUSES,
  Quotation,
  QuotationPreparedByDefaults,
  QuotationProjectOption,
  QuotationStatus,
  QuotationSummary,
} from '../../domain/entities/quotation';
import {
  ConflictSalesError,
  FieldError,
  FieldValidationError,
  ForbiddenSalesError,
  NotFoundSalesError,
} from '../../domain/errors/sales.errors';
import { SalesActor } from '../ports/sales-access-policy.port';
import { assertCanViewLead } from './lead-guards';
import { SalesClientRepositoryPort } from '../ports/sales-client.repository.port';
import { LeadDetail, SalesLeadRepositoryPort } from '../ports/sales-lead.repository.port';
import {
  QuotationItemInput,
  QuotationRepositoryPort,
  UpsertQuotationInput,
} from '../ports/quotation.repository.port';

export interface RawQuotationItemInput {
  sr_no?: unknown;
  service_name?: unknown;
  description?: unknown;
  key_features?: unknown;
  unit?: unknown;
  amount?: unknown;
  amount_note?: unknown;
  sort_order?: unknown;
}

export interface RawQuotationInput {
  quotation_date?: unknown;
  valid_until?: unknown;
  template_id?: unknown;
  service_type?: unknown;
  project_id?: unknown;
  client_id?: unknown;
  company_id?: unknown;
  lead_id?: unknown;
  contact_person?: unknown;
  kind_attn_client_name?: unknown;
  kind_attn_company_name?: unknown;
  kind_attn_location?: unknown;
  prepared_by_name?: unknown;
  prepared_by_date?: unknown;
  prepared_by_email?: unknown;
  prepared_by_phone?: unknown;
  title?: unknown;
  about_us?: unknown;
  major_services?: unknown;
  system_overview?: unknown;
  key_highlights?: unknown;
  objective?: unknown;
  terms_and_conditions?: unknown;
  signature_block?: unknown;
  cover_photo?: unknown;
  about_photo?: unknown;
  logo_photo?: unknown;
  gst_percent?: unknown;
  items?: RawQuotationItemInput[];
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_DATA_URI_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;

const sanitizeRichField = (v: string | null): string | null => {
  if (v === null) return null;
  if (/<\/?[a-z][\s\S]*>/i.test(v)) {
    const cleaned = sanitizeQuotationHtml(v).trim();
    return cleaned === '' ? null : cleaned;
  }
  return v;
};

async function sanitizePhotoField(
  raw: unknown,
  field: string,
  errors: FieldError[],
): Promise<string | null> {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (s === '') return null;
  if (s === 'none') return 'none';

  const match = s.match(PHOTO_DATA_URI_REGEX);
  if (!match) {
    errors.push({
      field,
      message: 'Photo must be a valid JPG, PNG, or WebP image.',
    });
    return null;
  }

  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_PHOTO_BYTES) {
    errors.push({
      field,
      message: 'Photo size must be 5 MB or less.',
    });
    return null;
  }

  try {
    const meta = await sharp(buf).metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) {
      errors.push({
        field,
        message: 'Photo must be a valid JPG, PNG, or WebP image.',
      });
      return null;
    }
    let outBuf: Buffer;
    let outMime: string;
    if (meta.format === 'png') {
      outBuf = await sharp(buf).rotate().png({ compressionLevel: 9 }).toBuffer();
      outMime = 'image/png';
    } else if (meta.format === 'webp') {
      outBuf = await sharp(buf).rotate().webp({ quality: 90 }).toBuffer();
      outMime = 'image/webp';
    } else {
      outBuf = await sharp(buf).rotate().jpeg({ quality: 90 }).toBuffer();
      outMime = 'image/jpeg';
    }
    return `data:${outMime};base64,${outBuf.toString('base64')}`;
  } catch {
    errors.push({
      field,
      message: 'Photo could not be processed. Please upload a valid JPG, PNG, or WebP image.',
    });
    return null;
  }
}

const textOrNull = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v);
  return s.trim() === '' ? null : s;
};

const trimOrNull = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

const intOrNull = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const isIsoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s);

function toSafeProjectOption(p: ProjectEntity): QuotationProjectOption {
  return {
    project_id: p.project_id,
    project_no: p.project_no,
    project_name: p.project_name,
    description: p.description ?? null,
    category: p.category,
    other_category: p.other_category ?? null,
    project_type: p.project_type,
    client_name: p.client_name ?? null,
    start_date: p.start_date,
    deadline: p.deadline,
    tech_frontend: p.tech_frontend ?? null,
    tech_backend: p.tech_backend ?? null,
    tech_cloud: p.tech_cloud ?? null,
    tech_database: p.tech_database ?? null,
  };
}

export class QuotationUseCases {
  constructor(
    private readonly repo: QuotationRepositoryPort,
    private readonly clients: SalesClientRepositoryPort,
    private readonly leads: SalesLeadRepositoryPort,
    private readonly getProjectsUseCase: GetProjectsUseCase,
    private readonly getProjectDetailUseCase: GetProjectDetailUseCase,
  ) {}

  private async assertClientAccess(clientId: number, _actor: SalesActor) {
    if (!Number.isInteger(clientId) || clientId <= 0) {
      throw new FieldValidationError([{ field: 'client_id', message: 'Valid client_id is required' }]);
    }
    const client = await this.clients.getClient(clientId);
    if (!client) {
      throw new NotFoundSalesError(`Client ${clientId} not found`, 'CLIENT_NOT_FOUND');
    }
    return client;
  }

  private async assertLeadAccess(
    leadId: number,
    actor: SalesActor,
    requireWrite: boolean,
  ): Promise<LeadDetail> {
    if (!Number.isInteger(leadId) || leadId <= 0) {
      throw new FieldValidationError([{ field: 'lead_id', message: 'Valid lead_id is required' }]);
    }
    const lead = await this.leads.getDetail(leadId, new Date());
    if (!lead) {
      throw new NotFoundSalesError(`Lead ${leadId} not found`, 'LEAD_NOT_FOUND');
    }
    if (!requireWrite) {
      await assertCanViewLead({ lead_id: leadId, lead_by_id: lead.lead_by?.emp_id ?? null }, actor, this.leads);
    }
    if (requireWrite) {
      if (!actor.is_admin && lead.lead_by?.emp_id !== actor.emp_id) {
        throw new ForbiddenSalesError('Only the Lead By user or the Admin can manage quotations for this lead.');
      }
      if (lead.status === 'Converted') {
        throw new ConflictSalesError(
          'This lead is converted to a client. Manage its quotations from the client page.',
        );
      }
    }
    return lead;
  }

  private async assertQuotationBelongsToClient(clientId: number, quotationId: number): Promise<Quotation> {
    const q = await this.repo.findById(quotationId);
    if (!q) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);
    if (q.client_id !== clientId) {
      throw new ForbiddenSalesError('This quotation does not belong to the selected client.');
    }
    return q;
  }

  private async assertQuotationBelongsToLead(leadId: number, quotationId: number): Promise<Quotation> {
    const q = await this.repo.findById(quotationId);
    if (!q) throw new NotFoundSalesError(`Quotation ${quotationId} not found`);
    if (q.lead_id !== leadId) {
      throw new ForbiddenSalesError('This quotation does not belong to the selected lead.');
    }
    return q;
  }

  private async assertProjectBelongsToClient(
    projectId: number | null | undefined,
    clientId: number | null,
    actor: SalesActor,
  ): Promise<void> {
    if (!projectId) return;
    if (!clientId) {
      throw new ForbiddenSalesError('No projects are linked to this lead.');
    }
    const project = await this.getProjectDetailUseCase.execute(projectId, actor.emp_id, actor.is_admin);
    if (!project) {
      throw new NotFoundSalesError(`Project ${projectId} not found`);
    }
    if (project.client_id !== clientId) {
      throw new ForbiddenSalesError('Selected project does not belong to this client.');
    }
  }

  private parseStatusFilter(raw?: string): QuotationStatus | undefined {
    if (!raw || raw.trim() === '') return undefined;
    const normalized = raw.trim().toLowerCase() as QuotationStatus;
    if (!QUOTATION_STATUSES.includes(normalized)) {
      throw new FieldValidationError([
        { field: 'status', message: `Invalid status "${raw}"` },
      ]);
    }
    return normalized;
  }

  async list(
    clientId: number,
    params: { search?: string; status?: string },
    actor: SalesActor,
  ): Promise<QuotationSummary[]> {
    await this.assertClientAccess(clientId, actor);
    return this.repo.list({
      clientId,
      search: params.search?.trim() || undefined,
      status: this.parseStatusFilter(params.status),
    });
  }

  async listForLead(
    leadId: number,
    params: { search?: string; status?: string },
    actor: SalesActor,
  ): Promise<QuotationSummary[]> {
    await this.assertLeadAccess(leadId, actor, false);
    return this.repo.list({
      leadId,
      search: params.search?.trim() || undefined,
      status: this.parseStatusFilter(params.status),
    });
  }

  async get(clientId: number, id: number, actor: SalesActor): Promise<Quotation> {
    await this.assertClientAccess(clientId, actor);
    return this.assertQuotationBelongsToClient(clientId, id);
  }

  async getForLead(leadId: number, id: number, actor: SalesActor): Promise<Quotation> {
    await this.assertLeadAccess(leadId, actor, false);
    return this.assertQuotationBelongsToLead(leadId, id);
  }

  private async buildDefaults(empId: number): Promise<QuotationPreparedByDefaults> {
    const found = await this.repo.getPreparedByDefaults(empId);
    const today = new Date().toISOString().slice(0, 10);
    if (found) return found;
    return {
      emp_id: empId,
      name: 'Sales User',
      date: today,
      email: null,
      phone: null,
    };
  }

  async getDefaults(clientId: number, actor: SalesActor): Promise<QuotationPreparedByDefaults> {
    await this.assertClientAccess(clientId, actor);
    return this.buildDefaults(actor.emp_id);
  }

  async getDefaultsForLead(leadId: number, actor: SalesActor): Promise<QuotationPreparedByDefaults> {
    await this.assertLeadAccess(leadId, actor, false);
    return this.buildDefaults(actor.emp_id);
  }

  async listProjects(
    clientId: number,
    actor: SalesActor,
    search?: string,
  ): Promise<QuotationProjectOption[]> {
    await this.assertClientAccess(clientId, actor);
    const projects = await this.getProjectsUseCase.execute({
      employee_id: actor.emp_id,
      is_admin: actor.is_admin,
      client_id: clientId,
      search: search?.trim() || undefined,
    });
    return projects.map(toSafeProjectOption);
  }

  async listProjectsForLead(
    leadId: number,
    actor: SalesActor,
    search?: string,
  ): Promise<QuotationProjectOption[]> {
    const lead = await this.assertLeadAccess(leadId, actor, false);
    if (!lead.client_id) return [];
    const projects = await this.getProjectsUseCase.execute({
      employee_id: actor.emp_id,
      is_admin: actor.is_admin,
      client_id: lead.client_id,
      search: search?.trim() || undefined,
    });
    return projects.map(toSafeProjectOption);
  }

  async getProjectOverview(
    clientId: number,
    projectId: number,
    actor: SalesActor,
  ): Promise<QuotationProjectOption> {
    await this.assertClientAccess(clientId, actor);
    const project = await this.getProjectDetailUseCase.execute(
      projectId,
      actor.emp_id,
      actor.is_admin,
    );
    if (!project) {
      throw new NotFoundSalesError(`Project ${projectId} not found`);
    }
    if (project.client_id !== clientId) {
      throw new ForbiddenSalesError('Selected project does not belong to this client.');
    }
    return toSafeProjectOption(project);
  }

  async getProjectOverviewForLead(
    leadId: number,
    projectId: number,
    actor: SalesActor,
  ): Promise<QuotationProjectOption> {
    const lead = await this.assertLeadAccess(leadId, actor, false);
    if (!lead.client_id) {
      throw new ForbiddenSalesError('No projects are linked to this lead.');
    }
    const project = await this.getProjectDetailUseCase.execute(
      projectId,
      actor.emp_id,
      actor.is_admin,
    );
    if (!project) {
      throw new NotFoundSalesError(`Project ${projectId} not found`);
    }
    if (project.client_id !== lead.client_id) {
      throw new ForbiddenSalesError('Selected project does not belong to this lead.');
    }
    return toSafeProjectOption(project);
  }

  async create(clientId: number, raw: RawQuotationInput, actor: SalesActor): Promise<Quotation> {
    const client = await this.assertClientAccess(clientId, actor);
    const input = await this.validate(raw, { clientId, leadId: null }, client.company.company_id);
    await this.assertProjectBelongsToClient(input.project_id, clientId, actor);
    return this.repo.create(input, actor.emp_id);
  }

  async createForLead(leadId: number, raw: RawQuotationInput, actor: SalesActor): Promise<Quotation> {
    const lead = await this.assertLeadAccess(leadId, actor, true);
    const input = await this.validate(raw, { clientId: null, leadId }, lead.company.company_id);
    await this.assertProjectBelongsToClient(input.project_id, lead.client_id, actor);
    return this.repo.create(input, actor.emp_id);
  }

  async updateDraft(
    clientId: number,
    id: number,
    raw: RawQuotationInput,
    actor: SalesActor,
  ): Promise<Quotation> {
    const client = await this.assertClientAccess(clientId, actor);
    const existing = await this.assertQuotationBelongsToClient(clientId, id);
    if (existing.status !== 'draft') {
      throw new ConflictSalesError(
        'This quotation is locked because it has already been sent. Use Revise to create a new revision.',
      );
    }
    const input = await this.validate(raw, { clientId, leadId: existing.lead_id }, client.company.company_id);
    await this.assertProjectBelongsToClient(input.project_id, clientId, actor);
    return this.repo.updateDraft(id, input, actor.emp_id);
  }

  async updateDraftForLead(
    leadId: number,
    id: number,
    raw: RawQuotationInput,
    actor: SalesActor,
  ): Promise<Quotation> {
    const lead = await this.assertLeadAccess(leadId, actor, true);
    const existing = await this.assertQuotationBelongsToLead(leadId, id);
    if (existing.status !== 'draft') {
      throw new ConflictSalesError(
        'This quotation is locked because it has already been sent. Use Revise to create a new revision.',
      );
    }
    const input = await this.validate(raw, { clientId: existing.client_id, leadId }, lead.company.company_id);
    await this.assertProjectBelongsToClient(input.project_id, lead.client_id, actor);
    return this.repo.updateDraft(id, input, actor.emp_id);
  }

  private async applyStatusTransition(
    existing: Quotation,
    rawStatus: string,
    actorEmpId: number,
  ): Promise<Quotation> {
    const next = String(rawStatus ?? '').trim().toLowerCase() as QuotationStatus;
    if (!QUOTATION_STATUSES.includes(next)) {
      throw new FieldValidationError([{ field: 'status', message: 'Invalid quotation status' }]);
    }

    if (existing.status === next) return existing;

    if (next === 'draft') {
      throw new ConflictSalesError('Locked quotations cannot be moved back to draft. Use Revise instead.');
    }

    if (existing.status === 'draft' && next !== 'sent') {
      throw new ConflictSalesError('A draft quotation must be marked as Sent before it can be Accepted or Rejected.');
    }

    if ((existing.status === 'accepted' || existing.status === 'rejected') && next === 'sent') {
      throw new ConflictSalesError(`A ${existing.status} quotation cannot be moved back to Sent.`);
    }

    return this.repo.updateStatus(existing.quotation_id, next, actorEmpId);
  }

  async setStatus(
    clientId: number,
    id: number,
    rawStatus: string,
    actor: SalesActor,
  ): Promise<Quotation> {
    await this.assertClientAccess(clientId, actor);
    const existing = await this.assertQuotationBelongsToClient(clientId, id);
    return this.applyStatusTransition(existing, rawStatus, actor.emp_id);
  }

  async setStatusForLead(
    leadId: number,
    id: number,
    rawStatus: string,
    actor: SalesActor,
  ): Promise<Quotation> {
    await this.assertLeadAccess(leadId, actor, true);
    const existing = await this.assertQuotationBelongsToLead(leadId, id);
    return this.applyStatusTransition(existing, rawStatus, actor.emp_id);
  }

  async revise(clientId: number, id: number, actor: SalesActor): Promise<Quotation> {
    await this.assertClientAccess(clientId, actor);
    const existing = await this.assertQuotationBelongsToClient(clientId, id);
    if (existing.status === 'draft') {
      throw new ConflictSalesError('Draft quotations can be edited directly without creating a new revision.');
    }
    return this.repo.revise(id, actor.emp_id);
  }

  async reviseForLead(leadId: number, id: number, actor: SalesActor): Promise<Quotation> {
    await this.assertLeadAccess(leadId, actor, true);
    const existing = await this.assertQuotationBelongsToLead(leadId, id);
    if (existing.status === 'draft') {
      throw new ConflictSalesError('Draft quotations can be edited directly without creating a new revision.');
    }
    return this.repo.revise(id, actor.emp_id);
  }

  async remove(clientId: number, id: number, actor: SalesActor): Promise<void> {
    await this.assertClientAccess(clientId, actor);
    const existing = await this.assertQuotationBelongsToClient(clientId, id);
    if (existing.status !== 'draft') {
      throw new ConflictSalesError('Only draft quotations can be deleted.');
    }
    await this.repo.softDelete(id, actor.emp_id);
  }

  async removeForLead(leadId: number, id: number, actor: SalesActor): Promise<void> {
    await this.assertLeadAccess(leadId, actor, true);
    const existing = await this.assertQuotationBelongsToLead(leadId, id);
    if (existing.status !== 'draft') {
      throw new ConflictSalesError('Only draft quotations can be deleted.');
    }
    await this.repo.softDelete(id, actor.emp_id);
  }

  private async validate(
    raw: RawQuotationInput,
    owner: { clientId: number | null; leadId: number | null },
    companyId: number,
  ): Promise<UpsertQuotationInput> {
    const errors: FieldError[] = [];
    if (!owner.clientId && !owner.leadId) {
      errors.push({ field: 'client_id', message: 'A quotation must belong to either a client or a lead' });
    }
    const today = new Date().toISOString().slice(0, 10);

    const quotationDate = trimOrNull(raw.quotation_date) ?? today;
    if (!isIsoDate(quotationDate)) {
      errors.push({ field: 'quotation_date', message: 'Quotation date must be YYYY-MM-DD' });
    }

    const validUntil = trimOrNull(raw.valid_until);
    if (validUntil && (!isIsoDate(validUntil) || Number.isNaN(Date.parse(validUntil)))) {
      errors.push({ field: 'valid_until', message: 'Valid until must be YYYY-MM-DD' });
    } else if (validUntil && validUntil < quotationDate) {
      errors.push({ field: 'valid_until', message: 'Valid until cannot be before the quotation date' });
    }

    const preparedByDate = trimOrNull(raw.prepared_by_date) ?? quotationDate;
    if (!isIsoDate(preparedByDate)) {
      errors.push({ field: 'prepared_by_date', message: 'Prepared by date must be YYYY-MM-DD' });
    }

    const kindAttnCompanyName = trimOrNull(raw.kind_attn_company_name);
    if (!kindAttnCompanyName) {
      errors.push({ field: 'kind_attn_company_name', message: 'Company name is required' });
    }

    const serviceType = trimOrNull(raw.service_type);
    if (!serviceType) {
      errors.push({ field: 'service_type', message: 'Service type is required' });
    }

    const preparedByName = trimOrNull(raw.prepared_by_name);
    if (!preparedByName) {
      errors.push({ field: 'prepared_by_name', message: 'Prepared by name is required' });
    }

    const title = trimOrNull(raw.title);
    if (!title) {
      errors.push({ field: 'title', message: 'Quotation title is required' });
    }

    const aboutUs = textOrNull(raw.about_us);
    if (!aboutUs) {
      errors.push({ field: 'about_us', message: 'About Us is required' });
    }

    const majorServices = textOrNull(raw.major_services);
    if (!majorServices) {
      errors.push({ field: 'major_services', message: 'Our Major Services is required' });
    }

    let gstPercent = 0;
    if (raw.gst_percent !== undefined && raw.gst_percent !== null && raw.gst_percent !== '') {
      const n = Number(raw.gst_percent);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        errors.push({ field: 'gst_percent', message: 'GST percentage must be between 0 and 100' });
      } else {
        gstPercent = Math.round(n * 100) / 100;
      }
    }

    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    const items: QuotationItemInput[] = [];
    rawItems.forEach((it, idx) => {
      const serviceName = trimOrNull(it.service_name);
      if (!serviceName) {
        errors.push({ field: `items.${idx}.service_name`, message: `Item #${idx + 1} service name is required` });
      }
      let amount: number | null = null;
      if (it.amount !== undefined && it.amount !== null && it.amount !== '') {
        const num = Number(it.amount);
        if (!Number.isFinite(num) || num < 0) {
          errors.push({ field: `items.${idx}.amount`, message: `Item #${idx + 1} amount must be a valid non-negative number` });
        } else {
          amount = Math.round(num * 100) / 100;
        }
      }
      items.push({
        sr_no: Number.isInteger(Number(it.sr_no)) && Number(it.sr_no) > 0 ? Number(it.sr_no) : idx + 1,
        service_name: serviceName ?? '',
        description: sanitizeRichField(textOrNull(it.description)),
        key_features: sanitizeRichField(textOrNull(it.key_features)),
        unit: trimOrNull(it.unit),
        amount,
        amount_note: trimOrNull(it.amount_note),
        sort_order: Number.isInteger(Number(it.sort_order)) ? Number(it.sort_order) : idx + 1,
      });
    });

    const [coverPhoto, aboutPhoto, logoPhoto] = await Promise.all([
      sanitizePhotoField(raw.cover_photo, 'cover_photo', errors),
      sanitizePhotoField(raw.about_photo, 'about_photo', errors),
      sanitizePhotoField(raw.logo_photo, 'logo_photo', errors),
    ]);

    if (errors.length > 0) throw new FieldValidationError(errors);

    return {
      quotation_date: quotationDate,
      valid_until: validUntil,
      template_id: intOrNull(raw.template_id),
      service_type: serviceType!,
      project_id: intOrNull(raw.project_id),
      client_id: owner.clientId,
      lead_id: owner.leadId,
      company_id: intOrNull(raw.company_id) ?? companyId,
      contact_person: trimOrNull(raw.contact_person),
      kind_attn_client_name: trimOrNull(raw.kind_attn_client_name),
      kind_attn_company_name: kindAttnCompanyName!,
      kind_attn_location: trimOrNull(raw.kind_attn_location),
      prepared_by_name: preparedByName!,
      prepared_by_date: preparedByDate,
      prepared_by_email: trimOrNull(raw.prepared_by_email),
      prepared_by_phone: trimOrNull(raw.prepared_by_phone),
      title: title!,
      about_us: sanitizeRichField(aboutUs!) ?? aboutUs!,
      major_services: sanitizeRichField(majorServices!) ?? majorServices!,
      system_overview: sanitizeRichField(textOrNull(raw.system_overview)),
      key_highlights: sanitizeRichField(textOrNull(raw.key_highlights)),
      objective: sanitizeRichField(textOrNull(raw.objective)),
      terms_and_conditions: sanitizeRichField(textOrNull(raw.terms_and_conditions)),
      signature_block: sanitizeRichField(textOrNull(raw.signature_block)),
      cover_photo: coverPhoto,
      about_photo: aboutPhoto,
      logo_photo: logoPhoto,
      gst_percent: gstPercent,
      items,
    };
  }
}
