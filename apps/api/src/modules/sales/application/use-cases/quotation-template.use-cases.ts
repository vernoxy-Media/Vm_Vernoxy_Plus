import { SalesActor } from '../ports/sales-access-policy.port';
import {
  QuotationTemplateInput,
  QuotationTemplateItemInput,
  QuotationTemplateRepositoryPort,
} from '../ports/quotation-template.repository.port';
import {
  DEFAULT_ABOUT_US,
  DEFAULT_MAJOR_SERVICES,
  DEFAULT_SIGNATURE_BLOCK,
  DEFAULT_TERMS_AND_CONDITIONS,
  QuotationTemplate,
  QuotationTemplateSummary,
} from '../../domain/entities/quotation-template';
import { FieldError, FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';

export interface RawTemplateItemInput {
  sr_no?: unknown;
  service_name?: unknown;
  description?: unknown;
  key_features?: unknown;
  unit?: unknown;
  amount?: unknown;
  amount_note?: unknown;
  sort_order?: unknown;
}

export interface RawTemplateInput {
  name?: unknown;
  service_type?: unknown;
  title?: unknown;
  about_us?: unknown;
  major_services?: unknown;
  system_overview?: unknown;
  key_highlights?: unknown;
  objective?: unknown;
  terms_and_conditions?: unknown;
  signature_block?: unknown;
  is_active?: unknown;
  items?: RawTemplateItemInput[];
}

const textOrNull = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v);
  return s.trim() === '' ? null : s;
};

/** Quotation Template Master: admins manage templates, other sales users can only view. */
export class QuotationTemplateUseCases {
  constructor(private readonly repo: QuotationTemplateRepositoryPort) {}

  defaults() {
    return {
      about_us: DEFAULT_ABOUT_US,
      major_services: DEFAULT_MAJOR_SERVICES,
      terms_and_conditions: DEFAULT_TERMS_AND_CONDITIONS,
      signature_block: DEFAULT_SIGNATURE_BLOCK,
    };
  }

  list(params: { q?: string; is_active?: boolean }): Promise<QuotationTemplateSummary[]> {
    return this.repo.list({
      q: params.q?.trim() || undefined,
      is_active: params.is_active,
    });
  }

  async get(templateId: number): Promise<QuotationTemplate> {
    const t = await this.repo.get(templateId);
    if (!t) throw new NotFoundSalesError('Quotation template not found.', 'QUOTATION_TEMPLATE_NOT_FOUND', 'id');
    return t;
  }

  async create(raw: RawTemplateInput, actor: SalesActor): Promise<QuotationTemplate> {
    this.requireAdmin(actor);
    const input = this.validate(raw);
    return this.repo.create(input, actor.emp_id);
  }

  async update(templateId: number, raw: RawTemplateInput, actor: SalesActor): Promise<QuotationTemplate> {
    this.requireAdmin(actor);
    const input = this.validate(raw);
    const updated = await this.repo.update(templateId, input, actor.emp_id);
    if (!updated) throw new NotFoundSalesError('Quotation template not found.', 'QUOTATION_TEMPLATE_NOT_FOUND', 'id');
    return updated;
  }

  async duplicate(templateId: number, actor: SalesActor): Promise<QuotationTemplate> {
    this.requireAdmin(actor);
    const copy = await this.repo.duplicate(templateId, actor.emp_id);
    if (!copy) throw new NotFoundSalesError('Quotation template not found.', 'QUOTATION_TEMPLATE_NOT_FOUND', 'id');
    return copy;
  }

  async setActive(templateId: number, isActive: boolean, actor: SalesActor): Promise<QuotationTemplate> {
    this.requireAdmin(actor);
    const updated = await this.repo.setActive(templateId, isActive, actor.emp_id);
    if (!updated) throw new NotFoundSalesError('Quotation template not found.', 'QUOTATION_TEMPLATE_NOT_FOUND', 'id');
    return updated;
  }

