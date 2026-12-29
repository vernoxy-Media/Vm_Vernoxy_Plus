/**
 * Pure formatting, placeholder-stripping, and HTML sanitization utilities
 * for Quotation Preview and browser Print-to-PDF.
 */

export function formatIndianCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatPrintDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Removes template placeholders such as `[{Client Name ...}]` or `{{Client Name}}` / `{Client Name}`. */
export function stripPlaceholders(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\[\{[^}]*\}\]/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\{[A-Za-z0-9 _-]{2,40}\}/g, '')
    .trim();
}

export function buildPdfFileName(params: {
  company: string;
  service: string;
  revision: number;
}): string {
  const clean = (s: string, fallback: string) =>
    (s || fallback)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '_');
  const rev = String(params.revision ?? 0).padStart(2, '0');
  return `Quotation_${clean(params.company, 'Client')}_${clean(params.service, 'Service')}_Rev${rev}`;
}

const ALLOWED_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'br',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'span',
  'div',
]);

const ALIGNABLE_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'div', 'li']);
const ALLOWED_ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

/**
 * Sanitizes any saved HTML by stripping dangerous tags (`script`, `style`, `iframe`, etc.),
 * removing `on*` event attributes and `javascript:` URIs, keeping only safe formatting tags
 * and safe `text-align` styles on block elements.
 */
export function sanitizeQuotationHtml(raw: string): string {
  if (!raw) return '';
  // Remove dangerous block tags and their contents completely
  let cleaned = raw
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|meta|link|base|img)[^>]*\/?>/gi, '');

  // Filter remaining tags against allow-list, keeping only safe text-align on block tags
  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)((?:\s+[^>]*)?)>/g, (full, tagName: string, attrStr: string) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    if (lower === 'br') return '<br />';
    if (isClosing) return `</${lower}>`;

    if (ALIGNABLE_TAGS.has(lower) && attrStr) {
      const styleMatch = attrStr.match(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const styleVal = styleMatch?.[1] ?? styleMatch?.[2] ?? '';
      const alignMatch = styleVal.match(/text-align\s*:\s*(left|center|right|justify)\b/i);
      if (alignMatch && ALLOWED_ALIGNMENTS.has(alignMatch[1].toLowerCase())) {
        return `<${lower} style="text-align: ${alignMatch[1].toLowerCase()}">`;
      }
    }
    return `<${lower}>`;
  });

  // Escape bare ampersands that are not already HTML entities
  cleaned = cleaned.replace(/&(?![a-zA-Z0-9#]+;)/g, '&amp;');

  return cleaned;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts saved quotation text (with optional `**bold**` markers or basic allow-listed HTML)
 * into sanitized HTML preserving line breaks and selectable text.
 */
export function renderRichQuotationHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  const hasHtmlTags = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (hasHtmlTags) {
    return sanitizeQuotationHtml(raw)
      .replace(/>\r?\n+</g, '><')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\r?\n/g, '<br />');
  }
  return escapeHtml(raw)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\r?\n/g, '<br />');
}
