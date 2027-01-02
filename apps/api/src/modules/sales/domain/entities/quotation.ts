export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export const QUOTATION_STATUSES: QuotationStatus[] = ['draft', 'sent', 'accepted', 'rejected'];

export interface QuotationItem {
  item_id: number;
  quotation_id: number;
  sr_no: number;
  service_name: string;
  description: string | null;
  key_features: string | null;
  unit: string | null;
  amount: number | null;
  amount_note: string | null;
  sort_order: number;
}

export interface QuotationRevisionSummary {
  quotation_id: number;
  offer_number: string;
  revision: number;
  status: QuotationStatus;
  quotation_date: string;
  created_at: Date;
}

export interface QuotationSummary {
  quotation_id: number;
  offer_number: string;
  offer_sequence_month: string;
  offer_sequence_no: number;
  revision: number;
  root_quotation_id: number | null;
  parent_quotation_id: number | null;
  quotation_date: string;
  /** The last day the offer can be accepted. null: the quotation names no such day. */
  valid_until: string | null;
  status: QuotationStatus;
  template_id: number | null;
  service_type: string;
  project_id: number | null;
  client_id: number | null;
  lead_id: number | null;
  company_id: number | null;
  kind_attn_client_name: string | null;
  kind_attn_company_name: string;
  kind_attn_location: string | null;
  prepared_by_name: string;
  title: string;
  gst_percent: number;
  item_count: number;
  numeric_total: number;
  created_at: Date;
  updated_at: Date | null;
}

export interface Quotation extends QuotationSummary {
  contact_person: string | null;
  prepared_by_emp_id: number | null;
  prepared_by_date: string;
  prepared_by_email: string | null;
  prepared_by_phone: string | null;
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  cover_photo?: string | null;
  about_photo?: string | null;
  logo_photo?: string | null;
  items: QuotationItem[];
  revisions: QuotationRevisionSummary[];
}

/** Safe project projection for Quotation Project Overview (never includes credentials, revenue, expenses, or team data). */
export interface QuotationProjectOption {
  project_id: number;
  project_no: string;
  project_name: string;
  description: string | null;
  category: string;
  other_category: string | null;
  project_type: string;
  client_name: string | null;
  start_date: string;
  deadline: string;
  tech_frontend: string | null;
  tech_backend: string | null;
  tech_cloud: string | null;
  tech_database: string | null;
}

export interface QuotationPreparedByDefaults {
  emp_id: number;
  name: string;
  date: string;
  email: string | null;
  phone: string | null;
}

function cleanOfferSegment(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/\//g, '-').replace(/\s+/g, ' ');
  return cleaned || fallback;
}

export function computeOfferMonth(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(`${dateInput.slice(0, 10)}T00:00:00Z`) : dateInput;
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const mm = String(safe.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(safe.getUTCFullYear()).slice(-2);
  return `${mm}${yy}`;
}

export function formatOfferNumber(params: {
  company: string;
  service: string;
  mmyy: string;
  sequenceNo: number;
  revision: number;
}): string {
  const company = cleanOfferSegment(params.company, 'Company');
  const service = cleanOfferSegment(params.service, 'Service');
  const seq = String(params.sequenceNo).padStart(3, '0');
  const rev = String(params.revision).padStart(2, '0');
  return `Vernoxy Media/${company}/${service}/${params.mmyy}/${seq}/${rev}`;
}
