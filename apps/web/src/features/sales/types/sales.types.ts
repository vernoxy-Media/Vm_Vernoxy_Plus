import type {
  CreateSalesCompanyBodyDto,
  UpdateSalesCompanyBodyDto,
  ContactBodyDto,
  ConvertToLeadBodyDto,
  ConvertToClientBodyDto,
  ReverseConversionBodyDto,
  ChangeLeadByBodyDto,
  QualifyBodyDto,
  HoldBodyDto,
  LostBodyDto,
  QuickLogBodyDto,
  ConversationBodyDto,
  NoteBodyDto,
  ScheduleFollowUpBodyDto,
  ScheduleOnLeadBodyDto,
  EditFollowUpBodyDto,
  CompleteFollowUpBodyDto,
  CancelBodyDto,
  CheckImportBodyDto,
  ExportBodyDto,
  SetRightsBodyDto,
  SalesCompanyControllerListParams,
  SalesLeadControllerListParams,
  SalesLeadControllerBoardParams,
  SalesFollowUpControllerListParams,
  SalesImportExportControllerHistoryParams,
  SalesImportExportControllerTemplateParams,
  SalesImportExportControllerErrorRowsParams,
  SalesActivityControllerLeadConversationsParams,
  SalesActivityControllerTimelineParams,
  SalesActivityControllerHistoryParams,
  SalesActivityControllerCompanyCommunicationsParams,
  SalesActivityControllerCompanyHistoryParams,
} from '@vernoxy-pulse/api-client';

// Re-export generated DTOs for convenience
export type {
  CreateSalesCompanyBodyDto,
  UpdateSalesCompanyBodyDto,
  ContactBodyDto,
  ConvertToLeadBodyDto,
  ConvertToClientBodyDto,
  ReverseConversionBodyDto,
  ChangeLeadByBodyDto,
  QualifyBodyDto,
  HoldBodyDto,
  LostBodyDto,
  QuickLogBodyDto,
  ConversationBodyDto,
  NoteBodyDto,
  ScheduleFollowUpBodyDto,
  ScheduleOnLeadBodyDto,
  EditFollowUpBodyDto,
  CompleteFollowUpBodyDto,
  CancelBodyDto,
  CheckImportBodyDto,
  ExportBodyDto,
  SetRightsBodyDto,
  SalesCompanyControllerListParams,
  SalesLeadControllerListParams,
  SalesLeadControllerBoardParams,
  SalesFollowUpControllerListParams,
  SalesImportExportControllerHistoryParams,
  SalesImportExportControllerTemplateParams,
  SalesImportExportControllerErrorRowsParams,
  SalesActivityControllerLeadConversationsParams,
  SalesActivityControllerTimelineParams,
  SalesActivityControllerHistoryParams,
  SalesActivityControllerCompanyCommunicationsParams,
  SalesActivityControllerCompanyHistoryParams,
};

// ------------------------------------------------------------- Company Types ----

export interface CompanyLeadRef {
  kind: 'none' | 'lead' | 'client';
  lead_id: number | null;
  lead_code: string | null;
  stage: string | null;
  client_code: string | null;
  client_id: number | null;
}

export interface SalesCompanyListItem {
  company_id: number;
  company_code: string | null;
  name: string;
  initials: string;
  city: string | null;
  industry: string | null;
  contact_person: string | null;
  website_quality: string | null;
  communication_count: number;
  lead: CompanyLeadRef;
  can_convert_to_lead: boolean;
}

export interface SalesCompanyCounters {
  total: number;
  not_a_lead: number;
  open_leads: number;
  converted_to_client: number;
}

export interface SalesCompanyListResponse {
  items: SalesCompanyListItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  counters: SalesCompanyCounters;
}

export interface SalesContactItem {
  company_person_id: number;
  person_id: number;
  name: string;
  designation: string | null;
  mobile: string | null;
  email: string | null;
  is_primary: boolean;
  is_active: boolean;
}

