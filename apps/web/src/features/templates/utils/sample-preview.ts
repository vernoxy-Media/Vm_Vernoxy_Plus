import type { TemplatePlaceholderDef } from '../hooks/use-template-master';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const TEMPLATE_SAMPLE_PREVIEW_CSS = `
  .tpl-sample-preview .tpl-sample-placeholder,
  .tpl-sample-preview .tpl-sample-placeholder * {
    color: #475569 !important;
    border-bottom: 1px dashed #94A3B8;
    opacity: 1 !important;
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
  }
  .tpl-sample-preview [style*="background: #0f172a"] .tpl-sample-placeholder,
  .tpl-sample-preview [style*="background: #0f172a"] .tpl-sample-placeholder *,
  .tpl-sample-preview [style*="background:#0f172a"] .tpl-sample-placeholder,
  .tpl-sample-preview [style*="background:#0f172a"] .tpl-sample-placeholder *,
  .tpl-sample-preview [style*="background-color: #0f172a"] .tpl-sample-placeholder,
  .tpl-sample-preview [style*="background-color: #0f172a"] .tpl-sample-placeholder *,
  .tpl-sample-preview [style*="background: rgb(15, 23, 42)"] .tpl-sample-placeholder,
  .tpl-sample-preview [style*="background: rgb(15, 23, 42)"] .tpl-sample-placeholder * {
    color: #E2E8F0 !important;
    border-bottom: 1px dashed #94A3B8;
    opacity: 1 !important;
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
  }
`;

export function renderTemplateSamplePreview(
  html: string,
  placeholders: TemplatePlaceholderDef[],
): string {
  const byKey = new Map(placeholders.map((p) => [p.key, p]));

  return (html || '').replace(/\{\{([^}]+)\}\}/g, (_full, rawKey: string) => {
    const key = rawKey.trim();
    const def = byKey.get(key);
    if (!def) {
      const label = key
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      return `<mark style="background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:4px;font-weight:600;">[${escapeHtml(label)}]</mark>`;
    }
    if (!def.sample_value) {
      return `<mark style="background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:4px;font-weight:600;">[${escapeHtml(def.label)}]</mark>`;
    }
    if (def.raw_html) {
      return def.sample_value.replace(
        /(<td\b[^>]*>)([\s\S]*?)(<\/td>)/gi,
        (_m, open: string, inner: string, close: string) =>
          `${open}<span class="tpl-sample-placeholder">${inner}</span>${close}`,
      );
    }
    return `<span class="tpl-sample-placeholder">${escapeHtml(def.sample_value)}</span>`;
  });
}
