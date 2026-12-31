export type WhatsAppStatus = 'Sending' | 'Sent' | 'Delivered' | 'Read' | 'Failed';
export type ApprovalStatus = 'Draft' | 'Pending' | 'Approved' | 'Rejected' | 'Paused';
export type MediaKind = 'image' | 'video' | 'document';

export interface WhatsAppAccount {
  /** False until the server has a secret to encrypt the keys with. */
  available: boolean;
  status: 'Connected' | 'Reconnect needed' | 'Disconnected';
  phone_number_id: string | null;
  waba_id: string | null;
  app_id: string | null;
  display_phone: string | null;
  verified_name: string | null;
  problem: string | null;
  connected_at: string | null;
  token_expires_at: string | null;
  last_webhook_at: string | null;
  verify_token: string | null;
}
export interface WhatsAppKeysInput {
  phone_number_id: string;
  waba_id: string;
  app_id: string;
  app_secret: string;
  access_token: string;
}

export interface WhatsAppDocumentRef {
  document_id: number;
  name: string;
  file_name: string;
  file_size: number;
  media_kind?: MediaKind;
}

export interface WhatsAppTemplate {
  template_id: number;
  name: string;
  category: string;
  language: string;
  body: string;
  document_id: number | null;
  media_kind: MediaKind | null;
  provider_name: string | null;
  provider_id: string | null;
  approval_status: ApprovalStatus;
  approval_reason: string | null;
  is_active: boolean;
  sent_count: number;
  updated_by: string | null;
}
export interface WhatsAppTemplateDetail extends WhatsAppTemplate {
  document: (WhatsAppDocumentRef & { problem: string | null }) | null;
  preview: string;
}
export interface WhatsAppTemplateValues {
  name: string;
  category: string;
  language: string;
  body: string;
  document_id: number | null;
}
export interface WhatsAppTemplateMasters {
  categories: string[];
  languages: { code: string; label: string }[];
  fields: { key: string; label: string; sample: string }[];
  connected: boolean;
}
export interface TemplateUse {
  message_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_name: string;
  to_phone: string;
  sent_by_name: string | null;
  status: WhatsAppStatus;
  at: string;
}

export interface WhatsAppCompose {
  from: string | null;
  company_mobile: string | null;
  contacts: { person_id: number; name: string; designation: string | null; mobile: string | null }[];
  templates: { template_id: number; name: string; category: string; language: string }[];
  draft: {
    contact_id: number | null;
    to: string;
    window_until: string | null;
    opted_out: boolean;
    replies: { body: string; received_at: string }[];
    template: {
      template_id: number;
      body: string;
      media_kind: MediaKind | null;
      fields: { key: string; label: string; value: string }[];
      document: WhatsAppDocumentRef | null;
      left_out: string | null;
    } | null;
  };
}
export interface SendWhatsAppValues {
  request_key: string;
  contact_id?: number;
  to: string;
  template_id?: number;
  values?: Record<string, string>;
  text?: string;
  document_id?: number;
}
export interface CampaignWhatsApp {
  message_id: number;
  campaign_name: string;
  company_name: string;
  contact_name: string | null;
  to_phone: string;
  body: string;
  template_name: string | null;
  status: WhatsAppStatus;
  error: string | null;
  provider_message_id: string | null;
  sent_by_name: string | null;
  at: string;
  delivered_at: string | null;
  read_at: string | null;
  document: (WhatsAppDocumentRef & { version_no: number }) | null;
  replies: { reply_id: number; from_name: string | null; body: string; received_at: string }[];
}
