import type { ApprovalStatus, MediaKind, WhatsAppStatus, WhatsAppTemplateCategory } from '../../domain/services/whatsapp.service';

// ------------------------------------------------------------- account ----

export type WhatsAppAccountStatus = 'Connected' | 'Reconnect needed' | 'Disconnected';
export interface WhatsAppAccountRecord {
  phone_number_id: string;
  waba_id: string;
  app_id: string;
  display_phone: string | null;
  verified_name: string | null;
  token_enc: string | null;
  app_secret_enc: string | null;
  verify_token: string;
  status: WhatsAppAccountStatus;
  token_expires_at: Date | null;
  last_error: string | null;
  last_webhook_at: Date | null;
  connected_at: Date;
}
export interface NewWhatsAppAccount {
  phone_number_id: string;
  waba_id: string;
  app_id: string;
  display_phone: string;
  verified_name: string;
  token_enc: string;
  app_secret_enc: string;
  token_expires_at: Date | null;
  /** Used only when there is no word yet, so the settings at Meta stay right after a reconnect. */
  verify_token: string;
}

export interface WhatsAppKeys {
  phone_number_id: string;
  waba_id: string;
  app_id: string;
  app_secret: string;
  token: string;
}

/**
 * `login`: the token is no longer accepted. `refused`: WhatsApp said no. `offline`: nothing was sent.
 * `unknown`: no answer, so the message may or may not have gone out.
 */
export interface WhatsAppProblem {
  kind: 'login' | 'refused' | 'offline' | 'unknown';
  message: string;
  code?: number;
}
export type Answer<T> = { ok: T } | { problem: WhatsAppProblem };

export interface WhatsAppFile {
  file_name: string;
  mime_type: string;
  content: Buffer;
}
export type OutgoingWhatsApp = {
  to: string;
  /** Comes back with every status update of this message. */
  reference: string;
  media: { kind: MediaKind; id: string; file_name: string } | null;
} & ({ template: { name: string; language: string; values: string[] } } | { text: string });

/** The WhatsApp Business Platform of Meta. */
export interface WhatsAppServerPort {
  /** Tries the keys and switches on the updates for this app. The field tells which value is wrong. */
  connect(keys: WhatsAppKeys): Promise<{ ok: { display_phone: string; verified_name: string; expires_at: Date | null } } | { problem: WhatsAppProblem; field?: 'app_secret' | 'access_token' | 'phone_number_id' | 'waba_id' }>;
  submitTemplate(keys: WhatsAppKeys, t: { name: string; language: string; text: string; samples: string[]; media: { kind: MediaKind; file: WhatsAppFile } | null }): Promise<Answer<{ id: string; status: string }>>;
  templateStatus(keys: WhatsAppKeys, providerId: string): Promise<Answer<{ status: string; reason: string | null }>>;
  upload(keys: WhatsAppKeys, file: WhatsAppFile): Promise<Answer<string>>;
  send(keys: WhatsAppKeys, m: OutgoingWhatsApp): Promise<Answer<{ id: string; wa_id: string | null }>>;
}
export const WHATSAPP_SERVER_PORT_TOKEN = Symbol('WhatsAppServerPort');

// ----------------------------------------------------------- templates ----

export interface WhatsAppTemplateData {
  name: string;
  category: WhatsAppTemplateCategory;
  language: string;
  body: string;
  document_id: number | null;
  media_kind: MediaKind | null;
  is_active: boolean;
}
export interface WhatsAppTemplateRow extends WhatsAppTemplateData {
  template_id: number;
  provider_name: string | null;
  provider_id: string | null;
  approval_status: ApprovalStatus;
  approval_reason: string | null;
  sent_count: number;
  updated_by: string | null;
  /** Who hears about the decision of Meta. */
  owner_emp_id: number | null;
}
export interface TemplateUseRow {
  message_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_name: string;
  to_phone: string;
  sent_by_name: string | null;
  status: WhatsAppStatus;
  at: Date;
}

