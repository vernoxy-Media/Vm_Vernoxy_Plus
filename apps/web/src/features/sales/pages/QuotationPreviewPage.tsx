import React, { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, AlertCircle } from 'lucide-react';
import logoImg from '@/assets/logo.png';
import {
  downloadQuotationDocxDirect,
  downloadQuotationPdfDirect,
  useQuotation,
  type QuotationOwner,
} from '../hooks/useQuotations';
import {
  buildPdfFileName,
  formatIndianCurrency,
  formatPrintDate,
  renderRichQuotationHtml,
  stripPlaceholders,
} from '../utils/quotation-print';
import { parseApiError } from '../utils/error';
import { Spinner } from '@/shared/ui/Loader';

const PRINT_STYLES = `
@page {
  size: A4 portrait;
  margin: 16mm 14mm 16mm 14mm;
}

.q-preview-root {
  font-family: 'Calibri', 'Carlito', 'Segoe UI', Arial, sans-serif;
  color: #111827;
  line-height: 1.42;
  font-size: 11pt;
}

.q-sheet {
  width: 210mm;
  max-width: 100%;
  margin: 0 auto;
  background: #ffffff;
  padding: 16mm 14mm;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
  border-radius: 6px;
  position: relative;
}

.q-watermark {
  display: none;
}

.q-cover-page {
  position: relative;
  z-index: 2;
  background: #ffffff;
  padding-bottom: 24px;
  margin-bottom: 24px;
  border-bottom: 1px dashed #e2e8f0;
}

.q-section-page {
  position: relative;
  z-index: 1;
  padding-top: 2mm;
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

.q-gradient-bar {
  height: 3px;
  width: 100%;
  background: linear-gradient(90deg, #67e8f9 0%, #38bdf8 35%, #2563eb 100%);
  margin: 6px 0 22px 0;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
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
  font-size: 10.8pt;
  line-height: 1.45;
  color: #111827;
  word-break: break-word;
}

.q-rich-block p {
  margin: 0 0 6px 0;
}

.q-rich-block p:last-child {
  margin-bottom: 0;
}

.q-rich-block h1 {
  font-size: 15pt;
  font-weight: 700;
  margin: 8px 0 4px 0;
  line-height: 1.25;
}

.q-rich-block h2 {
  font-size: 13pt;
  font-weight: 700;
  margin: 7px 0 4px 0;
  line-height: 1.25;
}

.q-rich-block h3 {
  font-size: 11.5pt;
  font-weight: 700;
  margin: 6px 0 3px 0;
  line-height: 1.3;
}

.q-rich-block h4 {
  font-size: 10.8pt;
  font-weight: 700;
  margin: 5px 0 3px 0;
}

.q-rich-block ul {
  list-style-type: disc;
  padding-left: 18px;
  margin: 4px 0 6px 0;
}

.q-rich-block ol {
  list-style-type: decimal;
  padding-left: 18px;
  margin: 4px 0 6px 0;
}

.q-rich-block li {
  margin-bottom: 2px;
}

.q-rich-block li p {
  margin: 0;
}

@media print {
  html,
  body {
    background: #ffffff !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  aside,
  header,
  nav,
  .no-print,
  .noise-overlay {
    display: none !important;
  }

  main,
  main > div {
    margin: 0 !important;
    padding: 0 !important;
    max-width: none !important;
    width: 100% !important;
    background: #ffffff !important;
  }

  .q-preview-outer {
    padding: 0 !important;
    margin: 0 !important;
    background: #ffffff !important;
  }

  .q-sheet {
    width: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    box-shadow: none !important;
    border-radius: 0 !important;
  }

  .q-cover-page {
    min-height: 256mm;
    padding-bottom: 0;
    margin-bottom: 0;
    border-bottom: none;
    break-after: page;
    page-break-after: always;
  }

  .q-section-page {
    break-before: page;
    page-break-before: always;
  }

  .q-watermark {
    display: flex !important;
    position: fixed;
    inset: 0;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 0;
    opacity: 0.06;
  }
}
`;

