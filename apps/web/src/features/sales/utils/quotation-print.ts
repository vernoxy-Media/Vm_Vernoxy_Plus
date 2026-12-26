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
  'ul',
  'ol',
  'li',
  'span',
  'div',
]);

/**
 * Sanitizes any saved HTML by stripping dangerous tags (`script`, `style`, `iframe`, etc.),
 * removing `on*` event attributes and `javascript:` URIs, and escaping disallowed tags.
 */
export function sanitizeQuotationHtml(raw: string): string {
  if (!raw) return '';
  // Remove dangerous block tags and their contents completely
  let cleaned = raw
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|meta|link|base)[^>]*\/?>/gi, '');

  // Filter remaining tags against allow-list without attributes
  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)(?:\s[^>]*)?>/g, (full, tagName: string) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    if (lower === 'br') return '<br />';
    return isClosing ? `</${lower}>` : `<${lower}>`;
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
  const safeBase = hasHtmlTags ? sanitizeQuotationHtml(raw) : escapeHtml(raw);
  return safeBase
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\r?\n/g, '<br />');
}
