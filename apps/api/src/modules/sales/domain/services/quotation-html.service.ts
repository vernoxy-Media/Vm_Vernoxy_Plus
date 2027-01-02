import { Quotation } from '../entities/quotation';

export interface QuotationPdfAssets {
  logoDataUri: string;
  coverPhotoDataUri?: string;
  aboutPhotoDataUri?: string;
}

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

export function buildQuotationFileName(params: {
  offerNumber: string;
  clientName: string;
}): string {
  const clean = (s: string, fallback: string) => {
    const cleaned = (s || fallback)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/[^A-Za-z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
  };
  return `Quotation_${clean(params.offerNumber, 'Quote')}_${clean(params.clientName, 'Client')}`;
}

export function buildPdfFileName(params: {
  company: string;
  service: string;
  revision: number;
  offerNumber?: string;
}): string {
  if (params.offerNumber) {
    return buildQuotationFileName({
      offerNumber: params.offerNumber,
      clientName: params.company,
    });
  }
  const clean = (s: string, fallback: string) => {
    const cleaned = (s || fallback)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/[^A-Za-z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
  };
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
 * Sanitizes saved HTML by stripping dangerous tags (`script`, `style`, `iframe`, `svg`, etc.),
 * removing all attributes except safe `text-align` on block tags, and keeping only safe formatting tags.
 */
export function sanitizeQuotationHtml(raw: string): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|meta|link|base|img)[^>]*\/?>/gi,
      '',
    );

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

export function extractMajorServiceTitles(raw: string): string[] {
  const withBulletLi = raw.replace(/<li(?:\s[^>]*)?>/gi, '\n• ');
  const plain = withBulletLi
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\*\*/g, '');
  const matches = plain
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[•●\-*]/.test(l))
    .map((l) => l.replace(/^[•●\-*]\s*/, '').trim())
    .filter(Boolean);
  if (matches.length >= 3) {
    return matches.slice(0, 9);
  }
  return [];
}

const SERVICE_CARD_ICONS = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 16 12 10 15 10 9"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
];

