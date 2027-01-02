import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export interface QuotationItemDto {
  item_id?: number;
  quotation_id?: number;
  sr_no: number;
  service_name: string;
  description?: string | null;
  key_features?: string | null;
  unit?: string | null;
  amount?: number | null;
  amount_note?: string | null;
  sort_order: number;
}

export interface QuotationRevisionSummaryDto {
  quotation_id: number;
  offer_number: string;
  revision: number;
  status: QuotationStatus;
  quotation_date: string;
  created_at: string;
}

export interface QuotationSummaryDto {
  quotation_id: number;
  offer_number: string;
  offer_sequence_month: string;
  offer_sequence_no: number;
  revision: number;
  root_quotation_id: number | null;
  parent_quotation_id: number | null;
  quotation_date: string;
  valid_until?: string | null;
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
  gst_percent?: number;
  item_count: number;
  numeric_total: number;
  created_at: string;
  updated_at: string | null;
}

export interface QuotationDto extends QuotationSummaryDto {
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
  items: QuotationItemDto[];
  revisions: QuotationRevisionSummaryDto[];
}

export interface QuotationPayload {
  quotation_date: string;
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
  items: QuotationItemDto[];
}

export interface QuotationPreparedByDefaultsDto {
  emp_id: number;
  name: string;
  date: string;
  email: string | null;
  phone: string | null;
}

export interface QuotationProjectOptionDto {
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

export type QuotationOwner = { type: 'client'; id: number } | { type: 'lead'; id: number };

function normalizeOwner(owner: number | QuotationOwner): QuotationOwner {
  return typeof owner === 'number' ? { type: 'client', id: owner } : owner;
}

const baseUrl = (owner: QuotationOwner) =>
  owner.type === 'lead'
    ? `/api/v1/sales/leads/${owner.id}/quotations`
    : `/api/v1/sales/clients/${owner.id}/quotations`;

const KEYS = {
  all: (owner: QuotationOwner) => ['sales', owner.type, owner.id, 'quotations'] as const,
  list: (owner: QuotationOwner, params: { search?: string; status?: string }) =>
    ['sales', owner.type, owner.id, 'quotations', 'list', params] as const,
  detail: (owner: QuotationOwner, id: number) =>
    ['sales', owner.type, owner.id, 'quotations', 'detail', id] as const,
  defaults: (owner: QuotationOwner) => ['sales', owner.type, owner.id, 'quotations', 'defaults'] as const,
  projects: (owner: QuotationOwner, search?: string) =>
    ['sales', owner.type, owner.id, 'quotations', 'projects', search ?? ''] as const,
};

const unwrap = <T,>(res: unknown): T => {
  const r = res as { data?: T } | undefined;
  return (r && typeof r === 'object' && 'data' in r && r.data !== undefined ? r.data : res) as T;
};

export function useQuotationsList(
  ownerInput: number | QuotationOwner,
  params: { search?: string; status?: string },
) {
  const owner = normalizeOwner(ownerInput);
  return useQuery({
    queryKey: KEYS.list(owner, params),
    enabled: Boolean(owner.id && owner.id > 0),
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (params.search) qs.set('search', params.search);
      if (params.status) qs.set('status', params.status);
      const qStr = qs.toString();
      return unwrap<QuotationSummaryDto[]>(
        await customFetch(`${baseUrl(owner)}${qStr ? `?${qStr}` : ''}`),
      );
    },
  });
}

export function useQuotation(ownerInput: number | QuotationOwner, id?: number) {
  const owner = normalizeOwner(ownerInput);
  return useQuery({
    queryKey: KEYS.detail(owner, id ?? 0),
    enabled: Boolean(owner.id && owner.id > 0 && id && id > 0),
    queryFn: async () => unwrap<QuotationDto>(await customFetch(`${baseUrl(owner)}/${id}`)),
  });
}

export function useQuotationDefaults(ownerInput: number | QuotationOwner, enabled: boolean) {
  const owner = normalizeOwner(ownerInput);
  return useQuery({
    queryKey: KEYS.defaults(owner),
    enabled: Boolean(owner.id && owner.id > 0 && enabled),
    queryFn: async () =>
      unwrap<QuotationPreparedByDefaultsDto>(await customFetch(`${baseUrl(owner)}/defaults`)),
  });
}

export function useQuotationProjects(
  ownerInput: number | QuotationOwner,
  search?: string,
  enabled = true,
) {
  const owner = normalizeOwner(ownerInput);
  return useQuery({
    queryKey: KEYS.projects(owner, search),
    enabled: Boolean(owner.id && owner.id > 0 && enabled),
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      const qStr = qs.toString();
      return unwrap<QuotationProjectOptionDto[]>(
        await customFetch(`${baseUrl(owner)}/projects${qStr ? `?${qStr}` : ''}`),
      );
    },
  });
}