  async remove(templateId: number, actor: SalesActor): Promise<void> {
    this.requireAdmin(actor);
    const ok = await this.repo.softDelete(templateId, actor.emp_id);
    if (!ok) throw new NotFoundSalesError('Quotation template not found.', 'QUOTATION_TEMPLATE_NOT_FOUND', 'id');
  }

  private requireAdmin(actor: SalesActor) {
    if (!actor.is_admin) {
      throw new ForbiddenSalesError('Only administrators can create, edit, or delete quotation templates.');
    }
  }

  private validate(raw: RawTemplateInput): QuotationTemplateInput {
    const errors: FieldError[] = [];
    const name = (typeof raw.name === 'string' ? raw.name.trim() : '');
    const serviceType = (typeof raw.service_type === 'string' ? raw.service_type.trim() : '');
    const title = (typeof raw.title === 'string' ? raw.title.trim() : '');
    const aboutUs = typeof raw.about_us === 'string' && raw.about_us.trim() !== '' ? raw.about_us : DEFAULT_ABOUT_US;
    const majorServices =
      typeof raw.major_services === 'string' && raw.major_services.trim() !== '' ? raw.major_services : DEFAULT_MAJOR_SERVICES;
    const termsAndConditions =
      typeof raw.terms_and_conditions === 'string' && raw.terms_and_conditions.trim() !== ''
        ? raw.terms_and_conditions
        : DEFAULT_TERMS_AND_CONDITIONS;
    const signatureBlock =
      typeof raw.signature_block === 'string' && raw.signature_block.trim() !== ''
        ? raw.signature_block
        : DEFAULT_SIGNATURE_BLOCK;

    if (!name) errors.push({ field: 'name', message: 'Template name is required.' });
    else if (name.length > 200) errors.push({ field: 'name', message: 'Keep template name under 200 characters.' });

    if (!serviceType) errors.push({ field: 'service_type', message: 'Service type is required.' });
    else if (serviceType.length > 150) errors.push({ field: 'service_type', message: 'Keep service type under 150 characters.' });

    if (!title) errors.push({ field: 'title', message: 'Quotation title is required.' });
    else if (title.length > 250) errors.push({ field: 'title', message: 'Keep quotation title under 250 characters.' });

    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    const items: QuotationTemplateItemInput[] = rawItems.map((it, idx) => {
      const serviceName = typeof it.service_name === 'string' ? it.service_name.trim() : '';
      if (!serviceName) {
        errors.push({ field: `items.${idx}.service_name`, message: `Item ${idx + 1}: Service name is required.` });
      } else if (serviceName.length > 200) {
        errors.push({ field: `items.${idx}.service_name`, message: `Item ${idx + 1}: Keep service name under 200 characters.` });
      }

      let amount: number | null = null;
      if (it.amount !== undefined && it.amount !== null && it.amount !== '') {
        const n = Number(it.amount);
        if (!Number.isFinite(n) || n < 0) {
          errors.push({ field: `items.${idx}.amount`, message: `Item ${idx + 1}: Amount must be 0 or more.` });
        } else {
          amount = n;
        }
      }

      const srNo = Number.isInteger(Number(it.sr_no)) && Number(it.sr_no) > 0 ? Number(it.sr_no) : idx + 1;
      const sortOrder = Number.isInteger(Number(it.sort_order)) && Number(it.sort_order) >= 0 ? Number(it.sort_order) : idx + 1;

      return {
        sr_no: srNo,
        service_name: serviceName,
        description: textOrNull(it.description),
        key_features: textOrNull(it.key_features),
        unit: textOrNull(it.unit)?.trim() ?? null,
        amount,
        amount_note: textOrNull(it.amount_note)?.trim() ?? null,
        sort_order: sortOrder,
      };
    });

    if (errors.length > 0) throw new FieldValidationError(errors);

    return {
      name,
      service_type: serviceType,
      title,
      about_us: aboutUs,
      major_services: majorServices,
      system_overview: textOrNull(raw.system_overview),
      key_highlights: textOrNull(raw.key_highlights),
      objective: textOrNull(raw.objective),
      terms_and_conditions: termsAndConditions,
      signature_block: signatureBlock,
      is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
      items,
    };
  }
}
