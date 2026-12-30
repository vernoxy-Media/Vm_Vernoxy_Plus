import React from 'react';
import { AlertCircle } from 'lucide-react';
import logoImg from '@/assets/logo.png';
import { useQuotationTemplate } from '../../sales/hooks/useQuotationTemplates';
import {
  formatIndianCurrency,
  formatPrintDate,
  renderRichQuotationHtml,
} from '../../sales/utils/quotation-print';
import { Spinner } from '@/shared/ui/Loader';

const PREVIEW_STYLES = `
.qt-preview-root {
  font-family: 'Calibri', 'Carlito', 'Segoe UI', Arial, sans-serif;
  color: #111827;
  line-height: 1.42;
  font-size: 10.5pt;
}

.qt-sheet {
  width: 100%;
  background: #ffffff;
  padding: 24px 28px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
}

.qt-cover-page {
  padding-bottom: 20px;
  margin-bottom: 22px;
  border-bottom: 1px dashed #cbd5e1;
}

.qt-section-page {
  padding-top: 6px;
  margin-bottom: 22px;
}

.qt-heading-blue {
  color: #2f75b5;
  font-weight: 700;
}

.qt-sub-heading {
  color: #111827;
  font-weight: 700;
}

.qt-gradient-bar {
  height: 3px;
  width: 100%;
  background: linear-gradient(90deg, #67e8f9 0%, #38bdf8 35%, #2563eb 100%);
  margin: 8px 0 20px 0;
}

.qt-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10pt;
}

.qt-table th,
.qt-table td {
  border: 1px solid #1f2937;
  padding: 6px 8px;
  vertical-align: top;
  text-align: left;
}

.qt-table th {
  background-color: #d9d9d9;
  font-weight: 700;
  color: #111827;
}

.qt-rich-block {
  font-size: 10.5pt;
  line-height: 1.45;
  color: #111827;
  word-break: break-word;
}
`;

interface QuotationTemplatePreviewProps {
  templateId: number;
}

