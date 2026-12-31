import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import type {
  CampaignWhatsApp, SendWhatsAppValues, TemplateUse, WhatsAppAccount, WhatsAppCompose, WhatsAppKeysInput, WhatsAppTemplate, WhatsAppTemplateDetail, WhatsAppTemplateMasters, WhatsAppTemplateValues,
} from '../types/whatsapp.types';

const json = <T,>(url: string, method: string, body?: unknown) => customFetch<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// ------------------------------------------------------------- account ----

const ACCOUNT = '/api/v1/sales/whatsapp-account';
const A_KEY = ['sales', 'whatsapp-account'];
const T_KEY = ['sales', 'whatsapp-templates'];

export function useWhatsAppAccount() {
  return useQuery<WhatsAppAccount>({ queryKey: A_KEY, queryFn: () => customFetch<WhatsAppAccount>(ACCOUNT) });
}
function useAccountSaved() {
  const client = useQueryClient();
  return (a: WhatsAppAccount) => {
    client.setQueryData(A_KEY, a);
    void client.invalidateQueries({ queryKey: [...T_KEY, 'masters'] });
  };
}
export function useConnectWhatsApp() {
  // The keys must not stay in the memory of the page
  return useMutation({ mutationFn: (v: WhatsAppKeysInput) => json<WhatsAppAccount>(ACCOUNT, 'PUT', v), onSuccess: useAccountSaved(), gcTime: 0 });
}
export function useDisconnectWhatsApp() {
  return useMutation({ mutationFn: () => json<WhatsAppAccount>(ACCOUNT, 'DELETE'), onSuccess: useAccountSaved() });
}

// ----------------------------------------------------------- templates ----

const TEMPLATES = '/api/v1/sales/whatsapp-templates';

export function useWhatsAppTemplateMasters() {
  return useQuery<WhatsAppTemplateMasters>({ queryKey: [...T_KEY, 'masters'], queryFn: () => customFetch<WhatsAppTemplateMasters>(`${TEMPLATES}/masters`) });
}
export function useWhatsAppTemplates() {
  return useQuery<{ items: WhatsAppTemplate[] }>({ queryKey: [...T_KEY, 'list'], queryFn: () => customFetch<{ items: WhatsAppTemplate[] }>(TEMPLATES) });
}
export function useWhatsAppTemplate(id: number) {
  return useQuery<WhatsAppTemplateDetail>({ queryKey: [...T_KEY, 'one', id], queryFn: () => customFetch<WhatsAppTemplateDetail>(`${TEMPLATES}/${id}`) });
}
export function useWhatsAppTemplateUses(id: number) {
  return useQuery<{ items: TemplateUse[] }>({ queryKey: [...T_KEY, 'uses', id], queryFn: () => customFetch<{ items: TemplateUse[] }>(`${TEMPLATES}/${id}/messages`) });
}
function useTemplateSaved() {
  const client = useQueryClient();
  return (t: WhatsAppTemplateDetail) => {
    client.setQueryData([...T_KEY, 'one', t.template_id], t);
    void client.invalidateQueries({ queryKey: [...T_KEY, 'list'] });
  };
}
export function useSaveWhatsAppTemplate() {
  return useMutation({
    mutationFn: ({ id, values }: { id: number | null; values: Partial<WhatsAppTemplateValues> & { is_active?: boolean } }) =>
      json<WhatsAppTemplateDetail>(id === null ? TEMPLATES : `${TEMPLATES}/${id}`, id === null ? 'POST' : 'PATCH', values),
    onSuccess: useTemplateSaved(),
  });
}
/** "submit" sends the template to Meta, "refresh" asks Meta for the decision. */
export function useWhatsAppApproval() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'submit' | 'refresh' }) => json<WhatsAppTemplateDetail>(`${TEMPLATES}/${id}/${action}`, 'POST'),
    onSuccess: useTemplateSaved(),
    // A refusal is saved with the template
    onError: () => void client.invalidateQueries({ queryKey: T_KEY }),
  });
}

// ------------------------------------------------------------ messages ----

const base = (campaignId: number, ccid: number) => `/api/v1/sales/campaigns/${campaignId}/companies/${ccid}/whatsapp`;

export function fetchWhatsAppCompose(campaignId: number, ccid: number, q: { template_id?: number; contact_id?: number; to?: string }): Promise<WhatsAppCompose> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) params.set(k, String(v));
  return customFetch<WhatsAppCompose>(`${base(campaignId, ccid)}/compose?${params}`);
}
export function useWhatsAppCompose(campaignId: number, ccid: number) {
  // Always fresh: a reply opens or closes the time for free text
  return useQuery<WhatsAppCompose>({ queryKey: ['sales', 'whatsapp-compose', campaignId, ccid], queryFn: () => fetchWhatsAppCompose(campaignId, ccid, {}), gcTime: 0, refetchOnWindowFocus: false });
}
export function useSendWhatsApp(campaignId: number, ccid: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: SendWhatsAppValues) => json<CampaignWhatsApp>(base(campaignId, ccid), 'POST', v),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['sales', 'campaigns'] }),
  });
}
export function useCampaignWhatsApp(campaignId: number, ccid: number, messageId: number) {
  return useQuery<CampaignWhatsApp>({ queryKey: ['sales', 'campaign-whatsapp', messageId], queryFn: () => customFetch<CampaignWhatsApp>(`${base(campaignId, ccid)}/${messageId}`) });
}
