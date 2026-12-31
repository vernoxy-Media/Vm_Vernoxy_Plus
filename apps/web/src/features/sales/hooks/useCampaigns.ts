import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import type {
  AdminOverview,
  AssignBody,
  Campaign,
  CampaignActivity,
  CampaignCompaniesFilters,
  CampaignCompaniesResponse,
  CampaignCompany,
  CampaignCompanyDetail,
  CampaignDetail,
  CampaignFormValues,
  CampaignListFilters,
  CampaignListResponse,
  CampaignPerformanceFilters,
  CampaignMasters,
  CampaignMeeting,
  CampaignTargetValues,
  CompanySearchFilters,
  CompanySearchResponse,
  LogCallResponse,
  LogCallValues,
  MyDashboard,
  MyWork,
  Paged,
  PositiveLead,
  ScheduleMeetingValues,
  UpdateMeetingValues,
  UserCall,
  UserPerformanceResponse,
  WorkloadResponse,
} from '../types/campaign.types';

const BASE = '/api/v1/sales/campaigns';
const KEY = ['sales', 'campaigns'] as const;

function qs(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    if (Array.isArray(v)) {
      if (v.length > 0) q.set(k, v.join(','));
    } else {
      q.set(k, String(v));
    }
  });
  const s = q.toString();
  return s ? `?${s}` : '';
}

const send = <T,>(url: string, method: string, body?: unknown) =>
  customFetch<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// ------------------------------------------------------------- reading ----

export function useCampaignMasters() {
  return useQuery<CampaignMasters>({
    queryKey: [...KEY, 'masters'],
    queryFn: () => customFetch<CampaignMasters>(`${BASE}/masters`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useCampaignList(filters: CampaignListFilters, enabled = true) {
  return useQuery<CampaignListResponse>({
    queryKey: [...KEY, 'list', filters],
    queryFn: () => customFetch<CampaignListResponse>(`${BASE}${qs({ ...filters })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCampaign(id: number | undefined) {
  return useQuery<CampaignDetail>({
    queryKey: [...KEY, 'one', id],
    queryFn: () => customFetch<CampaignDetail>(`${BASE}/${id}`),
    enabled: id !== undefined && Number.isFinite(id),
  });
}

export function useMyCampaignDashboard(enabled = true) {
  return useQuery<MyDashboard>({
    queryKey: [...KEY, 'my-dashboard'],
    queryFn: () => customFetch<MyDashboard>(`${BASE}/my/dashboard`),
    enabled,
  });
}

export function useMyCampaignWork(enabled = true) {
  return useQuery<MyWork>({
    queryKey: [...KEY, 'my-work'],
    queryFn: () => customFetch<MyWork>(`${BASE}/my/work`),
    enabled,
  });
}

export function useAdminCampaignOverview(enabled = true) {
  return useQuery<AdminOverview>({
    queryKey: [...KEY, 'overview'],
    queryFn: () => customFetch<AdminOverview>(`${BASE}/dashboard/overview`),
    enabled,
  });
}

export function useUserPerformance(filters: CampaignPerformanceFilters, enabled = true) {
  return useQuery<UserPerformanceResponse>({
    queryKey: [...KEY, 'user-performance', filters],
    queryFn: () => customFetch<UserPerformanceResponse>(`${BASE}/dashboard/user-performance${qs({ ...filters })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useUserCalls(filters: CampaignPerformanceFilters & { emp_id: number | undefined }) {
  return useQuery<{ items: UserCall[] }>({
    queryKey: [...KEY, 'user-calls', filters],
    queryFn: () => customFetch<{ items: UserCall[] }>(`${BASE}/dashboard/user-calls${qs({ ...filters })}`),
    enabled: filters.emp_id !== undefined,
  });
}

export function usePositiveLeads(filters: CampaignPerformanceFilters & { emp_id: number | undefined }) {
  return useQuery<{ items: PositiveLead[] }>({
    queryKey: [...KEY, 'positive-leads', filters],
    queryFn: () => customFetch<{ items: PositiveLead[] }>(`${BASE}/dashboard/positive-leads${qs({ ...filters })}`),
    enabled: filters.emp_id !== undefined,
  });
}

export function useCampaignCompanies(id: number | undefined, filters: CampaignCompaniesFilters) {
  return useQuery<CampaignCompaniesResponse>({
    queryKey: [...KEY, 'companies', id, filters],
    queryFn: () => customFetch<CampaignCompaniesResponse>(`${BASE}/${id}/companies${qs({ ...filters })}`),
    enabled: id !== undefined && Number.isFinite(id),
    placeholderData: keepPreviousData,
  });
}

export function useCompanySearch(filters: CompanySearchFilters, enabled = true) {
  return useQuery<CompanySearchResponse>({
    queryKey: [...KEY, 'company-search', filters],
    queryFn: () => customFetch<CompanySearchResponse>(`${BASE}/company-search${qs({ ...filters })}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useCampaignWorkload(id: number | undefined, enabled = true) {
  return useQuery<WorkloadResponse>({
    queryKey: [...KEY, 'workload', id],
    queryFn: () => customFetch<WorkloadResponse>(`${BASE}/${id}/workload`),
    enabled: enabled && id !== undefined && Number.isFinite(id),
  });
}

/** One company of a campaign with its contacts, meetings and history. */
export function useCampaignCompany(id: number, campaignCompanyId: number) {
  return useQuery<CampaignCompanyDetail>({
    queryKey: [...KEY, 'company', id, campaignCompanyId],
    queryFn: () => customFetch<CampaignCompanyDetail>(`${BASE}/${id}/companies/${campaignCompanyId}`),
    // "Delivered" and "Read" come some seconds after sending
    refetchInterval: (q) => (q.state.data?.activities.some((a) => a.type === 'WhatsApp' && (a.status === 'Sending' || a.status === 'Sent') && Date.now() - Date.parse(a.at) < 10 * 60_000) ? 15_000 : false),
  });
}

export function useCampaignActivity(id: number, filters: { type?: string; emp_id?: number; q?: string; page: number; limit: number }) {
  return useQuery<Paged<CampaignActivity>>({
    queryKey: [...KEY, 'activity', id, filters],
    queryFn: () => customFetch<Paged<CampaignActivity>>(`${BASE}/${id}/activity${qs(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useCampaignMeetings(id: number, filters: { status?: string; q?: string; page: number; limit: number }) {
  return useQuery<Paged<CampaignMeeting>>({
    queryKey: [...KEY, 'meetings', id, filters],
    queryFn: () => customFetch<Paged<CampaignMeeting>>(`${BASE}/${id}/meetings${qs(filters)}`),
    placeholderData: keepPreviousData,
  });
}

// ------------------------------------------------------------- writing ----

/** Everything the screens show comes from campaigns, so any change refreshes all of it. */
function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

export function useCreateCampaign() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: CampaignFormValues) => send<Campaign>(BASE, 'POST', v),
    onSuccess: refresh,
  });
}

export function useUpdateCampaign(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: Partial<CampaignFormValues>) => send<Campaign>(`${BASE}/${id}`, 'PATCH', v),
    onSuccess: refresh,
  });
}

export function useAddCompanies(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { company_ids?: number[]; filter?: Omit<CompanySearchFilters, 'page' | 'limit' | 'campaign_id' | 'hide_added'> }) =>
      send<{ added: number; skipped: number }>(`${BASE}/${id}/companies`, 'POST', body),
    onSuccess: refresh,
  });
}

export function useRemoveCompanies(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (campaign_company_ids: number[]) =>
      send<{ removed: number; kept: number }>(`${BASE}/${id}/companies/remove`, 'POST', { campaign_company_ids }),
    onSuccess: refresh,
  });
}

export function useAssignCompanies(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: AssignBody) => send<{ assigned: number }>(`${BASE}/${id}/assign`, 'POST', body),
    onSuccess: refresh,
  });
}

