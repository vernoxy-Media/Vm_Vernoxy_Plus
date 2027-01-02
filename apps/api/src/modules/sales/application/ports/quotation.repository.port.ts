import {
  Quotation,
  QuotationPreparedByDefaults,
  QuotationStatus,
  QuotationSummary,
} from '../../domain/entities/quotation';

export interface QuotationItemInput {
  sr_no: number;
  service_name: string;
  description?: string | null;
  key_features?: string | null;
  unit?: string | null;
  amount?: number | null;
  amount_note?: string | null;
  sort_order: number;
}

export interface UpsertQuotationInput {
  quotation_date: string;
  /** The last day the offer can be accepted, YYYY-MM-DD. */
  valid_until?: string | null;
  template_id?: number | null;
  service_type: string;
  project_id?: number | null;
  client_id?: number | null;
  lead_id?: number | null;
  company_id?: number | null;
  contact_person?: string | null;
  kind_attn_client_name?: string | null;
  kind_attn_company_name: string;
  kind_attn_location?: string | null;
  prepared_by_name: string;
  prepared_by_date: string;
  prepared_by_email?: string | null;
  prepared_by_phone?: string | null;
  title: string;
  about_us: string;
  major_services: string;
  system_overview?: string | null;
  key_highlights?: string | null;
  objective?: string | null;
  terms_and_conditions?: string | null;
  signature_block?: string | null;
  cover_photo?: string | null;
  about_photo?: string | null;
  logo_photo?: string | null;
  gst_percent?: number;
  items: QuotationItemInput[];
}

export interface ListQuotationsFilter {
  clientId?: number;
  leadId?: number;
  search?: string;
  status?: QuotationStatus;
}

export interface QuotationRepositoryPort {
  list(filter: ListQuotationsFilter): Promise<QuotationSummary[]>;
  findById(quotationId: number): Promise<Quotation | null>;
  getPreparedByDefaults(empId: number): Promise<QuotationPreparedByDefaults | null>;
  create(input: UpsertQuotationInput, actorEmpId: number): Promise<Quotation>;
  updateDraft(quotationId: number, input: UpsertQuotationInput, actorEmpId: number): Promise<Quotation>;
  updateStatus(quotationId: number, status: QuotationStatus, actorEmpId: number): Promise<Quotation>;
  revise(quotationId: number, actorEmpId: number): Promise<Quotation>;
  softDelete(quotationId: number, actorEmpId: number): Promise<void>;
}

export const QUOTATION_REPOSITORY_PORT_TOKEN = Symbol('QuotationRepositoryPort');
