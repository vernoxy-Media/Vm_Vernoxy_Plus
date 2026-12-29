const ALLOWED_TAGS = new Set([
  'div',
  'span',
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ul',
  'ol',
  'li',
  'table',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
]);

const VOID_TAGS = new Set(['br', 'hr', 'col']);

const DANGEROUS_STYLE_RE = /(?:expression\s*\(|url\s*\(|javascript:|vbscript:|data:|@import|-moz-binding|behavior\s*:)/i;

function sanitizeStyleAttribute(rawStyle: string): string {
  if (!rawStyle || DANGEROUS_STYLE_RE.test(rawStyle)) {
    return '';
  }
  const safeParts = rawStyle
    .split(';')
    .map((part) => part.trim())
    .filter((part) => {
      if (!part) return false;
      const colonIdx = part.indexOf(':');
      if (colonIdx <= 0) return false;
      const prop = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      if (!/^[a-z-]+$/.test(prop)) return false;
      if (!val || DANGEROUS_STYLE_RE.test(val)) return false;
      return true;
    });
  return safeParts.join('; ');
}

function extractSafeAttributes(tagName: string, attrString: string): string {
  const attrs: string[] = [];
  const styleMatch = attrString.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (styleMatch) {
    const cleanStyle = sanitizeStyleAttribute(styleMatch[1] ?? styleMatch[2] ?? '');
    if (cleanStyle) {
      attrs.push(`style="${cleanStyle.replace(/"/g, '&quot;')}"`);
    }
  }

  if (tagName === 'span') {
    const classMatch = attrString.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (classMatch) {
      const classes = (classMatch[1] ?? classMatch[2] ?? '')
        .split(/\s+/)
        .filter((c) => c === 'tpl-sample-placeholder');
      if (classes.length > 0) {
        attrs.push(`class="${classes.join(' ')}"`);
      }
    }
  }

  if (tagName === 'td' || tagName === 'th') {
    const colspanMatch = attrString.match(/\bcolspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
    if (colspanMatch) {
      const val = colspanMatch[1] ?? colspanMatch[2] ?? colspanMatch[3];
      attrs.push(`colspan="${val}"`);
    }
    const rowspanMatch = attrString.match(/\browspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
    if (rowspanMatch) {
      const val = rowspanMatch[1] ?? rowspanMatch[2] ?? rowspanMatch[3];
      attrs.push(`rowspan="${val}"`);
    }
  }

  if (['td', 'th', 'p', 'div', 'h1', 'h2', 'h3', 'h4'].includes(tagName)) {
    const alignMatch = attrString.match(/\balign\s*=\s*(?:"(left|right|center|justify)"|'(left|right|center|justify)')/i);
    if (alignMatch) {
      const val = (alignMatch[1] ?? alignMatch[2]).toLowerCase();
      attrs.push(`align="${val}"`);
    }
  }

  return attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
}

/**
 * True when the format has something to print. An empty editor still sends markup ("<p></p>", an empty table,
 * &nbsp;), so the text is checked and not the length of the HTML.
 */
export function hasTemplateContent(html: string | null | undefined): boolean {
  if (!html) return false;
  return (
    html
      .replace(/<[^>]*>/g, '')
      .replace(/&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|shy|#0*160|#x0*a0);/gi, '')
      .replace(/[\s\u00A0\u200B-\u200D\u2060\uFEFF]/g, '').length > 0
  );
}

/**
 * Sanitizes template HTML on save:
 * - Removes dangerous tags and their bodies (script, style, iframe, object, embed, svg, math, form, etc.)
 * - Strips event handlers (on*) and URL attributes (href, src)
 * - Allows only safe document/table formatting tags and safe inline styles
 */
export function sanitizeTemplateHtml(raw: string): string {
  if (!raw) return '';

  let cleaned = raw
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|meta|link|base|img|form|input|button|textarea|select)[^>]*\/?>/gi,
      '',
    );

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)((?:\s+[^>]*)?)\s*\/?>/g, (full, tagName: string, attrString: string) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    if (isClosing) {
      return VOID_TAGS.has(lower) ? '' : `</${lower}>`;
    }
    if (VOID_TAGS.has(lower)) {
      return `<${lower} />`;
    }
    const safeAttrs = extractSafeAttributes(lower, attrString || '');
    return `<${lower}${safeAttrs}>`;
  });

  return cleaned.trim();
}