export const QuotationTemplatePreview: React.FC<QuotationTemplatePreviewProps> = ({
  templateId,
}) => {
  const { data: t, isLoading, isError, refetch } = useQuotationTemplate(templateId);

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Spinner className="w-5 h-5 text-blue-600" />
        <span>Loading quotation preview...</span>
      </div>
    );
  }

  if (isError || !t) {
    return (
      <div className="py-12 text-center space-y-3">
        <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
        <p className="text-sm font-medium text-rose-600">Failed to load quotation template preview.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200"
        >
          Retry
        </button>
      </div>
    );
  }

  const todayFormatted = formatPrintDate(new Date().toISOString().slice(0, 10));

  const hasNumericAmounts = t.items.some(
    (it) =>
      (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) ||
      Boolean(it.amount_note && /^\d+(\.\d+)?$/.test(it.amount_note.trim())),
  );
  const numericTotal = t.items.reduce((sum, it) => {
    if (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) {
      return sum + Number(it.amount);
    }
    const note = it.amount_note?.trim() ?? '';
    if (note && /^\d+(\.\d+)?$/.test(note)) {
      return sum + Number(note);
    }
    return sum;
  }, 0);

  const hasAboutOrServices = Boolean(t.about_us?.trim() || t.major_services?.trim());
  const hasProjectOverview = Boolean(
    t.system_overview?.trim() || t.key_highlights?.trim() || t.objective?.trim(),
  );
  const hasItems = t.items.length > 0;
  const hasTerms = Boolean(t.terms_and_conditions?.trim());
  const hasSignature = Boolean(t.signature_block?.trim());

  return (
    <div className="qt-preview-root true-size">
      <style>{PREVIEW_STYLES}</style>
      <div className="qt-sheet">
        {/* 1. COVER PAGE */}
        <section className="qt-cover-page">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src={logoImg}
              alt="Vernoxy Media"
              style={{ height: '44px', width: 'auto', objectFit: 'contain' }}
            />
            <div>
              <div
                style={{
                  fontSize: '18pt',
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
                  fontSize: '7pt',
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

          <div className="qt-gradient-bar" />

          <div style={{ marginTop: '20px', marginBottom: '20px' }}>
            <h1
              style={{
                fontSize: '13.5pt',
                fontWeight: 700,
                color: '#111827',
                margin: 0,
                lineHeight: 1.35,
              }}
            >
              {t.title}
            </h1>
          </div>

          <div style={{ marginBottom: '20px', fontSize: '11pt', lineHeight: 1.45, color: '#475569' }}>
            <div style={{ fontWeight: 600, color: '#111827' }}>Kind Attn-</div>
            <div>Mr. Aarav Sharma</div>
            <div>Apex Horizon Technologies Pvt. Ltd.</div>
            <div>Ahmedabad, Gujarat</div>
          </div>

          <table className="qt-table" style={{ marginBottom: '24px' }}>
            <thead>
              <tr>
                <th style={{ width: '58%' }}>Offer Number</th>
                <th style={{ width: '24%' }}>Date</th>
                <th style={{ width: '18%' }}>Revision</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ fontWeight: 600 }}>VM/QTN/2026/001</td>
                <td>{todayFormatted}</td>
                <td>00</td>
              </tr>
            </tbody>
          </table>

          <div>
            <div className="qt-heading-blue" style={{ fontSize: '11pt', marginBottom: '6px' }}>
              Prepared By
            </div>
            <table className="qt-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Date</th>
                  <th>Email Address</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Vernoxy Sales Team</td>
                  <td>{todayFormatted}</td>
                  <td>sales@vernoxymedia.com</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 2. ABOUT US & OUR MAJOR SERVICES */}
        {hasAboutOrServices && (
          <section className="qt-section-page">
            {t.about_us?.trim() && (
              <div style={{ marginBottom: '18px' }}>
                <h2 className="qt-heading-blue" style={{ fontSize: '12pt', marginBottom: '8px' }}>
                  About Us:
                </h2>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.about_us),
                  }}
                />
              </div>
            )}

            {t.major_services?.trim() && (
              <div>
                <h2 className="qt-heading-blue" style={{ fontSize: '12pt', marginBottom: '8px' }}>
                  Our Major Services:
                </h2>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.major_services),
                  }}
                />
              </div>
            )}
          </section>
        )}

        {/* 3. PROJECT OVERVIEW, KEY HIGHLIGHTS & OBJECTIVE */}
        {hasProjectOverview && (
          <section className="qt-section-page">
            <h2 className="qt-heading-blue" style={{ fontSize: '12.5pt', marginBottom: '12px' }}>
              {t.title}
            </h2>

            {t.system_overview?.trim() && (
              <div style={{ marginBottom: '14px' }}>
                <h3 className="qt-sub-heading" style={{ fontSize: '11pt', marginBottom: '6px' }}>
                  System Over View
                </h3>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.system_overview),
                  }}
                />
              </div>
            )}

            {t.key_highlights?.trim() && (
              <div style={{ marginBottom: '14px' }}>
                <h3 className="qt-sub-heading" style={{ fontSize: '11pt', marginBottom: '6px' }}>
                  Key Highlights:
                </h3>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.key_highlights),
                  }}
                />
              </div>
            )}

            {t.objective?.trim() && (
              <div>
                <h3 className="qt-sub-heading" style={{ fontSize: '11pt', marginBottom: '6px' }}>
                  Objective:
                </h3>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.objective),
                  }}
                />
              </div>
            )}
          </section>
        )}

        {/* 4. COMMERCIAL TABLE */}
        {hasItems && (
          <section className="qt-section-page">
            <h2
              style={{
                textAlign: 'center',
                fontSize: '12.5pt',
                fontWeight: 700,
                marginBottom: '12px',
                color: '#111827',
              }}
            >
              Commercial
            </h2>

            <table className="qt-table">
              <thead>
                <tr>
                  <th style={{ width: '8%' }}>Sr. No</th>
                  <th style={{ width: '60%' }}>Service And Description</th>
                  <th style={{ width: '13%' }}>Unit</th>
                  <th style={{ width: '19%' }}>Amount in INR</th>
                </tr>
              </thead>
              <tbody>
                {t.items.map((item, idx) => {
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
                            className="qt-rich-block"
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
                              className="qt-rich-block"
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
          <section className="qt-section-page" style={{ marginBottom: 0 }}>
            {hasTerms && (
              <div style={{ marginBottom: '22px' }}>
                <h2
                  className="qt-heading-blue"
                  style={{
                    textAlign: 'center',
                    fontSize: '12pt',
                    textDecoration: 'underline',
                    marginBottom: '12px',
                  }}
                >
                  COMMERCIAL TERMS &amp; CONDITIONS
                </h2>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.terms_and_conditions),
                  }}
                />
              </div>
            )}

            {hasSignature && (
              <div style={{ marginTop: '20px' }}>
                <div
                  className="qt-rich-block"
                  dangerouslySetInnerHTML={{
                    __html: renderRichQuotationHtml(t.signature_block),
                  }}
                />
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
