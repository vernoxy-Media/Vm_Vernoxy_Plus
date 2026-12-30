export interface MyMailbox {
  /** False until the Admin has set the server up for it. */
  available: boolean;
  server: string;
  status: 'Connected' | 'Reconnect needed' | 'Disconnected';
  email: string | null;
  problem: string | null;
  connected_at: string | null;
  suggested_email: string | null;
}

export interface EmailDocumentRef {
  document_id: number;
  name: string;
  file_name: string;
  file_size: number;
}

export interface EmailTemplate {
  template_id: number;
  name: string;
  category: string;
  subject: string;
  is_active: boolean;
  document_ids: number[];
  updated_by: string | null;
}
export interface EmailTemplateDetail extends EmailTemplate {
  body_html: string;
  documents: (EmailDocumentRef & { problem: string | null })[];
}
export interface EmailTemplateValues {
  name: string;
  category: string;
  subject: string;
  body_html: string;
  document_ids: number[];
}
export interface EmailTemplateMasters {
  categories: string[];
  fields: { key: string; label: string }[];
}

export interface ComposeData {
  mailbox: Pick<MyMailbox, 'available' | 'status' | 'email'>;
  from_name: string;
  company_email: string | null;
  contacts: { person_id: number; name: string; designation: string | null; email: string | null }[];
  templates: { template_id: number; name: string; category: string }[];
  draft: { contact_id: number | null; to: string; subject: string; body_html: string; documents: EmailDocumentRef[]; left_out: string[] };
}

export interface SendEmailValues {
  request_key: string;
  contact_id?: number;
  to: string;
  cc: string[];
  bcc: string[];
  template_id?: number;
  subject: string;
  body_html: string;
  document_ids: number[];
}

export interface CampaignEmail {
  email_id: number;
  campaign_name: string;
  company_name: string;
  contact_name: string | null;
  from_email: string;
  to_email: string;
  cc: string[];
  bcc: string[];
  subject: string;
  body_html: string;
  template_name: string | null;
  status: 'Sending' | 'Sent' | 'Failed' | 'Bounced';
  error: string | null;
  sent_by_name: string | null;
  at: string;
  documents: (EmailDocumentRef & { version_no: number })[];
}