export const QuotationPreviewPage: React.FC = () => {
  const { id, quotationId: quotationIdParam } = useParams<{
    id: string;
    quotationId: string;
  }>();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const ownerId = Number(id);
  const isLeadRoute = location.pathname.startsWith('/sales/leads/');
  const owner: QuotationOwner = useMemo(
    () => ({ type: isLeadRoute ? 'lead' : 'client', id: ownerId }),
    [isLeadRoute, ownerId],
  );
  const baseOwnerPath = isLeadRoute ? `/sales/leads/${ownerId}` : `/sales/clients/${ownerId}`;

  const quotationId = Number(quotationIdParam);
  const fromForm = searchParams.get('from') === 'form';
  const autoPrint = searchParams.get('print') === '1';
  const printedOnceRef = useRef(false);

  const { data: q, isLoading, isError, error, refetch } = useQuotation(owner, quotationId);

  const backTo = fromForm
    ? q?.status === 'draft'
      ? `${baseOwnerPath}/quotations/${quotationId}/edit`
      : `${baseOwnerPath}/quotations/${quotationId}`
    : baseOwnerPath;

  const pdfTitle = useMemo(() => {
    if (!q) return 'Quotation Preview';
    return buildPdfFileName({
      company: q.kind_attn_company_name,
      service: q.service_type,
      revision: q.revision,
    });
  }, [q]);

  useEffect(() => {
    if (!q) return;
    const prev = document.title;
    document.title = pdfTitle;
    return () => {
      document.title = prev;
    };
  }, [q, pdfTitle]);

  useEffect(() => {
    if (q && autoPrint && !printedOnceRef.current) {
      printedOnceRef.current = true;
      const timer = window.setTimeout(() => {
        window.print();
      }, 250);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [q, autoPrint]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500">
        <Spinner className="mr-2 h-5 w-5 text-blue-600" />
        Loading quotation preview...
      </div>
    );
  }

  if (isError || !q) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
        <p className="mt-2 text-sm font-semibold text-rose-800">
          {parseApiError(error).message || 'Could not load quotation.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700"
          >
            Retry
          </button>
          <Link
            to={baseOwnerPath}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
          >
            Back
          </Link>
        </div>
      </div>
    );
  }

  const cleanClientName = stripPlaceholders(q.kind_attn_client_name);
  const cleanCompanyName = stripPlaceholders(q.kind_attn_company_name);
  const cleanLocation = stripPlaceholders(q.kind_attn_location);
  const cleanContactPerson = stripPlaceholders(q.contact_person);
  const kindAttnLines = [
    cleanClientName || cleanContactPerson,
    cleanCompanyName,
    cleanLocation,
  ].filter(Boolean);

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

  const effectiveSystemOverview = q.system_overview;
  const effectiveKeyHighlights = q.key_highlights;

  const hasAboutOrServices = Boolean(q.about_us?.trim() || q.major_services?.trim());
  const hasProjectOverview = Boolean(
    effectiveSystemOverview?.trim() || effectiveKeyHighlights?.trim() || q.objective?.trim(),
  );
  const hasItems = q.items.length > 0;
  const hasTerms = Boolean(q.terms_and_conditions?.trim());
  const hasSignature = Boolean(q.signature_block?.trim());
  const resolvedLogoSrc = q.logo_photo === 'none' ? null : q.logo_photo || logoImg;

  return (
    <div className="q-preview-outer pb-12">
      <style>{PRINT_STYLES}</style>

      {/* Non-printing Action Toolbar */}
      <div className="no-print mx-auto mb-6 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            {fromForm ? (q.status === 'draft' ? 'Back to Edit' : 'Back to Quotation') : 'Back'}
          </Link>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900">{pdfTitle}.pdf</p>
            <p className="truncate font-mono text-[11px] text-slate-500">{q.offer_number}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              if (!quotationId) return;
              try {
                await downloadQuotationDocxDirect(owner, quotationId);
              } catch (err) {
                alert(parseApiError(err).message || 'Could not download Word document.');
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 shadow-xs transition hover:bg-blue-100 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Download as Word
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!quotationId) return;
              try {
                await downloadQuotationPdfDirect(owner, quotationId);
              } catch {
                window.print();
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Download as PDF
          </button>
        </div>
      </div>

      {/* A4 Printable Document */}
      <div className="q-preview-root">
        <div className="q-sheet">
          {/* Faint centered watermark for inner pages (masked by cover page background) */}
          {resolvedLogoSrc && (
            <div className="q-watermark" aria-hidden="true">
              <img
                src={resolvedLogoSrc}
                alt=""
                style={{ width: '110mm', height: 'auto', objectFit: 'contain' }}
              />
            </div>
          )}

          {/* 1. COVER PAGE */}
          <section className="q-cover-page">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {resolvedLogoSrc && (
                <img
                  src={resolvedLogoSrc}
                  alt="Vernoxy Media"
                  style={{ height: '48px', width: 'auto', objectFit: 'contain' }}
                />
              )}
              <div>
                <div
                  style={{
                    fontSize: '20pt',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    color: '#374151',
                    lineHeight: 1.05,
                  }}
                >
                  VERNOXY
                </div>
                <div
                  style={{
                    fontSize: '7.5pt',
                    fontWeight: 600,
                    letterSpacing: '0.16em',
                    color: '#4b5563',
                    marginTop: '2px',
                  }}
                >
                  IDEAS. EXECUTION. RESULTS.
                </div>
              </div>
            </div>

            <div className="q-gradient-bar" />

            <div style={{ marginTop: '26px', marginBottom: '26px' }}>
              <h1
                style={{
                  fontSize: '14pt',
                  fontWeight: 700,
                  color: '#111827',
                  margin: 0,
                  lineHeight: 1.35,
                }}
              >
                {q.title}
              </h1>
            </div>

            {kindAttnLines.length > 0 && (
              <div style={{ marginBottom: '28px', fontSize: '11.5pt', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 600 }}>Kind Attn-</div>
                {kindAttnLines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}

            {/* Offer Number / Date / Revision Table */}
            <table className="q-table" style={{ marginBottom: '44px' }}>
              <thead>
                <tr>
                  <th style={{ width: '58%' }}>Offer Number</th>
                  <th style={{ width: '24%' }}>Date</th>
                  <th style={{ width: '18%' }}>Revision</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600 }}>{q.offer_number}</td>
                  <td>
                    {formatPrintDate(q.quotation_date)}
                    {q.valid_until && <div style={{ fontWeight: 600 }}>Valid until {formatPrintDate(q.valid_until)}</div>}
                  </td>
                  <td>{String(q.revision).padStart(2, '0')}</td>
                </tr>
              </tbody>
            </table>

            {/* Prepared By Table */}
            <div>
              <div className="q-heading-blue" style={{ fontSize: '11.5pt', marginBottom: '6px' }}>
                Prepared By
              </div>
              <table className="q-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Date</th>
                    {q.prepared_by_email && <th>Email Address</th>}
                    {q.prepared_by_phone && <th>Contact Number</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{q.prepared_by_name}</td>
                    <td>{formatPrintDate(q.prepared_by_date)}</td>
                    {q.prepared_by_email && <td>{q.prepared_by_email}</td>}
                    {q.prepared_by_phone && <td>{q.prepared_by_phone}</td>}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. ABOUT US & OUR MAJOR SERVICES */}
          {hasAboutOrServices && (
            <section className="q-section-page">
              {q.about_us?.trim() && (
                <div style={{ marginBottom: '20px' }}>
                  <h2
                    className="q-heading-blue"
                    style={{ fontSize: '12.5pt', marginBottom: '8px' }}
                  >
                    About Us:
                  </h2>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(q.about_us),
                    }}
                  />
                </div>
              )}

              {q.major_services?.trim() && (
                <div>
                  <h2
                    className="q-heading-blue"
                    style={{ fontSize: '12.5pt', marginBottom: '10px' }}
                  >
                    Our Major Services:
                  </h2>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(q.major_services),
                    }}
                  />
                </div>
              )}
            </section>
          )}

          {/* 3. PROJECT OVERVIEW, KEY HIGHLIGHTS & OBJECTIVE */}
          {hasProjectOverview && (
            <section className="q-section-page">
              <h2
                className="q-heading-blue"
                style={{ fontSize: '13pt', marginBottom: '14px' }}
              >
                {q.title}
              </h2>

              {effectiveSystemOverview?.trim() && (
                <div style={{ marginBottom: '16px' }}>
                  <h3
                    className="q-sub-heading"
                    style={{ fontSize: '11.5pt', marginBottom: '8px' }}
                  >
                    System Over View
                  </h3>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(effectiveSystemOverview),
                    }}
                  />
                </div>
              )}

              {effectiveKeyHighlights?.trim() && (
                <div style={{ marginBottom: '16px' }}>
                  <h3
                    className="q-sub-heading"
                    style={{ fontSize: '11.5pt', marginBottom: '8px' }}
                  >
                    Key Highlights:
                  </h3>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(effectiveKeyHighlights),
                    }}
                  />
                </div>
              )}

              {q.objective?.trim() && (
                <div>
                  <h3
                    className="q-sub-heading"
                    style={{ fontSize: '11.5pt', marginBottom: '8px' }}
                  >
                    Objective:
                  </h3>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(q.objective),
                    }}
                  />
                </div>
              )}
            </section>
          )}

          {/* 4. COMMERCIAL TABLE */}
          {hasItems && (
            <section className="q-section-page">
              <h2
                style={{
                  textAlign: 'center',
                  fontSize: '13pt',
                  fontWeight: 700,
                  marginBottom: '14px',
                  color: '#111827',
                  breakAfter: 'avoid',
                }}
              >
                Commercial
              </h2>

              <table className="q-table">
                <thead>
                  <tr>
                    <th style={{ width: '8%' }}>Sr. No</th>
                    <th style={{ width: '60%' }}>Service And Description</th>
                    <th style={{ width: '13%' }}>Unit</th>
                    <th style={{ width: '19%' }}>Amount in INR</th>
                  </tr>
                </thead>
                <tbody>
                  {q.items.map((item, idx) => {
                    const hasNum =
                      item.amount !== null &&
                      item.amount !== undefined &&
                      !Number.isNaN(Number(item.amount));
                    const amountText = hasNum
                      ? `${formatIndianCurrency(Number(item.amount))}${
                          item.amount_note ? ` (${item.amount_note})` : ''
                        }`
                      : item.amount_note || '';
                    return (
                      <tr key={item.item_id ?? idx}>
                        <td>{item.sr_no}</td>
                        <td>
                          <div style={{ fontWeight: 700, marginBottom: '3px' }}>
                            {item.service_name}
                          </div>
                          {item.description?.trim() && (
                            <div
                              className="q-rich-block"
                              style={{ marginBottom: '6px' }}
                              dangerouslySetInnerHTML={{
                                __html: renderRichQuotationHtml(item.description),
                              }}
                            />
                          )}
                          {item.key_features?.trim() && (
                            <div style={{ marginTop: '4px' }}>
                              <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                                Key Features:
                              </div>
                              <div
                                className="q-rich-block"
                                dangerouslySetInnerHTML={{
                                  __html: renderRichQuotationHtml(item.key_features),
                                }}
                              />
                            </div>
                          )}
                        </td>
                        <td>{item.unit || ''}</td>
                        <td style={{ fontWeight: hasNum || item.amount_note ? 700 : 400 }}>
                          {amountText}
                        </td>
                      </tr>
                    );
                  })}

                  {hasNumericAmounts && (
                    <tr>
                      <td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>
                        Total (GST extra)
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {formatIndianCurrency(numericTotal)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          )}

          {/* 5. COMMERCIAL TERMS & CONDITIONS + 6. SIGNATURE */}
          {(hasTerms || hasSignature) && (
            <section className="q-section-page">
              {hasTerms && (
                <div style={{ marginBottom: '28px' }}>
                  <h2
                    className="q-heading-blue"
                    style={{
                      textAlign: 'center',
                      fontSize: '12.5pt',
                      textDecoration: 'underline',
                      marginBottom: '16px',
                    }}
                  >
                    COMMERCIAL TERMS &amp; CONDITIONS
                  </h2>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(q.terms_and_conditions),
                    }}
                  />
                </div>
              )}

              {hasSignature && (
                <div className="q-keep-together" style={{ marginTop: '24px' }}>
                  <div
                    className="q-rich-block"
                    dangerouslySetInnerHTML={{
                      __html: renderRichQuotationHtml(q.signature_block),
                    }}
                  />
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
