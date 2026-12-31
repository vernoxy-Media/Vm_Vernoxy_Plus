import { DocumentFileType, extensionOf } from './document-file.service';
import { fieldsIn, fillFields, MERGE_FIELDS, MergeValues } from './email.service';

export const WHATSAPP_TEMPLATE_CATEGORIES = ['Introduction', 'Product Demo', 'Follow-up', 'General'] as const;
export type WhatsAppTemplateCategory = (typeof WHATSAPP_TEMPLATE_CATEGORIES)[number];
export const WHATSAPP_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'mr', label: 'Marathi' },
] as const;

/** Limits of WhatsApp: the text of a template or under a file, and a message of text only. */
export const TEMPLATE_TEXT_MAX = 1024;
export const CAPTION_MAX = 1024;
export const MESSAGE_MAX = 4096;
/** After a customer writes, any text can be sent for this long. Outside it WhatsApp takes only approved templates. */
export const REPLY_WINDOW_MS = 24 * 3600_000;

export type MediaKind = 'image' | 'video' | 'document';
export const mediaKind = (type: DocumentFileType | string): MediaKind => (type === 'Image' ? 'image' : type === 'Video' ? 'video' : 'document');

/** A template takes fewer kinds of files than a normal message. */
export const templateMediaProblem = (fileName: string): string | null =>
  ['jpg', 'jpeg', 'png', 'mp4', 'pdf'].includes(extensionOf(fileName)) ? null : 'A WhatsApp template can hold a PDF, a JPG or PNG image, or an MP4 video.';

/**
 * The number as WhatsApp wants it: only digits, with the country code. A number without a country code is Indian.
 * Null when it cannot be a phone number.
 */
