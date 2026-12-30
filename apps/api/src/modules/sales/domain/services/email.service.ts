import { randomUUID } from 'crypto';

export const EMAIL_TEMPLATE_CATEGORIES = ['Introduction', 'Product Demo', 'Follow-up', 'Quotation', 'General'] as const;
export type EmailTemplateCategory = (typeof EMAIL_TEMPLATE_CATEGORIES)[number];

/** The fields a template can hold, written as {{CompanyName}}. The sample is only for the preview. */
export const MERGE_FIELDS = [
  { key: 'CompanyName', label: 'Company name', sample: 'Shree Industries' },
  { key: 'ContactPersonName', label: 'Contact person name', sample: 'Ravi Patel' },
  { key: 'ContactPersonDesignation', label: 'Contact person designation', sample: 'Purchase Manager' },
  { key: 'CompanyPhoneNumber', label: 'Company phone number', sample: '98250 12345' },
  { key: 'CompanyWebsite', label: 'Company website', sample: 'www.example.com' },
  { key: 'EmployeeName', label: 'Employee name', sample: 'Your name' },
  { key: 'EmployeeEmail', label: 'Employee email', sample: 'you@example.com' },
] as const;
export type MergeKey = (typeof MERGE_FIELDS)[number]['key'];
export type MergeValues = Record<MergeKey, string | null>;

export const SUBJECT_MAX = 300;
export const BODY_MAX = 100_000;
export const COPY_MAX = 10;

const FIELD = /\{\{\s*([A-Za-z]+)\s*\}\}/g;
const known = (key: string): MergeKey | null => MERGE_FIELDS.find((f) => f.key.toLowerCase() === key.toLowerCase())?.key ?? null;
export const labelOf = (key: string): string => MERGE_FIELDS.find((f) => f.key === key)?.label ?? key;

export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The names between {{ }}, each once. */
export function fieldsIn(text: string): string[] {
  return [...new Set([...text.matchAll(FIELD)].map((m) => known(m[1]) ?? m[1]))];
}
export const unknownFields = (text: string): string[] => fieldsIn(text).filter((f) => known(f) === null);

/** Puts the real values in. A field without a value stays visible as {{Field}}, so nobody sends "Dear ,". */
export function fillFields(text: string, values: MergeValues, html: boolean): string {
  return text.replace(FIELD, (all, name: string) => {
    const key = known(name);
    const value = key ? values[key]?.trim() : null;
    if (!value) return all;
    return html ? escapeHtml(value) : value.replace(/[\r\n]+/g, ' ');
  });
}

const TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'blockquote', 'hr']);
const VOID = new Set(['br', 'hr']);
const DROP_WITH_CONTENT = /<(script|style|title|textarea|iframe|object|svg|math|template|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

function safeHref(attributes: string): string | null {
  const m = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
  const url = (m?.[1] ?? m?.[2] ?? '').replace(/&amp;/gi, '&').trim();
  return /^(https?:\/\/|mailto:|tel:)[^\s<>"']+$/i.test(url) ? url : null;
}

/**
 * Keeps the simple formatting of the editor and nothing else. Every tag is written again from the list above without
 * its attributes (only a web, mail or phone link keeps its address), and any other "<" becomes text, so no script can get through.
 */
export function cleanEmailHtml(raw: string): string {
  const source = raw.replace(DROP_WITH_CONTENT, '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  let out = '';
  let at = 0;
  const text = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const m of source.matchAll(TAG)) {
    out += text(source.slice(at, m.index));
    at = m.index + m[0].length;
    const tag = m[2].toLowerCase();
    if (!TAGS.has(tag)) continue;
    if (m[1]) out += VOID.has(tag) ? '' : `</${tag}>`;
    else if (tag === 'a') {
      const href = safeHref(m[3]);
      out += href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">` : '<a>';
    } else out += `<${tag}>`;
  }
  return (out + text(source.slice(at))).trim();
}

export function htmlToText(html: string): string {
  return html
    .replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_m, href: string, label: string) => (label.replace(/<[^>]+>/g, '') === href.replace(/&amp;/g, '&') ? label : `${label} (${href})`))
    .replace(/<li>/g, '- ')
    .replace(/<br>|<\/(?:p|li|h1|h2|h3|blockquote)>/g, '\n')
    .replace(/<hr>/g, '\n---\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
export const hasText = (html: string): boolean => htmlToText(html).replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '') !== '';

/** Mail programs drop the look of a web page: the font is set here and an empty line keeps its height. */
export const emailDocument = (html: string): string =>
  `<!DOCTYPE html><html><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#172B4D">${html.replace(/<p><\/p>/g, '<p><br></p>')}</div></body></html>`;

/** One plain address. No display name, comma or line break can get in, so nobody can add a hidden recipient. */
export const isEmailAddress = (s: string): boolean => s.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(s);

export const newMessageId = (from: string): string => `<${randomUUID()}@${from.split('@')[1]}>`;