export function useQuotationMutations(ownerInput: number | QuotationOwner) {
  const owner = normalizeOwner(ownerInput);
  const qc = useQueryClient();
  const invalidateAll = () => qc.invalidateQueries({ queryKey: KEYS.all(owner) });

  const create = useMutation({
    mutationFn: async (payload: QuotationPayload) =>
      unwrap<QuotationDto>(
        await customFetch(baseUrl(owner), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      ),
    onSuccess: invalidateAll,
  });

  const updateDraft = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: QuotationPayload }) =>
      unwrap<QuotationDto>(
        await customFetch(`${baseUrl(owner)}/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      ),
    onSuccess: (_, vars) => {
      invalidateAll();
      qc.invalidateQueries({ queryKey: KEYS.detail(owner, vars.id) });
    },
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: QuotationStatus }) =>
      unwrap<QuotationDto>(
        await customFetch(`${baseUrl(owner)}/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        }),
      ),
    onSuccess: (_, vars) => {
      invalidateAll();
      qc.invalidateQueries({ queryKey: KEYS.detail(owner, vars.id) });
    },
  });

  const revise = useMutation({
    mutationFn: async (id: number) =>
      unwrap<QuotationDto>(await customFetch(`${baseUrl(owner)}/${id}/revise`, { method: 'POST' })),
    onSuccess: invalidateAll,
  });

  const remove = useMutation({
    mutationFn: async (id: number) => {
      await customFetch(`${baseUrl(owner)}/${id}`, { method: 'DELETE' });
    },
    onSuccess: invalidateAll,
  });

  return { create, updateDraft, setStatus, revise, remove };
}

export interface QuotationPdfLinkDto {
  url: string;
  filename: string;
}

export function openPdfTabPlaceholder(): Window | null {
  const win = window.open('about:blank', '_blank');
  if (win) {
    try {
      win.document.open();
      win.document.write(
        `<!doctype html><html><head><title>Generating PDF...</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#334155;}.box{padding:24px 32px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 8px 24px rgba(15,23,42,.06);text-align:center}.spinner{width:28px;height:28px;margin:0 auto 12px;border:3px solid #e2e8f0;border-top-color:#2563eb;border-radius:50%;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}</style></head><body><div class="box"><div class="spinner"></div><div style="font-size:14px;font-weight:600">Generating PDF...</div></div></body></html>`,
      );
      win.document.close();
    } catch {
      // ignore cross-origin or closed window errors
    }
  }
  return win;
}

export function showPdfTabError(win: Window | null, message: string): void {
  if (!win || win.closed) return;
  try {
    const safe = message.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    win.document.open();
    win.document.write(
      `<!doctype html><html><head><title>PDF Error</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;background:#fef2f2;color:#991b1b;}.box{max-width:460px;padding:24px 28px;background:#fff;border:1px solid #fecaca;border-radius:14px;text-align:center}</style></head><body><div class="box"><div style="font-size:15px;font-weight:700;margin-bottom:8px">Could not generate PDF</div><div style="font-size:13px;color:#7f1d1d">${safe}</div></div></body></html>`,
    );
    win.document.close();
  } catch {
    // ignore
  }
}

export async function fetchQuotationPdfLink(
  ownerInput: number | QuotationOwner,
  quotationId: number,
  format?: 'pdf' | 'docx',
): Promise<QuotationPdfLinkDto> {
  const owner = normalizeOwner(ownerInput);
  const qs = format === 'docx' ? '?format=docx' : '';
  return unwrap<QuotationPdfLinkDto>(
    await customFetch(`${baseUrl(owner)}/${quotationId}/pdf-link${qs}`, {
      method: 'POST',
    }),
  );
}

async function downloadQuotationFileDirect(
  ownerInput: number | QuotationOwner,
  quotationId: number,
  format: 'pdf' | 'docx',
): Promise<void> {
  const link = await fetchQuotationPdfLink(ownerInput, quotationId, format);
  const sep = link.url.includes('?') ? '&' : '?';
  const res = await fetch(`${link.url}${sep}download=1`, { credentials: 'include' });
  if (!res.ok) {
    let errMsg = `Failed to download ${format.toUpperCase()} (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) errMsg = String(body.detail);
      else if (body?.message) errMsg = String(body.message);
    } catch {
      // ignore non-json error body
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = link.filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function downloadQuotationPdfDirect(
  ownerInput: number | QuotationOwner,
  quotationId: number,
): Promise<void> {
  return downloadQuotationFileDirect(ownerInput, quotationId, 'pdf');
}

export async function downloadQuotationDocxDirect(
  ownerInput: number | QuotationOwner,
  quotationId: number,
): Promise<void> {
  return downloadQuotationFileDirect(ownerInput, quotationId, 'docx');
}