export function whatsappNumber(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim();
  if (!text || /[^\d\s()+.-]/.test(text)) return null;
  const international = /^(\+|00)/.test(text);
  const digits = text.replace(/\D/g, '').replace(international ? /^00/ : /^0(?=\d{10}$)/, '');
  if (international) return /^[1-9]\d{7,14}$/.test(digits) && (!digits.startsWith('91') || digits.length === 12) ? digits : null;
  if (/^[1-9]\d{9}$/.test(digits)) return `91${digits}`;
  return /^91[1-9]\d{9}$/.test(digits) ? digits : null;
}
/** "919825012345" -> "+91 98250 12345" */
export const showNumber = (digits: string): string => (/^91\d{10}$/.test(digits) ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`);

const cleanLines = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export const cleanMessage = (s: string): string => cleanLines(s);

/** WhatsApp refuses a field value with a line break, a tab or many spaces. */
export const cleanValue = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

/** Why WhatsApp would refuse this template text, or null. */
export function templateTextProblem(body: string): string | null {
  if (!body) return 'Please fill this field.';
  if (body.length > TEMPLATE_TEXT_MAX) return `Use at most ${TEMPLATE_TEXT_MAX} characters.`;
  if (/^\{\{[^}]*\}\}/.test(body) || /\{\{[^}]*\}\}[\s.,!?;:\-_*~]*$/.test(body)) return 'WhatsApp does not accept a text that starts or ends with a field. Write a word before and after it.';
  if (/\}\}\s*\{\{/.test(body)) return 'WhatsApp does not accept two fields next to each other. Write something between them.';
  if (/\{\{|\}\}/.test(body.replace(/\{\{\s*[A-Za-z]+\s*\}\}/g, ''))) return 'Curly brackets are only for fields. Choose a field with "Insert field".';
  return null;
}

/** WhatsApp numbers the fields: "Dear {{ContactPersonName}}" becomes "Dear {{1}}" with the list of what 1, 2, … are. */
export function toProviderText(body: string): { text: string; keys: string[] } {
  const keys: string[] = [];
  const text = body.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (all) => `{{${keys.push(fieldsIn(all)[0])}}}`);
  return { text, keys };
}

export const SAMPLE_VALUES = Object.fromEntries(MERGE_FIELDS.map((f) => [f.key, f.sample])) as MergeValues;
export const fillMessage = (body: string, values: Record<string, string | null>): string => fillFields(body, values as MergeValues, false);

/** A new name for every submission: WhatsApp keeps a rejected or deleted name for weeks. */
export const providerName = (name: string, stamp: number): string =>
  `${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'template'}_${stamp.toString(36)}`;

// ------------------------------------------------------------- status ----

export type WhatsAppStatus = 'Sending' | 'Sent' | 'Delivered' | 'Read' | 'Failed';
const ORDER: WhatsAppStatus[] = ['Sending', 'Sent', 'Delivered', 'Read'];

/** Meta can send the updates in any order, and twice. A status only goes forward, and a delivered message cannot fail any more. */
export function canMove(from: WhatsAppStatus, to: WhatsAppStatus): boolean {
  if (to === 'Failed') return from === 'Sending' || from === 'Sent';
  if (from === 'Failed') return false;
  return ORDER.indexOf(to) > ORDER.indexOf(from);
}

export type ApprovalStatus = 'Draft' | 'Pending' | 'Approved' | 'Rejected' | 'Paused';
/** The word Meta uses for a template, in ours. Null when nothing changes. */
export function approvalFrom(event: string): ApprovalStatus | null {
  switch (event.toUpperCase()) {
    case 'APPROVED': case 'REINSTATED': case 'UNARCHIVED': return 'Approved';
    case 'PENDING': case 'IN_APPEAL': return 'Pending';
    case 'REJECTED': return 'Rejected';
    case 'PAUSED': case 'DISABLED': case 'ARCHIVED': case 'DELETED': case 'PENDING_DELETION': case 'LIMIT_EXCEEDED': return 'Paused';
    default: return null;
  }
}
const REASONS: Record<string, string> = {
  INVALID_FORMAT: 'The format is not right, for example the place of a field.',
  TAG_CONTENT_MISMATCH: 'The text does not fit the marketing category.',
  INCORRECT_CATEGORY: 'The text does not fit the marketing category.',
  ABUSIVE_CONTENT: 'The text breaks a content rule of WhatsApp.',
  PROMOTIONAL: 'The text breaks a content rule of WhatsApp.',
  SCAM: 'WhatsApp thinks the text looks like a scam.',
};
export function approvalReason(event: string, reason?: string | null, details?: string | null): string | null {
  if (details) return details.slice(0, 500);
  if (reason && reason.toUpperCase() !== 'NONE') return REASONS[reason.toUpperCase()] ?? `Meta says: ${reason.toLowerCase().replace(/_/g, ' ')}.`;
  switch (event.toUpperCase()) {
    case 'PAUSED': return 'WhatsApp paused this template for a while, because customers did not like it.';
    case 'DISABLED': return 'WhatsApp switched this template off, because customers did not like it.';
    case 'ARCHIVED': return 'WhatsApp put this template away, because it was not used for a long time.';
    case 'DELETED': case 'PENDING_DELETION': return 'The template was deleted in WhatsApp Manager.';
    case 'LIMIT_EXCEEDED': return 'The WhatsApp account has reached its limit of templates.';
    case 'REJECTED': return 'Meta gave no reason.';
    default: return null;
  }
}

/** Error numbers of Meta that need plain words. */
const CODES: Record<number, string> = {
  131026: 'The message could not be delivered. The number may not be on WhatsApp.',
  131047: 'More than 24 hours have passed since the customer last wrote. Send an approved template.',
  131049: 'WhatsApp did not deliver it, to keep this customer from getting too many marketing messages. Try again after a day.',
  131050: 'This person has stopped marketing messages from your company.',
  131042: 'There is a payment problem with the WhatsApp Business account. Ask your Admin.',
  131031: 'The WhatsApp Business account is locked. Ask your Admin.',
  131048: 'WhatsApp has limited this number, because too many people blocked or reported it. Try again later.',
  131056: 'Too many messages to this person in a short time. Try again in a few minutes.',
  130429: 'Too many messages at once. Try again in a minute.',
  131053: 'WhatsApp did not accept the file.',
  132000: 'The template does not match the one Meta approved. Send it for approval again.',
  132001: 'Meta does not know this template. Send it for approval again.',
  132015: 'WhatsApp has paused this template.',
  132016: 'WhatsApp has switched this template off.',
  133010: 'The WhatsApp number is not registered for the Cloud API yet. Your Admin can do it in WhatsApp Manager.',
  190: 'Meta no longer accepts the saved access token. Ask your Admin to connect WhatsApp again.',
};
export const OPTED_OUT_CODE = 131050;
export const PAUSED_CODES = [132001, 132015, 132016];
export const errorText = (code: number | undefined, message: string | undefined): string =>
  ((code !== undefined && CODES[code]) || `WhatsApp did not accept it${message ? `: ${message}` : '.'}`).slice(0, 500);

/** Does a reply ask us to stop, or allow us to write again? */
export function preferenceIn(text: string): 'stop' | 'resume' | null {
  const word = text.trim().toLowerCase().replace(/[\s.!]+$/g, '').replace(/\s+/g, ' ');
  if (['stop', 'unsubscribe', 'stop promotions', 'opt out'].includes(word)) return 'stop';
  return ['start', 'subscribe', 'resume'].includes(word) ? 'resume' : null;
}

export const windowUntil = (lastReplyAt: Date | null, now = Date.now()): Date | null => {
  const until = lastReplyAt ? lastReplyAt.getTime() + REPLY_WINDOW_MS : 0;
  return until > now ? new Date(until) : null;
};