export interface SalesWhatsAppTemplateRepositoryPort {
  list(p?: { usable?: boolean }): Promise<WhatsAppTemplateRow[]>;
  get(templateId: number): Promise<WhatsAppTemplateRow | null>;
  byProvider(providerId: string): Promise<WhatsAppTemplateRow | null>;
  nameTaken(name: string, exceptId?: number): Promise<boolean>;
  create(d: WhatsAppTemplateData, actorEmpId: number): Promise<number>;
  /** False when Meta is checking or has approved it meanwhile, and the text is locked. */
  update(templateId: number, d: WhatsAppTemplateData, actorEmpId: number): Promise<boolean>;
  setActive(templateId: number, active: boolean, actorEmpId: number): Promise<void>;
  /** Locks the text for sending it to Meta. False when somebody else did it first. */
  claim(templateId: number, providerName: string, actorEmpId: number): Promise<boolean>;
  submitted(templateId: number, providerId: string): Promise<void>;
  setApproval(templateId: number, status: ApprovalStatus, reason: string | null): Promise<void>;
  /** Newest first. With a manager only the campaigns of that person. */
  uses(templateId: number, managerEmpId?: number): Promise<TemplateUseRow[]>;
}
export const SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN = Symbol('SalesWhatsAppTemplateRepositoryPort');

// ------------------------------------------------------------ messages ----

/** A person on WhatsApp. Meta can leave out the phone number and send only its own id. */
export interface WhatsAppPerson {
  phone?: string | null;
  user_id?: string | null;
}
export interface NewCampaignWhatsApp {
  campaign_id: number;
  campaign_company_id: number;
  company_id: number;
  contact_id: number | null;
  contact_name: string | null;
  to_phone: string;
  body: string;
  template_id: number | null;
  template_name: string | null;
  document_id: number | null;
  version_id: number | null;
  request_key: string;
  sent_by: number;
}
export interface CampaignWhatsAppDetail {
  message_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_name: string;
  contact_name: string | null;
  to_phone: string;
  body: string;
  template_name: string | null;
  status: WhatsAppStatus;
  error: string | null;
  provider_message_id: string | null;
  sent_by: number;
  sent_by_name: string | null;
  at: Date;
  delivered_at: Date | null;
  read_at: Date | null;
  document: { document_id: number; version_no: number; name: string; file_name: string; file_size: number } | null;
  replies: { reply_id: number; from_name: string | null; body: string; received_at: Date }[];
}

export interface StatusUpdate {
  /** Our own number of the message with its request key, or the id WhatsApp gave it. */
  message_id?: number;
  request_key?: string;
  provider_message_id?: string | null;
  status: Exclude<WhatsAppStatus, 'Sending'>;
  at: Date;
  error?: string | null;
}
export interface NewWhatsAppReply {
  provider_message_id: string;
  /** The message that was answered, when WhatsApp says so. */
  answers: string | null;
  person: WhatsAppPerson;
  from_name: string | null;
  kind: string;
  body: string;
  received_at: Date;
}

export interface SalesWhatsAppRepositoryPort {
  account(): Promise<WhatsAppAccountRecord | null>;
  connect(a: NewWhatsAppAccount, actorEmpId: number): Promise<void>;
  needsReconnect(reason: string): Promise<void>;
  /** Also removes the stored keys. */
  disconnect(actorEmpId: number): Promise<void>;
  webhookSeen(): Promise<void>;

  /** Null when this press of Send was saved before. */
  create(d: NewCampaignWhatsApp): Promise<number | null>;
  byRequest(empId: number, requestKey: string): Promise<{ message_id: number; campaign_company_id: number } | null>;
  get(messageId: number): Promise<CampaignWhatsAppDetail | null>;
  /** The result is not known yet: the message stays "Sending" with this note. */
  note(messageId: number, text: string): Promise<void>;
  /**
   * Moves the status forward, in any order of the updates. An accepted message is written to the normal history of the
   * company, and leaves it again when it fails later. Null when the message is not ours.
   */
  applyStatus(u: StatusUpdate): Promise<{ to_phone: string; template_id: number | null } | null>;

  person(p: WhatsAppPerson): Promise<{ last_reply_at: Date | null; opted_out_at: Date | null }>;
  /** Keeps the ids of a person together. */
  remember(p: WhatsAppPerson, change?: { replied_at?: Date; opted_out?: Date | null }): Promise<void>;
  lastReplies(p: WhatsAppPerson, limit: number): Promise<{ body: string; received_at: Date }[]>;
  replyKnown(providerMessageId: string): Promise<boolean>;
  /** Null when it was saved before. The campaign is empty when we never wrote to this person. */
  saveReply(r: NewWhatsAppReply): Promise<{ campaign_id: number | null; company_name: string | null; notify_emp_id: number | null } | null>;
}
export const SALES_WHATSAPP_REPOSITORY_PORT_TOKEN = Symbol('SalesWhatsAppRepositoryPort');