const PDF_STYLES = `
@page {
  size: A4 portrait;
  margin: 16mm 14mm 16mm 14mm;
}

@page fullbleed {
  size: A4 portrait;
  margin: 0;
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  font-family: 'Segoe UI', 'Calibri', 'Carlito', Arial, sans-serif;
  color: #111827;
  line-height: 1.42;
  font-size: 10.5pt;
}

.q-sheet {
  width: 100%;
  margin: 0;
  padding: 0;
  background: #ffffff;
  position: relative;
}

.q-watermark {
  display: flex;
  position: fixed;
  inset: 0;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 0;
  opacity: 0.06;
}

/* ---- PAGE 1: COVER PAGE (Full Bleed) ---- */
.q-cover-page {
  page: fullbleed;
  position: relative;
  z-index: 2;
  width: 210mm;
  height: 297mm;
  overflow: hidden;
  background: linear-gradient(155deg, #ffffff 0%, #f8fafc 60%, #f1f5f9 100%);
  break-after: page;
  page-break-after: always;
}

.q-cover-bg-poly {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.q-cover-photo-wrap {
  position: absolute;
  top: 26mm;
  right: 0;
  width: 96mm;
  height: 132mm;
  z-index: 1;
  clip-path: polygon(32% 0%, 100% 0%, 100% 100%, 0% 42%);
  background: #e2e8f0;
  overflow: hidden;
}

.q-cover-photo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.q-cover-top-accent {
  position: absolute;
  top: 0;
  right: 12mm;
  width: 58mm;
  height: 44mm;
  background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
  clip-path: polygon(55% 0%, 88% 0%, 26% 100%, 0% 100%);
  z-index: 2;
}

.q-cover-inner {
  position: relative;
  z-index: 3;
  padding: 12mm 14mm 18mm 14mm;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.q-brand-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.q-brand-title {
  font-size: 21pt;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #111827;
  line-height: 1;
}

.q-brand-sub {
  font-size: 7.2pt;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #334155;
  margin-top: 3px;
}

.q-cover-hero {
  margin-top: 12mm;
  max-width: 112mm;
}

.q-cover-kicker {
  font-size: 23pt;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.05;
  letter-spacing: 0.01em;
}

.q-cover-main-title {
  font-size: 33pt;
  font-weight: 900;
  color: #0353a4;
  line-height: 1.02;
  letter-spacing: 0.01em;
}

.q-cyan-bar {
  width: 44mm;
  height: 3px;
  background: linear-gradient(90deg, #00b4d8 0%, #38bdf8 100%);
  margin: 4mm 0;
}

.q-cover-for {
  font-size: 12pt;
  font-weight: 600;
  color: #334155;
  letter-spacing: 0.04em;
}

.q-cover-subject {
  font-size: 14.5pt;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.25;
  margin-top: 1.5mm;
}

.q-cover-pillars {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-top: 13mm;
  max-width: 126mm;
}

.q-pillar {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 2mm 2mm;
  border-right: 1px solid #cbd5e1;
}

.q-pillar:last-child {
  border-right: none;
}

.q-pillar svg {
  width: 24px;
  height: 24px;
  margin-bottom: 5px;
}

.q-pillar-text {
  font-size: 8.5pt;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.2;
}

.q-kind-attn-banner {
  margin-top: 10mm;
  margin-left: -14mm;
  padding: 5.5mm 18mm 5.5mm 18mm;
  width: 148mm;
  background: linear-gradient(90deg, #003566 0%, #004e89 100%);
  color: #ffffff;
  position: relative;
  clip-path: polygon(0 0, 100% 0, 91% 100%, 0 100%);
  border-left: 4.5mm solid #00b4d8;
}

.q-kind-attn-line1 {
  font-size: 11.5pt;
  font-weight: 600;
  color: #e2e8f0;
}

.q-kind-attn-company {
  font-size: 13.5pt;
  font-weight: 800;
  color: #ffffff;
  margin-top: 1.5mm;
}

.q-kind-attn-loc {
  font-size: 10.5pt;
  font-weight: 500;
  color: #cbd5e1;
  margin-top: 1mm;
}

.q-offer-card {
  margin-top: 8mm;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 4mm 5mm;
  display: grid;
  grid-template-columns: 1.6fr 0.9fr 0.6fr;
  gap: 10px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
}

.q-offer-col {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-right: 1px solid #e2e8f0;
  padding-right: 8px;
}

.q-offer-col:last-child {
  border-right: none;
  padding-right: 0;
}

.q-offer-col svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  margin-top: 2px;
}

.q-offer-label {
  font-size: 8.5pt;
  font-weight: 800;
  color: #0353a4;
  letter-spacing: 0.03em;
}

.q-offer-val {
  font-size: 9.2pt;
  font-weight: 600;
  color: #1e293b;
  margin-top: 2px;
  word-break: break-word;
}

.q-prepared-wrap {
  margin-top: 7mm;
}

.q-prepared-heading {
  font-size: 13pt;
  font-weight: 800;
  color: #0353a4;
  margin-bottom: 2.5mm;
}

.q-prepared-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  overflow: hidden;
  background: #ffffff;
  font-size: 9.5pt;
}

.q-prepared-table th {
  background: #dbeafe;
  color: #0f172a;
  font-weight: 700;
  padding: 6px 10px;
  text-align: left;
  border-bottom: 1px solid #cbd5e1;
}

.q-prepared-table td {
  padding: 7px 10px;
  color: #1e293b;
  font-weight: 600;
}

.q-cover-footer {
  margin-top: auto;
  padding-top: 5mm;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 9pt;
  font-weight: 600;
  color: #0f172a;
}

.q-cover-footer-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.q-cover-footer-item svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.q-cover-bottom-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 13mm;
  z-index: 2;
  pointer-events: none;
}

/* ---- PAGE 2: ABOUT US & OUR MAJOR SERVICES (Full Bleed) ---- */
.q-about-page {
  page: fullbleed;
  position: relative;
  z-index: 2;
  width: 210mm;
  height: 297mm;
  overflow: hidden;
  background: #ffffff;
  break-after: page;
  page-break-after: always;
}

.q-about-arc-bg {
  position: absolute;
  top: -12mm;
  right: -14mm;
  width: 122mm;
  height: 126mm;
  border-radius: 50%;
  background: linear-gradient(135deg, #bae6fd 0%, #38bdf8 50%, #0284c7 100%);
  z-index: 0;
}

.q-about-photo-circle {
  position: absolute;
  top: -4mm;
  right: -6mm;
  width: 112mm;
  height: 112mm;
  border-radius: 50%;
  overflow: hidden;
  border: 6px solid #ffffff;
  box-shadow: 0 12px 30px rgba(2, 132, 199, 0.18);
  z-index: 1;
  background: #e2e8f0;
}

.q-about-photo-circle img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.q-about-inner {
  position: relative;
  z-index: 2;
  padding: 12mm 14mm 24mm 14mm;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.q-about-text-col {
  margin-top: 10mm;
  width: 92mm;
}

.q-section-display-title {
  font-size: 21pt;
  font-weight: 900;
  letter-spacing: 0.01em;
  color: #0f172a;
  line-height: 1.1;
}

.q-section-display-title span {
  color: #0369a1;
}

.q-about-body {
  font-size: 10pt;
  line-height: 1.5;
  color: #1e293b;
  margin-top: 3mm;
}

.q-services-section {
  margin-top: 14mm;
}

.q-services-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 11px;
  margin-top: 4mm;
}

.q-service-card {
  display: flex;
  align-items: center;
  gap: 9px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 10px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
  min-height: 22mm;
}

.q-service-card-icon {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-right: 7px;
  border-right: 1px solid #e2e8f0;
}

.q-service-card-icon svg {
  width: 22px;
  height: 22px;
}

.q-service-card-label {
  font-size: 8.6pt;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.25;
}

.q-about-wave {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 24mm;
  z-index: 1;
  pointer-events: none;
}

/* ---- PAGES 3+: CONTENT SECTIONS ---- */
.q-section-page {
  position: relative;
  z-index: 1;
  padding-top: 2mm;
}

.q-section-page + .q-section-page {
  break-before: page;
  page-break-before: always;
}

.q-heading-blue {
  color: #2f75b5;
  font-weight: 700;
  break-after: avoid;
  page-break-after: avoid;
}

.q-sub-heading {
  color: #111827;
  font-weight: 700;
  break-after: avoid;
  page-break-after: avoid;
}

.q-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10.5pt;
}

.q-table th,
.q-table td {
  border: 1px solid #1f2937;
  padding: 6px 8px;
  vertical-align: top;
  text-align: left;
}

.q-table thead {
  display: table-header-group;
}

.q-table th {
  background-color: #d9d9d9;
  font-weight: 700;
  color: #111827;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.q-table tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.q-keep-together {
  break-inside: avoid;
  page-break-inside: avoid;
}

.q-rich-block {
  font-size: 10.5pt;
  line-height: 1.45;
  color: #111827;
  word-break: break-word;
}

.q-rich-block p,
.q-about-body p {
  margin: 0 0 6px 0;
}

.q-rich-block p:last-child,
.q-about-body p:last-child {
  margin-bottom: 0;
}

.q-rich-block h1,
.q-about-body h1 {
  font-size: 15pt;
  font-weight: 700;
  margin: 8px 0 4px 0;
  line-height: 1.25;
}

.q-rich-block h2,
.q-about-body h2 {
  font-size: 13pt;
  font-weight: 700;
  margin: 7px 0 4px 0;
  line-height: 1.25;
}

.q-rich-block h3,
.q-about-body h3 {
  font-size: 11.5pt;
  font-weight: 700;
  margin: 6px 0 3px 0;
  line-height: 1.3;
}

.q-rich-block h4,
.q-about-body h4 {
  font-size: 10.5pt;
  font-weight: 700;
  margin: 5px 0 3px 0;
}

.q-rich-block ul,
.q-about-body ul {
  list-style-type: disc;
  padding-left: 18px;
  margin: 4px 0 6px 0;
}

.q-rich-block ol,
.q-about-body ol {
  list-style-type: decimal;
  padding-left: 18px;
  margin: 4px 0 6px 0;
}

.q-rich-block li,
.q-about-body li {
  margin-bottom: 2px;
}

.q-rich-block li p,
.q-about-body li p {
  margin: 0;
}
`;

