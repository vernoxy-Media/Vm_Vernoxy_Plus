import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';

export type TemplateCategoryKey =
  | 'quotation'
  | 'salary_slip'
  | 'internship_confirmation'
  | 'internship_completion';

export interface TemplatePlaceholderDef {
  key: string;
  token: string;
  label: string;
  data_source: string;
  format: 'text' | 'date' | 'currency' | 'number' | 'html_rows';
  sample_value: string;
  raw_html?: boolean;
}

export interface TemplateCategoryMeta {
  key: TemplateCategoryKey;
  label: string;
  applicable_module: string;
  is_creatable: boolean;
  editor_url?: string;
  placeholders: TemplatePlaceholderDef[];
}

export interface TemplateMasterItem {
  template_id: number;
  code: string;
  name: string;
  category: TemplateCategoryKey;
  category_label: string;
  purpose: string;
  description: string | null;
  content_html: string;
  is_active: boolean;
  is_readonly: boolean;
  editor_url: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface TemplateMasterListResponse {
  items: TemplateMasterItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export function useTemplateCategoriesQuery() {
  return useQuery<TemplateCategoryMeta[]>({
    queryKey: ['template-master-categories'],
    queryFn: () => customFetch<TemplateCategoryMeta[]>('/api/v1/admin/templates/categories'),
  });
}

export function useTemplateMasterListQuery(params: {
  search?: string;
  category?: TemplateCategoryKey | '';
  status?: 'active' | 'inactive' | 'all';
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.category) qs.set('category', params.category);
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 20));

  return useQuery<TemplateMasterListResponse>({
    queryKey: ['template-master-list', params],
    queryFn: () => customFetch<TemplateMasterListResponse>(`/api/v1/admin/templates?${qs.toString()}`),
  });
}

export function useTemplateMasterDetailQuery(templateId?: number) {
  return useQuery<TemplateMasterItem>({
    queryKey: ['template-master-detail', templateId],
    queryFn: () => customFetch<TemplateMasterItem>(`/api/v1/admin/templates/${templateId}`),
    enabled: !!templateId && Number.isFinite(templateId),
  });
}

export function useTemplateMasterMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['template-master-list'] });
    queryClient.invalidateQueries({ queryKey: ['template-master-detail'] });
    queryClient.invalidateQueries({ queryKey: ['document-templates'] });
    queryClient.invalidateQueries({ queryKey: ['payroll-salary-slip-templates'] });
  };

  const create = useMutation({
    mutationFn: (body: {
      name: string;
      category: 'salary_slip' | 'internship_confirmation' | 'internship_completion';
      purpose: string;
      description?: string | null;
      content_html: string;
      is_active: boolean;
    }) =>
      customFetch<TemplateMasterItem>('/api/v1/admin/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: number;
      body: {
        name?: string;
        category?: 'salary_slip' | 'internship_confirmation' | 'internship_completion';
        purpose?: string;
        description?: string | null;
        content_html?: string;
        is_active?: boolean;
      };
    }) =>
      customFetch<TemplateMasterItem>(`/api/v1/admin/templates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: invalidate,
  });

  const activate = useMutation({
    mutationFn: (id: number) =>
      customFetch<TemplateMasterItem>(`/api/v1/admin/templates/${id}/activate`, {
        method: 'PATCH',
      }),
    onSuccess: invalidate,
  });

  const deactivate = useMutation({
    mutationFn: (id: number) =>
      customFetch<TemplateMasterItem>(`/api/v1/admin/templates/${id}/deactivate`, {
        method: 'PATCH',
      }),
    onSuccess: invalidate,
  });

  const toggleQuotationStatus = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) =>
      customFetch(`/api/v1/sales/quotation-templates/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active }),
      }),
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['sales', 'quotation-templates'] });
    },
  });

  const remove = useMutation({
    mutationFn: (id: number) =>
      customFetch(`/api/v1/admin/templates/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });

  const removeQuotationTemplate = useMutation({
    mutationFn: (id: number) =>
      customFetch(`/api/v1/sales/quotation-templates/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['sales', 'quotation-templates'] });
    },
  });

  return { create, update, activate, deactivate, toggleQuotationStatus, remove, removeQuotationTemplate };
}
