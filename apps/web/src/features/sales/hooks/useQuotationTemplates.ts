import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';

export interface QuotationTemplateItemDto {
  item_id?: number;
  template_id?: number;
  sr_no: number;
  service_name: string;
  description: string | null;
  key_features: string | null;
  unit: string | null;
  amount: number | null;
  amount_note: string | null;
  sort_order: number;
}

export interface QuotationTemplateSummaryDto {
  template_id: number;
  name: string;
  service_type: string;
  title: string;
  is_active: boolean;
  item_count: number;
  created_at: string;
  updated_at: string | null;
}

export interface QuotationTemplateDto extends QuotationTemplateSummaryDto {
  about_us: string;
  major_services: string;
  system_overview: string | null;
  key_highlights: string | null;
  objective: string | null;
  terms_and_conditions: string | null;
  signature_block: string | null;
  items: QuotationTemplateItemDto[];
}

export interface QuotationTemplateDefaultsDto {
  about_us: string;
  major_services: string;
  terms_and_conditions: string;
  signature_block: string;
}

export interface QuotationTemplatePayload {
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
  items: Array<{
    sr_no: number;
    service_name: string;
    description: string | null;
    key_features: string | null;
    unit: string | null;
    amount: number | null;
    amount_note: string | null;
    sort_order: number;
  }>;
}

const BASE = '/api/v1/sales/quotation-templates';

const unwrap = <T,>(res: unknown): T => {
  const r = res as { data?: T } | undefined;
  return (r && typeof r === 'object' && 'data' in r && r.data !== undefined ? r.data : res) as T;
};

export function useQuotationTemplatesList(params: { q?: string; is_active?: boolean }) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.is_active !== undefined) qs.set('is_active', String(params.is_active));
  const query = qs.toString();
  const url = `${BASE}${query ? `?${query}` : ''}`;

  return useQuery({
    queryKey: [BASE, params],
    queryFn: async () => unwrap<QuotationTemplateSummaryDto[]>(await customFetch(url)),
  });
}

export function useQuotationTemplate(id: number | undefined) {
  return useQuery({
    queryKey: [BASE, id],
    enabled: Boolean(id),
    queryFn: async () => unwrap<QuotationTemplateDto>(await customFetch(`${BASE}/${id}`)),
  });
}

export function useQuotationTemplateDefaults(enabled: boolean) {
  return useQuery({
    queryKey: [`${BASE}/defaults`],
    enabled,
    queryFn: async () => unwrap<QuotationTemplateDefaultsDto>(await customFetch(`${BASE}/defaults`)),
  });
}

export interface ServiceOptionDto {
  code: string;
  label: string;
}

export function useServiceOptions() {
  return useQuery({
    queryKey: ['/api/v1/lookups/options', 'service_fit'],
    staleTime: 1000 * 60 * 5,
    queryFn: async () =>
      unwrap<ServiceOptionDto[]>(await customFetch('/api/v1/lookups/options?type=service_fit')),
  });
}

export function useQuotationTemplateMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: [BASE] });

  const create = useMutation({
    mutationFn: async (body: QuotationTemplatePayload) =>
      unwrap<QuotationTemplateDto>(
        await customFetch(BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: QuotationTemplatePayload }) =>
      unwrap<QuotationTemplateDto>(
        await customFetch(`${BASE}/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    onSuccess: invalidate,
  });

  const duplicate = useMutation({
    mutationFn: async (id: number) =>
      unwrap<QuotationTemplateDto>(await customFetch(`${BASE}/${id}/duplicate`, { method: 'POST' })),
    onSuccess: invalidate,
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, is_active }: { id: number; is_active: boolean }) =>
      unwrap<QuotationTemplateDto>(
        await customFetch(`${BASE}/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active }),
        }),
      ),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: number) => {
      await customFetch(`${BASE}/${id}`, { method: 'DELETE' });
    },
    onSuccess: invalidate,
  });

  return { create, update, duplicate, setStatus, remove };
}