export interface SalesCompanyFields {
  name: string;
  no_of_branches?: number | null;
  no_of_plants?: number | null;
  full_address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pin?: string | null;
  google_maps_url?: string | null;
  is_gidc?: boolean;
  gidc_name?: string | null;
  gidc_area_phase?: string | null;
  nature_of_business?: string | null;
  industry?: string | null;
  products_services?: string | null;
  estimated_employees?: number | null;
  estimated_turnover?: number | null;
  year_established?: number | null;
  existing_major_clients?: string | null;
  website?: string | null;
  website_quality?: string | null;
  developed_by?: string | null;
  linkedin_url?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  youtube_url?: string | null;
  google_business_profile_url?: string | null;
}

export interface SalesCompanyDetailResponse {
  company_id: number;
  company_code: string | null;
  fields: SalesCompanyFields;
  brochure_url: string | null;
  industry: { id: number; name: string } | null;
  contacts: SalesContactItem[];
  lead: CompanyLeadRef;
  can_convert_to_lead: boolean;
  created_at: string;
  created_by: { emp_id: number; name: string } | null;
  updated_at: string | null;
}

export interface SalesMastersResponse {
  industries: Array<{ id: number; name: string; parent_id: number | null }>;
  nature_of_business: string[];
  /** Nature of business -> the industries it belongs to. One that is not here is offered for every industry. */
  nature_industry_map?: Record<string, string[]>;
  designation: string[];
  gidc_names: string[];
  gidc_areas: string[];
  /** GIDC name -> the areas that belong to it. */
  gidc_area_map?: Record<string, string[]>;
  /** Areas not tied to one GIDC; offered for every GIDC. */
  gidc_common_areas?: string[];
  website_quality: string[];
  lead_source: string[];
  service_fit: string[];
  states: string[];
  countries: string[];
  cities: string[];
  /** State name -> its country. A state that is not here is offered for every country. */
  state_country_map?: Record<string, string>;
  /** City name -> its state. A city that is not here is offered for every state. */
  city_state_map?: Record<string, string>;
  /** Everyone who has added at least one company (the "Created by" filter). */
  created_by_users?: Array<{ emp_id: number; name: string }>;
}

export interface CompanyDiffItem {
  field: string;
  choice_key?: string;
  label: string;
  saved: string | null;
  incoming: string;
  kind: 'changed' | 'new';
}

export interface DuplicateMatchItem {
  company_id: number;
  company_code: string | null;
  name: string;
  city: string | null;
  reason: 'SAME_NAME_CITY' | 'SAME_MOBILE' | 'SAME_EMAIL';
  diffs?: CompanyDiffItem[];
}

export interface DeleteBlockers {
  has_lead: boolean;
  is_client: boolean;
  has_communication: boolean;
}

// ------------------------------------------------------------- Lead Types ----

export type LeadStatusType = 'New' | 'Contacted' | 'Qualified' | 'On Hold' | 'Converted' | 'Lost';
export type FollowUpFlag = 'overdue' | 'today' | 'upcoming';

export interface LeadListItem {
  lead_id: number;
  lead_code: string | null;
  status: LeadStatusType;
  company: {
    company_id: number;
    company_code: string | null;
    name: string;
    initials: string;
    city: string | null;
  };
  contact_person: string | null;
  lead_by: { emp_id: number; name: string } | null;
  service_fit: string[];
  lead_source: string | null;
  date_added: string;
  /** What the deal is worth in rupees, when known. */
  expected_value?: number | null;
  /** YYYY-MM-DD */
  expected_close_date?: string | null;
  next_follow_up: { at: string; flag: FollowUpFlag } | null;
  no_follow_up: boolean;
}

export interface LeadCounters {
  by_status: Record<LeadStatusType, number>;
  follow_ups_due_today: number;
}

export interface LeadListResponse {
  items: LeadListItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  counters: LeadCounters;
}

export interface BoardCard extends LeadListItem {
  follow_up_due: boolean;
  lost_reason: string | null;
  client_code: string | null;
}

export interface BoardColumn {
  status: LeadStatusType;
  count: number;
  /** Deal values of every lead in the column. */
  value_total?: number;
  cards: BoardCard[];
}

export interface LeadBoardResponse {
  columns: BoardColumn[];
  per_column: number;
  counters: LeadCounters;
}