export function buildQuotationPdfHtml(
  q: Quotation,
  assetsOrLogo: string | QuotationPdfAssets,
): string {
  const assets: QuotationPdfAssets =
    typeof assetsOrLogo === 'string' ? { logoDataUri: assetsOrLogo } : assetsOrLogo;

  const fileName = buildPdfFileName({
    company: q.kind_attn_company_name,
    service: q.service_type,
    revision: q.revision,
  });

  const cleanClientName = stripPlaceholders(q.kind_attn_client_name);
  const cleanCompanyName = stripPlaceholders(q.kind_attn_company_name);
  const cleanLocation = stripPlaceholders(q.kind_attn_location);
  const cleanContactPerson = stripPlaceholders(q.contact_person);
  const attnPerson = cleanClientName || cleanContactPerson;

  const hasNumericAmounts = q.items.some(
    (it) =>
      (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) ||
      Boolean(it.amount_note && /^\d+(\.\d+)?$/.test(it.amount_note.trim())),
  );
  const numericTotal = q.items.reduce((sum, it) => {
    if (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) {
      return sum + Number(it.amount);
    }
    const note = it.amount_note?.trim() ?? '';
    if (note && /^\d+(\.\d+)?$/.test(note)) {
      return sum + Number(note);
    }
    return sum;
  }, 0);
  const gstPercent = Number(q.gst_percent ?? 0);
  const gstAmount = Math.round(numericTotal * gstPercent) / 100;
  const grandTotal = Math.round((numericTotal + gstAmount) * 100) / 100;

  const hasAboutOrServices = Boolean(q.about_us?.trim() || q.major_services?.trim());
  const hasProjectOverview = Boolean(
    q.system_overview?.trim() || q.key_highlights?.trim() || q.objective?.trim(),
  );
  const hasItems = q.items.length > 0;
  const hasTerms = Boolean(q.terms_and_conditions?.trim());
  const hasSignature = Boolean(q.signature_block?.trim());

  const brandBlockHtml = `
    <div class="q-brand-row">
      ${assets.logoDataUri ? `<img src="${assets.logoDataUri}" alt="Vernoxy Media" style="height: 44px; width: auto; object-fit: contain;" />` : ''}
      <div>
        <div class="q-brand-title">VERNOXY</div>
        <div class="q-brand-sub">IDEA · EXECUTION · RESULT</div>
      </div>
    </div>
  `;

  const watermarkHtml = assets.logoDataUri
    ? `<div class="q-watermark" aria-hidden="true"><img src="${assets.logoDataUri}" alt="" style="width: 110mm; height: auto; object-fit: contain;" /></div>`
    : '';

  const serviceTitles = q.major_services?.trim() ? extractMajorServiceTitles(q.major_services) : [];
  const majorServicesHtml =
    serviceTitles.length > 0
      ? `<div class="q-services-grid">
          ${serviceTitles
            .map(
              (title, idx) => `
              <div class="q-service-card">
                <div class="q-service-card-icon">${SERVICE_CARD_ICONS[idx % SERVICE_CARD_ICONS.length]}</div>
                <div class="q-service-card-label">${escapeHtml(title)}</div>
              </div>`,
            )
            .join('')}
        </div>`
      : q.major_services?.trim()
        ? `<div class="q-rich-block" style="margin-top: 4mm;">${renderRichQuotationHtml(q.major_services)}</div>`
        : '';

  const aboutPageHtml = hasAboutOrServices
    ? `<section class="q-about-page">
        <div class="q-about-arc-bg"></div>
        ${
          assets.aboutPhotoDataUri
            ? `<div class="q-about-photo-circle"><img src="${assets.aboutPhotoDataUri}" alt="Vernoxy Office" /></div>`
            : ''
        }
        <div class="q-about-inner">
          ${brandBlockHtml}
          ${
            q.about_us?.trim()
              ? `<div class="q-about-text-col">
                  <div class="q-section-display-title">ABOUT <span>US</span></div>
                  <div class="q-cyan-bar" style="width: 24mm; margin: 3mm 0;"></div>
                  <div class="q-about-body">${renderRichQuotationHtml(q.about_us)}</div>
                </div>`
              : ''
          }
          ${
            q.major_services?.trim()
              ? `<div class="q-services-section">
                  <div class="q-section-display-title">OUR MAJOR <span>SERVICES</span></div>
                  <div class="q-cyan-bar" style="width: 24mm; margin: 3mm 0;"></div>
                  ${majorServicesHtml}
                </div>`
              : ''
          }
        </div>
        <svg class="q-about-wave" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="vernoxyWave" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#7dd3fc" />
              <stop offset="50%" stop-color="#0284c7" />
              <stop offset="100%" stop-color="#0353a4" />
            </linearGradient>
          </defs>
          <path d="M0,40 C260,115 640,-10 1000,45 L1000,120 L0,120 Z" fill="url(#vernoxyWave)" opacity="0.35" />
          <path d="M0,65 C300,125 680,10 1000,60 L1000,120 L0,120 Z" fill="url(#vernoxyWave)" />
        </svg>
      </section>`
    : '';

  const projectOverviewHtml = hasProjectOverview
    ? `<section class="q-section-page">
        <h2 class="q-heading-blue" style="font-size: 13pt; margin: 0 0 14px 0;">${escapeHtml(q.title)}</h2>
        ${
          q.system_overview?.trim()
            ? `<div style="margin-bottom: 16px;">
                <h3 class="q-sub-heading" style="font-size: 11.5pt; margin: 0 0 8px 0;">System Over View</h3>
                <div class="q-rich-block">${renderRichQuotationHtml(q.system_overview)}</div>
              </div>`
            : ''
        }
        ${
          q.key_highlights?.trim()
            ? `<div style="margin-bottom: 16px;">
                <h3 class="q-sub-heading" style="font-size: 11.5pt; margin: 0 0 8px 0;">Key Highlights:</h3>
                <div class="q-rich-block">${renderRichQuotationHtml(q.key_highlights)}</div>
              </div>`
            : ''
        }
        ${
          q.objective?.trim()
            ? `<div>
                <h3 class="q-sub-heading" style="font-size: 11.5pt; margin: 0 0 8px 0;">Objective:</h3>
                <div class="q-rich-block">${renderRichQuotationHtml(q.objective)}</div>
              </div>`
            : ''
        }
      </section>`
    : '';

  const itemsRowsHtml = q.items
    .map((item) => {
      const hasNum =
        item.amount !== null && item.amount !== undefined && !Number.isNaN(Number(item.amount));
      const amountText = hasNum
        ? `${formatIndianCurrency(Number(item.amount))}${
            item.amount_note ? ` (${item.amount_note})` : ''
          }`
        : item.amount_note || '';
      return `<tr>
        <td>${item.sr_no}</td>
        <td>
          <div style="font-weight: 700; margin-bottom: 3px;">${escapeHtml(item.service_name)}</div>
          ${
            item.description?.trim()
              ? `<div class="q-rich-block" style="margin-bottom: 6px;">${renderRichQuotationHtml(item.description)}</div>`
              : ''
          }
          ${
            item.key_features?.trim()
              ? `<div style="margin-top: 4px;">
                  <div style="font-weight: 700; margin-bottom: 2px;">Key Features:</div>
                  <div class="q-rich-block">${renderRichQuotationHtml(item.key_features)}</div>
                </div>`
              : ''
          }
        </td>
        <td>${escapeHtml(item.unit || '')}</td>
        <td style="font-weight: ${hasNum || item.amount_note ? 700 : 400};">${escapeHtml(amountText)}</td>
      </tr>`;
    })
    .join('');

  const commercialHtml = hasItems
    ? `<section class="q-section-page">
        <h2 style="text-align: center; font-size: 13pt; font-weight: 700; margin: 0 0 14px 0; color: #111827; break-after: avoid;">
          Commercial
        </h2>
        <table class="q-table">
          <thead>
            <tr>
              <th style="width: 8%;">Sr. No</th>
              <th style="width: 60%;">Service And Description</th>
              <th style="width: 13%;">Unit</th>
              <th style="width: 19%;">Amount in INR</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRowsHtml}
            ${
              hasNumericAmounts
                ? gstPercent > 0
                  ? `<tr>
                      <td colspan="3" style="text-align: right; font-weight: 600;">Sub Total</td>
                      <td style="font-weight: 600;">${escapeHtml(formatIndianCurrency(numericTotal))}</td>
                    </tr>
                    <tr>
                      <td colspan="3" style="text-align: right; font-weight: 600;">GST (${escapeHtml(String(gstPercent))}%)</td>
                      <td style="font-weight: 600;">${escapeHtml(formatIndianCurrency(gstAmount))}</td>
                    </tr>
                    <tr>
                      <td colspan="3" style="text-align: right; font-weight: 700;">Total (Incl. GST)</td>
                      <td style="font-weight: 700;">${escapeHtml(formatIndianCurrency(grandTotal))}</td>
                    </tr>`
                  : `<tr>
                      <td colspan="3" style="text-align: right; font-weight: 700;">Total (GST extra)</td>
                      <td style="font-weight: 700;">${escapeHtml(formatIndianCurrency(numericTotal))}</td>
                    </tr>`
                : ''
            }
          </tbody>
        </table>
      </section>`
    : '';

  const termsAndSignatureHtml =
    hasTerms || hasSignature
      ? `<section class="q-section-page">
          ${
            hasTerms
              ? `<div style="margin-bottom: 28px;">
                  <h2 class="q-heading-blue" style="text-align: center; font-size: 12.5pt; text-decoration: underline; margin: 0 0 16px 0;">
                    COMMERCIAL TERMS &amp; CONDITIONS
                  </h2>
                  <div class="q-rich-block">${renderRichQuotationHtml(q.terms_and_conditions)}</div>
                </div>`
              : ''
          }
          ${
            hasSignature
              ? `<div class="q-keep-together" style="margin-top: 24px;">
                  <div class="q-rich-block">${renderRichQuotationHtml(q.signature_block)}</div>
                </div>`
              : ''
          }
        </section>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName)}.pdf</title>
  <style>${PDF_STYLES}</style>
</head>
<body>
  <div class="q-sheet">
    ${watermarkHtml}

    <!-- PAGE 1: COVER -->
    <section class="q-cover-page">
      <svg class="q-cover-bg-poly" viewBox="0 0 1000 1414" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="0,120 420,480 0,880" fill="#eef2f6" opacity="0.7" />
        <polygon points="560,0 1000,0 1000,240 720,480" fill="#f1f5f9" />
      </svg>
      <div class="q-cover-top-accent"></div>
      ${
        assets.coverPhotoDataUri
          ? `<div class="q-cover-photo-wrap"><img src="${assets.coverPhotoDataUri}" alt="Office" /></div>`
          : ''
      }

      <div class="q-cover-inner">
        ${brandBlockHtml}

        <div class="q-cover-hero">
          <div class="q-cover-kicker">BUDGETARY</div>
          <div class="q-cover-main-title">QUOTATION</div>
          <div class="q-cyan-bar"></div>
          <div class="q-cover-for">FOR</div>
          <div class="q-cover-subject">${escapeHtml(q.title || q.service_type)}</div>
        </div>

        <div class="q-cover-pillars">
          <div class="q-pillar">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/></svg>
            <div class="q-pillar-text">ERP / CRM Solutions</div>
          </div>
          <div class="q-pillar">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>
            <div class="q-pillar-text">Web &amp; App Development</div>
          </div>
          <div class="q-pillar">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0ea5e9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <div class="q-pillar-text">System Integration</div>
          </div>
          <div class="q-pillar">
            <svg viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>
            <div class="q-pillar-text">Business Optimization</div>
          </div>
        </div>

        <div class="q-kind-attn-banner">
          <div class="q-kind-attn-line1">Kind Attn- ${escapeHtml(attnPerson || 'Client')}</div>
          <div class="q-kind-attn-company">M/s ${escapeHtml(cleanCompanyName)}</div>
          ${cleanLocation ? `<div class="q-kind-attn-loc">${escapeHtml(cleanLocation)}</div>` : ''}
        </div>

        <div class="q-offer-card">
          <div class="q-offer-col">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0353a4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            <div>
              <div class="q-offer-label">OFFER NUMBER</div>
              <div class="q-offer-val">${escapeHtml(q.offer_number)}</div>
            </div>
          </div>
          <div class="q-offer-col">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0353a4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <div>
              <div class="q-offer-label">DATE</div>
              <div class="q-offer-val">${escapeHtml(formatPrintDate(q.quotation_date))}</div>
              ${q.valid_until ? `<div class="q-offer-label" style="margin-top: 2mm">VALID UNTIL</div><div class="q-offer-val">${escapeHtml(formatPrintDate(q.valid_until))}</div>` : ''}
            </div>
          </div>
          <div class="q-offer-col">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0353a4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>
            <div>
              <div class="q-offer-label">REVISION</div>
              <div class="q-offer-val">${escapeHtml(String(q.revision).padStart(2, '0'))}</div>
            </div>
          </div>
        </div>

        <div class="q-prepared-wrap">
          <div class="q-prepared-heading">Prepared By</div>
          <table class="q-prepared-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Date</th>
                <th>Email Address</th>
                <th>Contact Number</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${escapeHtml(q.prepared_by_name)}</td>
                <td>${escapeHtml(formatPrintDate(q.prepared_by_date))}</td>
                <td>${escapeHtml(q.prepared_by_email || 'vernoxymedia@gmail.com')}</td>
                <td>${escapeHtml(q.prepared_by_phone || '+91 90546 82018')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="q-cover-footer">
          <span class="q-cover-footer-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            www.vernoxy.com
          </span>
          <span class="q-cover-footer-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            vernoxymedia@gmail.com
          </span>
          <span class="q-cover-footer-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            +91 9624150967 | +91 9054682018
          </span>
        </div>
      </div>

      <svg class="q-cover-bottom-bar" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="0,0 240,0 180,60 0,60" fill="#0284c7" />
        <polygon points="180,60 240,0 285,0 225,60" fill="#38bdf8" />
        <polygon points="820,60 880,0 925,0 865,60" fill="#38bdf8" />
        <polygon points="865,60 925,0 1000,0 1000,60" fill="#0353a4" />
      </svg>
    </section>

    ${aboutPageHtml}
    ${projectOverviewHtml}
    ${commercialHtml}
    ${termsAndSignatureHtml}
  </div>
</body>
</html>`;
}