export function useSetTargets(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (targets: CampaignTargetValues[]) => send<WorkloadResponse>(`${BASE}/${id}/targets`, 'PUT', { targets }),
    onSuccess: refresh,
  });
}

export function useLogCampaignCall(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ campaignCompanyId, values }: { campaignCompanyId: number; values: LogCallValues }) =>
      send<LogCallResponse>(`${BASE}/${id}/companies/${campaignCompanyId}/calls`, 'POST', values),
    onSuccess: refresh,
  });
}

export function useScheduleMeeting(id: number, campaignCompanyId: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (values: ScheduleMeetingValues) => send<CampaignMeeting>(`${BASE}/${id}/companies/${campaignCompanyId}/meetings`, 'POST', values),
    onSuccess: refresh,
  });
}

export function useUpdateMeeting() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ meeting, values }: { meeting: Pick<CampaignMeeting, 'campaign_id' | 'meeting_id'>; values: UpdateMeetingValues }) =>
      send<CampaignMeeting>(`${BASE}/${meeting.campaign_id}/meetings/${meeting.meeting_id}`, 'PATCH', values),
    onSuccess: refresh,
  });
}

export function useCampaignFollowUp(id: number, campaignCompanyId: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (values: { action: 'schedule' | 'complete'; follow_up_on?: string; note?: string }) =>
      send<{ company: CampaignCompany }>(`${BASE}/${id}/companies/${campaignCompanyId}/follow-up`, 'POST', values),
    onSuccess: refresh,
  });
}
