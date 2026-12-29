import { QuotationTemplate, QuotationTemplateSummary } from '../../domain/entities/quotation-template';

export interface QuotationTemplateItemInput {
  sr_no: number;
  service_name: string;
  description: string | null;
  key_features: string | null;
  unit: string | null;
  amount: number | null;
  amount_note: string | null;
  sort_order: number;
}

export interface QuotationTemplateInput {
  name: string;
  service_type: string;
  title: string;
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  is_active: boolean;
  items: QuotationTemplateItemInput[];
}

export interface QuotationTemplateRepositoryPort {
  list(params: { q?: string; is_active?: boolean }): Promise<QuotationTemplateSummary[]>;
  get(templateId: number): Promise<QuotationTemplate | null>;
  create(input: QuotationTemplateInput, actorEmpId: number): Promise<QuotationTemplate>;
  update(templateId: number, input: QuotationTemplateInput, actorEmpId: number): Promise<QuotationTemplate | null>;
  duplicate(templateId: number, actorEmpId: number): Promise<QuotationTemplate | null>;
  setActive(templateId: number, isActive: boolean, actorEmpId: number): Promise<QuotationTemplate | null>;
  softDelete(templateId: number, actorEmpId: number): Promise<boolean>;
}

export const QUOTATION_TEMPLATE_REPOSITORY_PORT_TOKEN = Symbol('QuotationTemplateRepositoryPort');