export interface LeadDetailResponse {
  lead_id: number;
  lead_code: string | null;
  status: LeadStatusType;
  date_added: string;
  lead_source: string | null;
  service_fit: string[];
  /** What the deal is worth in rupees, when known. */
  expected_value?: number | null;
  /** YYYY-MM-DD */
  expected_close_date?: string | null;
  lead_by: { emp_id: number; name: string } | null;
  created_by: { emp_id: number; name: string } | null;
  company: {
    company_id: number;
    company_code: string | null;
    name: string;
    city: string | null;
    state: string | null;
    is_gidc: boolean;
    gidc_name: string | null;
  };
  primary_contact: {
    person_id: number;
    name: string;
    designation: string | null;
    mobile: string | null;
    email: string | null;
  } | null;
  counts: {
    conversations: number;
    open_follow_ups: number;
    notes: number;
  };
  next_follow_up: { at: string; flag: FollowUpFlag } | null;
  won_on: string | null;
  win_note: string | null;
  lost_reason: string | null;
  lost_note: string | null;
  on_hold_reason: string | null;
  client_code: string | null;
  client_id: number | null;
}

export interface LeadMastersResponse {
  statuses: LeadStatusType[];
  lead_sources: string[];
  default_lead_source: string;
  existing_client_lead_source: string;
  service_fits: string[];
  lost_reasons: string[];
  lead_by_users: Array<{ emp_id: number; employee_code?: string | null; name: string; is_admin: boolean }>;
}

export interface ConvertToLeadFormResponse {
  company: { company_id: number; company_code: string | null; name: string; is_client: boolean };
  primary_contact: {
    person_id: number;
    name: string;
    designation: string | null;
    mobile: string | null;
  } | null;
  communication_count: number;
  open_lead: { lead_id: number; lead_code: string | null; stage: string } | null;
  /** Preview of the Lead ID; the real one is given when the lead is created. */
  next_lead_code: string;
  defaults: { lead_source: string; lead_by: { emp_id: number; name: string; is_admin: boolean } | null; status: 'New' };
  lead_sources: string[];
  service_fits: string[];
  lead_by_users: Array<{ emp_id: number; employee_code?: string | null; name: string; is_admin: boolean }>;
}

export interface QualificationResponse {
  status: LeadStatusType;
  items: Array<{ key: string; label: string; done: boolean; detail?: string }>;
  complete: boolean;
  can_qualify: boolean;
  allowed_actions: string[];
}

// ------------------------------------------------------------- Follow-up Types ----

export type FollowUpTabType = 'today' | 'upcoming' | 'overdue' | 'completed' | 'cancelled';

export type FollowUpAction = 'view' | 'edit' | 'complete' | 'reschedule' | 'cancel';

/** One follow-up as the API returns it (status is already Overdue when 15 minutes late). */
export interface FollowUpItem {
  follow_up_id: number;
  status: string;
  follow_up_on: string;
  type: string;
  purpose: string | null;
  company: { company_id: number; company_code: string | null; name: string; city: string | null };
  /** "Related to": the Lead ID, or the Company ID while the company is not yet a lead. */
  related_to: { kind: 'lead' | 'company'; lead_id: number | null; lead_code: string | null; company_id: number; company_code: string | null };
  lead_status: string | null;
  contact: { person_id: number; name: string } | null;
  assigned_to: { emp_id: number; name: string };
  rescheduled_count: number;
  done_on: string | null;
  outcome: string | null;
  what_happened: string | null;
  reason: string | null;
  /** The buttons this user may press on this row. */
  actions: FollowUpAction[];
}

export interface FollowUpListResponse {
  items: FollowUpItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  tab_counts: Record<FollowUpTabType, number>;
}

// ------------------------------------------------------------- Activity & Notes ----

export interface ConversationItem {
  communication_id: number;
  company_id: number | null;
  lead_id: number | null;
  contact: { person_id: number; name: string } | null;
  type: string;
  communication_date: string;
  what_discussed: string;
  outcome: string | null;
  /** Calls only. */
  call_status?: 'Received' | 'Not received' | null;
  not_received_reason?: string | null;
  /** A received call: how long it lasted, in seconds. */
  call_duration_seconds?: number | null;
  logged_by: { emp_id: number; name: string } | null;
  created_by: number | null;
  created_at: string;
  updated_at: string | null;
}

