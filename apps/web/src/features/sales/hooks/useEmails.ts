import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import type { CampaignEmail, ComposeData, EmailTemplate, EmailTemplateDetail, EmailTemplateMasters, EmailTemplateValues, MyMailbox, SendEmailValues } from '../types/email.types';

const json = <T,>(url: string, method: string, body?: unknown) => customFetch<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// ------------------------------------------------------------- mailbox ----

const BOX = '/api/v1/my-mailbox';
const BOX_KEY = ['my-mailbox'];

export function useMyMailbox() {
  return useQuery<MyMailbox>({ queryKey: BOX_KEY, queryFn: () => customFetch<MyMailbox>(BOX) });
}
export function useConnectMailbox() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { email: string; password: string }) => json<MyMailbox>(BOX, 'PUT', v),
    onSuccess: (box) => client.setQueryData(BOX_KEY, box),
    // The password must not stay in the memory of the page
    gcTime: 0,
  });
}
export function useDisconnectMailbox() {
  const client = useQueryClient();
  return useMutation({ mutationFn: () => json<MyMailbox>(BOX, 'DELETE'), onSuccess: (box) => client.setQueryData(BOX_KEY, box) });
}

// ----------------------------------------------------------- templates ----

const TEMPLATES = '/api/v1/sales/email-templates';
const T_KEY = ['sales', 'email-templates'];

export function useEmailTemplateMasters() {
  return useQuery<EmailTemplateMasters>({ queryKey: [...T_KEY, 'masters'], queryFn: () => customFetch<EmailTemplateMasters>(`${TEMPLATES}/masters`), staleTime: Infinity });
}
export function useEmailTemplates() {
  return useQuery<{ items: EmailTemplate[] }>({ queryKey: [...T_KEY, 'list'], queryFn: () => customFetch<{ items: EmailTemplate[] }>(TEMPLATES) });
}
export function useEmailTemplate(id: number | null) {
  return useQuery<EmailTemplateDetail>({ queryKey: [...T_KEY, 'one', id], queryFn: () => customFetch<EmailTemplateDetail>(`${TEMPLATES}/${id}`), enabled: id !== null });
}
export function useSaveEmailTemplate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id: number | null; values: Partial<EmailTemplateValues> & { is_active?: boolean } }) =>
      json<EmailTemplateDetail>(id === null ? TEMPLATES : `${TEMPLATES}/${id}`, id === null ? 'POST' : 'PATCH', values),
    onSuccess: (t) => {
      client.setQueryData([...T_KEY, 'one', t.template_id], t);
      void client.invalidateQueries({ queryKey: [...T_KEY, 'list'] });
    },
  });
}
export const previewEmailTemplate = (v: { subject: string; body_html: string }) => json<{ subject: string; body_html: string }>(`${TEMPLATES}/preview`, 'POST', v);

// -------------------------------------------------------------- emails ----

const emails = (campaignId: number, ccid: number) => `/api/v1/sales/campaigns/${campaignId}/companies/${ccid}/emails`;

export function fetchCompose(campaignId: number, ccid: number, q: { template_id?: number; contact_id?: number }): Promise<ComposeData> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) params.set(k, String(v));
  return customFetch<ComposeData>(`${emails(campaignId, ccid)}/compose?${params}`);
}
export function useCompose(campaignId: number, ccid: number) {
  // Always fresh: the mailbox may have been connected a moment ago
  return useQuery<ComposeData>({ queryKey: ['sales', 'email-compose', campaignId, ccid], queryFn: () => fetchCompose(campaignId, ccid, {}), gcTime: 0, refetchOnWindowFocus: false });
}
export function useSendEmail(campaignId: number, ccid: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: SendEmailValues) => json<CampaignEmail>(emails(campaignId, ccid), 'POST', v),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['sales', 'campaigns'] }),
  });
}
export function useCampaignEmail(campaignId: number, ccid: number, emailId: number) {
  return useQuery<CampaignEmail>({ queryKey: ['sales', 'campaign-email', emailId], queryFn: () => customFetch<CampaignEmail>(`${emails(campaignId, ccid)}/${emailId}`) });
}
