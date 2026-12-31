import type { EmailTemplateCategory } from '../../domain/services/email.service';

// ------------------------------------------------------------- mailbox ----

export type MailboxStatus = 'Connected' | 'Reconnect needed' | 'Disconnected';
export interface MailboxRecord {
  emp_id: number;
  email: string;
  secret_enc: string | null;
  status: MailboxStatus;
  last_error: string | null;
  connected_at: Date;
}

export interface EmailSender {
  emp_id: number;
  name: string;
  email: string | null;
}

export interface SalesMailboxRepositoryPort {
  get(empId: number): Promise<MailboxRecord | null>;
  employee(empId: number): Promise<EmailSender>;
  connect(empId: number, email: string, secretEnc: string): Promise<void>;
  needsReconnect(empId: number, reason: string): Promise<void>;
  /** Also removes the stored password. */
  disconnect(empId: number): Promise<void>;
}
export const SALES_MAILBOX_REPOSITORY_PORT_TOKEN = Symbol('SalesMailboxRepositoryPort');

/** Locks and opens the stored mailbox passwords and the keys of WhatsApp. */
export interface MailboxSecretPort {
  readonly ready: boolean;
  seal(text: string, owner: number | 'whatsapp'): string;
  /** Null when it cannot be opened any more, for example after the key was changed. */
  open(sealed: string, owner: number | 'whatsapp'): string | null;
}
export const MAILBOX_SECRET_PORT_TOKEN = Symbol('MailboxSecretPort');

export interface MailboxLogin {
  email: string;
  password: string;
}
export interface OutgoingEmail {
  from_name: string;
  to: string;
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  text: string;
  message_id: string;
  attachments: { file_name: string; mime_type: string; content: Buffer }[];
}
/** `login`: the mailbox refused the password. `unknown`: no answer, so the email may or may not have gone out. */
export type MailProblem = { kind: 'login' | 'refused' | 'offline' | 'unknown'; message: string };

export interface MailServerPort {
  /** The name shown to people, for example "smtp.hostinger.com". */
  readonly host: string;
  check(login: MailboxLogin): Promise<MailProblem | null>;
  send(login: MailboxLogin, email: OutgoingEmail): Promise<MailProblem | null>;
}
export const MAIL_SERVER_PORT_TOKEN = Symbol('MailServerPort');

// ----------------------------------------------------------- templates ----

export interface EmailTemplateData {
  name: string;
  category: EmailTemplateCategory;
  subject: string;
  body_html: string;
  document_ids: number[];
  is_active: boolean;
}
export interface EmailTemplateRow extends EmailTemplateData {
  template_id: number;
  created_at: Date;
  updated_at: Date | null;
  updated_by: string | null;
}

/** A catalogue document with its current file, as an email needs it. */
export interface EmailDocument {
  document_id: number;
  version_id: number;
  name: string;
  file_name: string;
  file_size: number;
  file_type: string;
  mime_type: string;
  file_url: string;
  available_for: 'Email' | 'WhatsApp' | 'Both';
  is_active: boolean;
}

export interface SalesEmailTemplateRepositoryPort {
  list(p: { q?: string; category?: string; is_active?: boolean }): Promise<EmailTemplateRow[]>;
  get(templateId: number): Promise<EmailTemplateRow | null>;
  nameTaken(name: string, exceptId?: number): Promise<boolean>;
  create(d: EmailTemplateData, actorEmpId: number): Promise<number>;
  update(templateId: number, d: EmailTemplateData, actorEmpId: number): Promise<void>;
  documents(ids: number[]): Promise<EmailDocument[]>;
}
export const SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN = Symbol('SalesEmailTemplateRepositoryPort');

// -------------------------------------------------------------- emails ----

export type EmailStatus = 'Sending' | 'Sent' | 'Failed' | 'Bounced';
export interface CampaignEmailRow {
  email_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_name: string;
  contact_name: string | null;
  from_email: string;
  to_email: string;
  cc: string[];
  bcc: string[];
  subject: string;
  template_name: string | null;
  status: EmailStatus;
  error: string | null;
  sent_by: number;
  sent_by_name: string | null;
  at: Date;
  documents: { document_id: number; version_no: number; name: string; file_name: string; file_size: number }[];
}
export interface CampaignEmailDetail extends CampaignEmailRow {
  body_html: string;
}

export interface NewCampaignEmail {
  campaign_id: number;
  campaign_company_id: number;
  company_id: number;
  contact_id: number | null;
  contact_name: string | null;
  from_email: string;
  to_email: string;
  cc: string[];
  bcc: string[];
  subject: string;
  body_html: string;
  template_id: number | null;
  template_name: string | null;
  message_id: string;
  request_key: string;
  sent_by: number;
  documents: { document_id: number; version_id: number }[];
}

export interface SalesCampaignEmailRepositoryPort {
  /** Null when this press of Send was saved before. */
  create(d: NewCampaignEmail): Promise<number | null>;
  byRequest(empId: number, requestKey: string): Promise<{ email_id: number; campaign_company_id: number } | null>;
  /** Also writes the email to the company's normal history, like a call. */
  markSent(emailId: number, note: string): Promise<void>;
  markFailed(emailId: number, error: string): Promise<void>;
  list(campaignCompanyId: number): Promise<CampaignEmailRow[]>;
  get(emailId: number): Promise<CampaignEmailDetail | null>;
  /** Attempts of this person in the last 24 hours that did not fail. */
  countLastDay(empId: number): Promise<number>;
}
export const SALES_CAMPAIGN_EMAIL_REPOSITORY_PORT_TOKEN = Symbol('SalesCampaignEmailRepositoryPort');