export interface NoteItem {
  note_id: number;
  /** Null for a note written on the company itself. */
  lead_id: number | null;
  lead_code?: string | null;
  /** The author for 24 hours, or the Admin. */
  editable?: boolean;
  note_type: string;
  note: string;
  is_pinned: boolean;
  created_by: { emp_id: number; name: string } | null;
  created_by_id: number | null;
  created_at: string;
  updated_at: string | null;
}

export interface TimelineEntry {
  kind: 'follow_up' | 'conversation' | 'note' | 'status_change' | 'event';
  at: string;
  title: string;
  body: string | null;
  by: { emp_id: number; name: string } | null;
  pinned: boolean;
  ref_id: number | null;
  meta: Record<string, unknown>;
}

export interface HistoryEntry {
  log_id: number;
  event: string;
  summary: string;
  details: unknown;
  performed_at: string;
  performed_by: { emp_id: number; name: string } | null;
}

export interface PagedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

// ------------------------------------------------------------- Client Conversion ----

export interface ClientFormResponse {
  lead: {
    lead_id: number;
    lead_code: string | null;
    status: string;
    service_fit: string[];
    lead_by: { emp_id: number; name: string } | null;
  };
  company: { company_id: number; company_code: string | null; name: string };
  client_id_preview: string;
  client_exists: boolean;
  won_on: { default: string; min: string; max: string };
  carried_forward: Array<{ key: string; label: string; summary: string }>;
  result_note: string;
  can_convert: boolean;
  blocked_reason: string | null;
  /** Only the Admin may record the project revenue. */
  can_set_revenue?: boolean;
}

export interface ClientDetailResponse {
  client_id: number;
  client_code: string;
  won_on: string;
  win_note: string;
  owner: { emp_id: number; employee_code?: string | null; name: string } | null;
  created_at: string;
  company: {
    company_id: number;
    company_code: string | null;
    name: string;
    city: string | null;
    state: string | null;
    industry: string | null;
  };
  converted_from_lead: { lead_id: number; lead_code: string | null } | null;
  leads: Array<{ lead_id: number; lead_code: string | null; won_on: string | null }>;
  contacts: Array<{
    person_id: number;
    name: string;
    designation: string | null;
    mobile: string | null;
    email: string | null;
    is_primary: boolean;
  }>;
  carried_forward: { contacts: number; communications: number; notes: number };
}

// ------------------------------------------------------------- Import & Export ----

export interface ColumnMatchItem {
  file_column: string;
  field_key: string | null;
  status: 'matched' | 'unmatched' | 'not_importable';
}

/** One problem on an extra sheet of a multi-sheet file (Contacts, Leads, Interactions, Follow-ups, Won, Notes). */
export interface ImportExtraIssue {
  sheet: string;
  row: number;
  company_key: string | null;
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

/** One company of the file in the preview table. */
export interface ImportPreviewRow {
  row: number;
  company_key: string | null;
  company: string;
  city: string | null;
  status: 'ready' | 'existing' | 'error' | 'skipped';
  problems: string[];
  warnings: string[];
  includes: { contacts: number; interactions: number; follow_ups: number; notes: number; client: boolean; lead_status: string | null };
  /** File column key -> value. */
  cells: Record<string, string>;
}

/** A company with several contacts, or one without a name: who gets which number and email. */
export interface ImportContactRow {
  row: number;
  company: string;
  status: 'ready' | 'existing' | 'error' | 'skipped';
  /** As they will be saved; the first one is the main contact. */
  contacts: Array<{ name: string; designation: string | null; mobile: string | null; email: string | null; unknown: boolean }>;
  /** The contacts written in the company row itself, which can be corrected. */
  own: Array<{ name: string; designation: string | null; mobile: string | null; email: string | null }>;
  warnings: string[];
}

export interface ImportPreviewEdits {
  excluded_rows: number[];
  /** row number -> (file column key -> corrected value) */
  overrides: Record<string, Record<string, string>>;
  /** Rows imported as companies of their own although another row has the same mobile or email. */
  separate_rows?: number[];
}

/** The same problem of many rows, with what can be done about it. */
export interface ImportErrorGroup {
  id: string;
  field: string;
  kind: 'not_in_list' | 'shared' | 'missing' | 'invalid' | 'other';
  title: string;
  help: string;
  rows: Array<{ row: number; company: string | null; value: string | null; problem: string }>;
  /** Each wrong value and how many rows have it. */
  values: Array<{ value: string; rows: number }>;
  allowed_values: string[];
  actions: Array<'replace' | 'clear' | 'separate'>;
  clear_label: string | null;
}

export interface ImportErrorFix {
  group: string;
  action: 'replace' | 'clear' | 'separate';
  /** Only the rows with this value. */
  from?: string;
  to?: string;
}

/** A company of the file that matches a saved one. */
export interface ImportExistingMatch {
  row: number;
  company: string;
  matched_company_id: number;
  matched_company_code: string | null;
  matched_company_name?: string;
  matched_company_city?: string | null;
  matched_by: string;
  /** The mobile number or email both have. */
  matched_value?: string | null;
  /** Same mobile or email but another name: it may be a different company. */
  name_differs?: boolean;
  diffs?: CompanyDiffItem[];
}

export interface ImportCheckResponse {
  job_id: string;
  summary: {
    total: number;
    ready: number;
    already_in_database: number;
    existing_with_new_data?: number;
    exact_duplicates?: number;
    with_errors: number;
  };
  will_create: {
    companies: number;
    leads: number;
    contacts?: number;
    addresses?: number;
    interactions?: number;
    follow_ups?: number;
    notes?: number;
    clients?: number;
  };
  will_fill: number;
  sheets?: Array<{ name: string; rows: number }>;
  extra_issues?: ImportExtraIssue[];
  extra_issues_truncated?: boolean;
  preview?: ImportPreviewRow[];
  preview_truncated?: boolean;
  contact_rows?: ImportContactRow[];
  edits?: ImportPreviewEdits;
  errors: Array<{ row: number; company: string | null; field: string; problem: string }>;
  errors_truncated: boolean;
  error_groups?: ImportErrorGroup[];
  existing: ImportExistingMatch[];
  can_edit?: boolean;
  warnings: Array<{ row: number; message: string }>;
  mapping: Record<string, string>;
  options: { create_leads: boolean; existing_rows: 'skip' | 'update_empty' | 'update_all' };
  can_import: boolean;
}

export interface ImportUploadResponse extends ImportCheckResponse {
  file: { name: string | null; rows: number; format: 'xlsx' | 'csv' };
  columns: ColumnMatchItem[];
  fields: Array<{ key: string; header: string; group: 'company' | 'lead'; required: boolean; system: boolean }>;
}

export interface ImportConfirmResponse {
  job_id: string;
  status: 'completed' | 'completed_with_errors' | 'failed';
  companies_created: number;
  companies_updated: number;
  leads_created: number;
  history?: { contacts: number; addresses?: number; interactions: number; follow_ups: number; notes: number; clients: number };
  skipped_existing: number;
  rows_with_errors: number;
  rows_failed: number;
  batch: { batch_id: number; can_undo_until: string };
  row_results: Array<{
    row: number;
    company: string;
    status: 'created' | 'updated' | 'skipped' | 'error' | 'failed';
    company_code?: string | null;
    lead_code?: string | null;
    message?: string;
  }>;
}

/** How each row of an imported file ended; the numbers add up to the rows of the file. */
export interface ImportTally {
  created: number;
  updated: number;
  skipped: number;
  combined: number;
  errors: number;
  failed: number;
}

export interface ImportJobResponse {
  job_id: string;
  status: string;
  file_name: string | null;
  rows: number;
  counts: { ready: number; errors: number; created: number; skipped: number; failed: number };
  tally?: ImportTally | null;
  options: { create_leads: boolean; existing_rows: 'skip' | 'update_empty' | 'update_all' };
  result: Record<string, number> | null;
  row_results: Array<{
    row: number;
    company: string;
    status: 'created' | 'updated' | 'skipped' | 'error' | 'failed';
    company_code?: string | null;
    lead_code?: string | null;
    message?: string;
  }>;
  batch: { batch_id: number; can_undo_until: string; undone: boolean } | null;
  created_at: string;
}

export interface HistoryItem {
  job_id: string;
  kind: 'import' | 'export';
  entity: string;
  status: string;
  by: { emp_id: number; name: string } | null;
  at: string;
  file_name: string | null;
  format: string;
  rows: number;
  counts: { created: number; skipped: number; failed: number; errors: number };
  tally?: ImportTally | null;
  result: Record<string, number> | null;
  list: string | null;
  filters: Record<string, unknown> | null;
  undo: { can_undo: boolean; until: string; undone: boolean } | null;
}

// ------------------------------------------------------------- Rights ----

export interface SalesMyRightsResponse {
  can_import: boolean;
  can_export: boolean;
}

export interface SalesUserRightsItem {
  /** The Employee ID people know, e.g. EMP-0013. */
  employee_code?: string | null;
  emp_id: number;
  name: string;
  is_admin: boolean;
  /** False for a Project Manager of another department: only the campaign right applies to them. */
  is_sales: boolean;
  is_project_manager: boolean;
  can_import: boolean;
  can_export: boolean;
  can_manage_campaigns: boolean;
}

// ------------------------------------------------------------- Error structure ----

export interface ApiFieldError {
  field: string;
  code?: string;
  message: string;
  matches?: DuplicateMatchItem[];
  can_edit?: boolean;
  lead?: { lead_id: number; lead_code: string | null; stage: string };
  blockers?: Array<{ company_id: number; company_code: string | null; name: string; reason: string }>;
}

export interface ApiProblemResponse {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
  message?: string;
  errors?: ApiFieldError[];
}

// ------------------------------------------------------------- Aliases used by the screens ----

export type SalesLeadMastersResponse = LeadMastersResponse;
export type LeadQualificationResponse = QualificationResponse;
export type SalesFollowUpType = 'Call' | 'Email' | 'WhatsApp' | 'Meeting' | 'Site Visit';
export type NextStepAction = 'schedule' | 'qualify' | 'hold' | 'lost' | 'none';
export type NoteType = 'General' | 'Requirement' | 'Budget' | 'Readiness';
export type ActivityItem = HistoryEntry;
export type SalesCompanyLeadFilter = 'all' | 'not_a_lead' | 'open' | 'client' | 'lost';

/** Flat view of a follow-up used by the action modals (Complete / Reschedule / Cancel). */
export interface SalesFollowUpItem {
  id: number;
  lead_id: number | null;
  company_name?: string;
  contact_name?: string;
  type: SalesFollowUpType;
  due_date: string;
  status: string;
  purpose: string | null;
  assigned_to_name?: string;
  rescheduled_count: number;
}

/** Used while the masters are still loading. */
export const EMPTY_LEAD_MASTERS: LeadMastersResponse = {
  statuses: [],
  lead_sources: [],
  default_lead_source: '',
  existing_client_lead_source: '',
  service_fits: [],
  lost_reasons: [],
  lead_by_users: [],
};

// ---- Sales Reports ----

export interface SalesReportCountRow {
  name: string;
  total: number;
  converted: number;
  lost: number;
  conversion_rate: number;
}

export interface SalesReportResponse {
  period: { from: string | null; to: string | null };
  calls: { total: number; received: number; not_received: number; without_status: number };
  received_outcomes: Array<{ outcome: string; count: number }>;
  totals: {
    companies: number;
    companies_in_period: number;
    leads: number;
    open: number;
    converted: number;
    lost: number;
    on_hold: number;
    conversion_rate: number;
    avg_days_to_convert: number | null;
    overdue_follow_ups: number;
    leads_no_recent_contact?: number;
  };
  by_stage: Array<{ stage: string; count: number }>;
  by_source: SalesReportCountRow[];
  by_user: Array<SalesReportCountRow & { emp_id: number | null; open: number }>;
  by_service_fit: SalesReportCountRow[];
  lost_reasons: Array<{ reason: string; count: number; percent: number }>;
  trend: Array<{ month: string; label: string; created: number; converted: number }>;
}
