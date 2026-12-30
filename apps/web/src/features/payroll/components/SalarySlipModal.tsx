import React, { useState } from 'react';
import { X, Printer, Download, ShieldCheck, Globe, Mail, Phone } from 'lucide-react';
import { getAccessToken } from '@vernoxy-pulse/api-client';
import { useMySalarySlipDetailQuery, useSalarySlipQuery } from '../hooks/use-payroll';
import { Spinner } from '@/shared/ui/Loader';

interface SalarySlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  month: number;
  empId?: number | null;
  isSelfService?: boolean;
}

const formatCurrency = (amount: number) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatPayDate = (rawDate?: string | null) => {
  if (!rawDate) return '—';
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

const VernoxyWordmark: React.FC<{ className?: string; watermark?: boolean }> = ({
  className = '',
  watermark = false,
}) => (
  <svg
    viewBox="0 0 360 72"
    className={className}
    xmlns="http://www.w3.org/2000/svg"
    aria-label="Vernoxy"
  >
    {/* V mark */}
    <polygon
      points="6,10 24,10 42,54 58,10 74,10 48,64 34,64"
      fill={watermark ? '#475569' : '#334155'}
    />
    <polygon points="6,10 24,10 38,44 26,50" fill="#1e88e5" />
    {/* ERN */}
    <text
      x="76"
      y="56"
      fontFamily="Calibri, 'Segoe UI', Arial, sans-serif"
      fontWeight="700"
      fontSize="44"
      letterSpacing="2"
      fill={watermark ? '#475569' : '#334155'}
    >
      ERN
    </text>
    {/* Stylized O with inner blue triangle */}
    <circle
      cx="196"
      cy="40"
      r="16"
      fill="none"
      stroke={watermark ? '#475569' : '#334155'}
      strokeWidth="5.5"
    />
    <polygon points="196,35 206,57 186,57" fill="#1e88e5" />
    {/* XY */}
    <text
      x="220"
      y="56"
      fontFamily="Calibri, 'Segoe UI', Arial, sans-serif"
      fontWeight="700"
      fontSize="44"
      letterSpacing="2"
      fill={watermark ? '#475569' : '#334155'}
    >
      XY
    </text>
  </svg>
);

export const SalarySlipModal: React.FC<SalarySlipModalProps> = ({
  isOpen,
  onClose,
  year,
  month,
  empId,
  isSelfService = false,
}) => {
  const adminQuery = useSalarySlipQuery(year, month, empId || 0, isOpen && !isSelfService && !!empId);
  const selfQuery = useMySalarySlipDetailQuery(year, month, isOpen && isSelfService);
  const { data: slip, isLoading, error } = isSelfService ? selfQuery : adminQuery;
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      const token = getAccessToken();
      const url = isSelfService
        ? `/api/v1/payroll/my-slips/${year}/${month}/pdf`
        : `/api/v1/payroll/${year}/${month}/employee/${empId}/slip/pdf`;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to download PDF salary slip');
      const disp = res.headers.get('content-disposition') || '';
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fnMatch?.[1] || `Salary_Slip_${year}_${month}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
    } catch (err: any) {
      alert(err?.message || 'Failed to download PDF salary slip.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!isOpen || (!isSelfService && !empId)) return null;

  const handlePrint = () => {
    const printable = document.getElementById('salary-slip-printable');
    if (!printable) {
      window.print();
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }

    const headStyles = Array.from(
      document.querySelectorAll('link[rel="stylesheet"], style'),
    )
      .map((el) => el.outerHTML)
      .join('\n');

    doc.open();
    doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <base href="${window.location.origin}/" />
    <title>${slip?.slip?.slip_number || 'Salary Slip'}</title>
    ${headStyles}
    <style>
      @page {
        size: A4 portrait;
        margin: 0;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
        background: #ffffff !important;
        overflow: hidden !important;
        font-family: Calibri, Carlito, Arial, sans-serif !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      #salary-slip-printable {
        width: 210mm !important;
        height: 297mm !important;
        min-height: 297mm !important;
        max-height: 297mm !important;
        margin: 0 !important;
        border: none !important;
        box-shadow: none !important;
        overflow: hidden !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
      #salary-slip-printable img[src*="vernoxy_watermark"] {
        opacity: 0.6 !important;
        z-index: 20 !important;
        mix-blend-mode: multiply !important;
      }
    </style>
  </head>
  <body>
    ${printable.outerHTML}
  </body>
</html>`);
    doc.close();

    const triggerPrint = () => {
      const win = iframe.contentWindow;
      if (!win) return;
      win.focus();
      win.print();
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    };

    const images = Array.from(doc.images);
    if (images.length === 0) {
      setTimeout(triggerPrint, 150);
    } else {
      let loaded = 0;
      const done = () => {
        loaded += 1;
        if (loaded >= images.length) {
          setTimeout(triggerPrint, 100);
        }
      };
      images.forEach((img) => {
        if (img.complete) {
          done();
        } else {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        }
      });
    }
  };

  const payPeriod = slip?.slip_info?.payroll_month ?? slip?.slip?.pay_period ?? '';
  const payDate = formatPayDate(
    slip?.slip?.disbursement_date || slip?.slip?.released_at || slip?.slip?.generated_at,
  );
  const earningsList = slip?.earnings ?? [];
  const deductionsList = slip?.deductions ?? [];

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 print:p-0 print:bg-white print:static animate-in fade-in duration-200">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          body * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
      <div
        className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-100 overflow-hidden transform transition-all print:shadow-none print:border-none print:max-w-none print:w-full print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (Hidden during print) */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 print:hidden">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">Employee Salary Slip</h3>
              <p className="text-xs text-slate-500 font-medium">
                {slip?.slip?.slip_number || slip?.slip_info?.slip_number || 'Official Compensation Statement'}
                {slip?.slip?.template_name ? ` • Template: ${slip.slip.template_name}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isLoading || !slip || isDownloadingPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isDownloadingPdf ? (
                <Spinner className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isDownloadingPdf ? 'Downloading...' : 'Download as PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isLoading || !slip}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body / Printable Slip Content */}
        <div className="p-4 sm:p-8 max-h-[85vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
          {isLoading && (
            <div className="py-24 flex flex-col items-center justify-center text-slate-400 gap-3">
              <Spinner className="w-8 h-8 text-blue-600" />
              <p className="text-xs font-semibold">Generating salary slip preview...</p>
            </div>
          )}

          {error && (
            <div className="py-16 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 mx-auto flex items-center justify-center border border-amber-200">
                <X className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">Unable to load salary slip</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {(error as any)?.message || 'Make sure the payroll run is locked and slips have been generated.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition"
              >
                Close
              </button>
            </div>
          )}

          {slip && slip.slip?.rendered_html ? (
            <>
              <style>{`
                #salary-slip-printable img[src*="vernoxy_watermark"] {
                  opacity: 0.6 !important;
                  z-index: 20 !important;
                  mix-blend-mode: multiply !important;
                }
              `}</style>
              <div
                id="salary-slip-printable"
                className="true-size bg-white mx-auto w-full max-w-[210mm] overflow-x-auto"
                style={{ fontFamily: 'Calibri, Carlito, Arial, sans-serif' }}
                dangerouslySetInnerHTML={{ __html: slip.slip.rendered_html }}
              />
            </>
          ) : slip && (
            <div
              id="salary-slip-printable"
              className="true-size relative bg-white mx-auto border border-[#CBD5DF] print:border-none overflow-hidden flex flex-col justify-between"
              style={{
                width: '210mm',
                minHeight: '297mm',
                fontFamily: 'Calibri, Carlito, Arial, sans-serif',
                fontSize: '12pt',
                color: '#2A3038',
              }}
            >
              {/* Centered Word-doc Watermark */}
              <img
                src="/vernoxy_watermark.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none"
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: '170mm',
                  height: 'auto',
                  opacity: 0.6,
                  zIndex: 20,
                  mixBlendMode: 'multiply',
                }}
              />

              {/* Top Letterhead Decorative Ribbon */}
              <div className="relative z-10 w-full">
                <div className="relative h-[7mm] w-full overflow-hidden">
                  <div
                    className="absolute top-0 left-0 h-[3mm] w-[42mm]"
                    style={{
                      background: 'linear-gradient(90deg, #D5E7F7 0%, #9CC7EE 100%)',
                      clipPath: 'polygon(0 0, 100% 0, 92% 100%, 0 100%)',
                    }}
                  />
                  <div
                    className="absolute top-0 right-0 h-[5mm] w-[112mm]"
                    style={{
                      background: 'linear-gradient(90deg, #DCEBF9 0%, #1269BA 45%, #0D5497 100%)',
                      clipPath: 'polygon(4% 0, 100% 0, 100% 100%, 0 100%)',
                    }}
                  />
                </div>

                {/* Main Content */}
                <div style={{ padding: '4mm 12mm 6mm 12mm' }}>
                  {/* Brand Header */}
                  <div className="flex flex-wrap items-center gap-4" style={{ marginBottom: '5mm' }}>
                    <VernoxyWordmark className="h-[11mm] w-auto" />
                    <div style={{ width: '1.5px', height: '8mm', backgroundColor: '#2A3038' }} />
                    <p
                      className="uppercase"
                      style={{
                        fontSize: '12pt',
                        letterSpacing: '0.12em',
                        color: '#2A3038',
                        margin: 0,
                      }}
                    >
                      IDEA <span style={{ color: '#1269BA' }}>•</span> EXECUTION{' '}
                      <span style={{ color: '#1269BA' }}>•</span> RESULT
                    </p>
                  </div>

                  {/* Title Row */}
                  <div
                    className="flex flex-wrap items-baseline justify-between gap-2"
                    style={{
                      paddingBottom: '2.5mm',
                      borderBottom: '2px solid #1269BA',
                      marginBottom: '5mm',
                    }}
                  >
                    <h1
                      className="uppercase"
                      style={{
                        fontSize: '18pt',
                        fontWeight: 700,
                        color: '#2A3038',
                        lineHeight: 1.2,
                        margin: 0,
                      }}
                    >
                      SALARY SLIP
                    </h1>
                    <p style={{ fontSize: '14pt', fontWeight: 700, margin: 0 }}>
                      <span style={{ color: '#1269BA' }}>Payslip For the Month: </span>
                      <span style={{ color: '#1269BA' }}>{payPeriod}</span>
                    </p>
                  </div>

                  {/* Employee Pay Summary */}
                  <div style={{ marginBottom: '6mm' }}>
                    <h2
                      className="uppercase"
                      style={{
                        fontSize: '16pt',
                        fontWeight: 700,
                        color: '#1269BA',
                        lineHeight: 1.25,
                        margin: '0 0 3mm 0',
                      }}
                    >
                      EMPLOYEE PAY SUMMARY
                    </h2>
                    <div className="grid grid-cols-2 gap-x-8" style={{ fontSize: '12pt' }}>
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Employee Name</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{slip.employee.name}</span>
                        </div>
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Employee ID</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{slip.employee.employee_code}</span>
                        </div>
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Pay Period</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{payPeriod}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Paid Days</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{slip.attendance.paid_days}</span>
                        </div>
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Loss of Pay Days</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{slip.attendance.lop_days}</span>
                        </div>
                        <div className="grid grid-cols-[135px_12px_1fr] items-baseline">
                          <span style={{ color: '#666B73' }}>Pay Date</span>
                          <span style={{ color: '#666B73' }}>:</span>
                          <span style={{ fontWeight: 700, color: '#2A3038' }}>{payDate}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Income Details */}
                  <div style={{ marginBottom: '5mm' }}>
                    <div
                      className="flex items-baseline justify-between gap-2"
                      style={{ marginBottom: '2.5mm' }}
                    >
                      <h2
                        className="uppercase"
                        style={{
                          fontSize: '16pt',
                          fontWeight: 700,
                          color: '#1269BA',
                          lineHeight: 1.25,
                          margin: 0,
                        }}
                      >
                        INCOME DETAILS
                      </h2>
                      <span style={{ fontSize: '12pt', color: '#666B73' }}>
                        All amounts in INR (₹)
                      </span>
                    </div>

                    {/* Side-by-Side Earnings & Deductions Tables */}
                    <div className="grid grid-cols-2 gap-4 items-stretch">
                      {/* Earnings */}
                      <div className="flex flex-col justify-between">
                        <div
                          className="overflow-hidden"
                          style={{
                            border: '1px solid #CBD5DF',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(255,255,255,0.4)',
                          }}
                        >
                          <table className="w-full border-collapse">
                            <thead>
                              <tr style={{ backgroundColor: '#1269BA', color: '#FFFFFF' }}>
                                <th
                                  className="text-left uppercase"
                                  style={{ padding: '7px 10px', fontSize: '14pt', fontWeight: 700 }}
                                >
                                  EARNINGS
                                </th>
                                <th
                                  className="text-right uppercase"
                                  style={{ padding: '7px 10px', fontSize: '14pt', fontWeight: 700 }}
                                >
                                  AMOUNT (₹)
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(earningsList.length > 0
                                ? earningsList
                                : [{ name: 'Basic Salary', amount: 0 }]
                              ).map((e, idx) => (
                                <tr
                                  key={idx}
                                  style={{
                                    backgroundColor:
                                      idx % 2 === 1
                                        ? 'rgba(243,247,251,0.72)'
                                        : 'rgba(255,255,255,0.45)',
                                  }}
                                >
                                  <td
                                    style={{
                                      padding: '7px 10px',
                                      borderBottom: '1px solid #CBD5DF',
                                      fontSize: '12pt',
                                      color: '#2A3038',
                                    }}
                                  >
                                    {e.name}
                                  </td>
                                  <td
                                    className="text-right whitespace-nowrap"
                                    style={{
                                      padding: '7px 10px',
                                      borderBottom: '1px solid #CBD5DF',
                                      fontSize: '12pt',
                                      color: '#2A3038',
                                    }}
                                  >
                                    {formatCurrency(e.amount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div
                          className="mt-2.5 flex items-center justify-between"
                          style={{
                            border: '1px solid #CBD5DF',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(243,247,251,0.55)',
                            padding: '7px 10px',
                            fontSize: '14pt',
                            fontWeight: 700,
                            color: '#2A3038',
                          }}
                        >
                          <span className="uppercase">GROSS EARNINGS</span>
                          <span className="whitespace-nowrap">
                            {formatCurrency(slip.totals.gross_earnings)}
                          </span>
                        </div>
                      </div>

                      {/* Deductions */}
                      <div className="flex flex-col justify-between">
                        <div
                          className="overflow-hidden"
                          style={{
                            border: '1px solid #CBD5DF',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(255,255,255,0.4)',
                          }}
                        >
                          <table className="w-full border-collapse">
                            <thead>
                              <tr style={{ backgroundColor: '#1269BA', color: '#FFFFFF' }}>
                                <th
                                  className="text-left uppercase"
                                  style={{ padding: '7px 10px', fontSize: '14pt', fontWeight: 700 }}
                                >
                                  DEDUCTIONS
                                </th>
                                <th
                                  className="text-right uppercase"
                                  style={{ padding: '7px 10px', fontSize: '14pt', fontWeight: 700 }}
                                >
                                  AMOUNT (₹)
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(deductionsList.length > 0
                                ? deductionsList
                                : [{ name: 'None', amount: 0 }]
                              ).map((d, idx) => (
                                <tr
                                  key={idx}
                                  style={{
                                    backgroundColor:
                                      idx % 2 === 1
                                        ? 'rgba(243,247,251,0.72)'
                                        : 'rgba(255,255,255,0.45)',
                                  }}
                                >
                                  <td
                                    style={{
                                      padding: '7px 10px',
                                      borderBottom: '1px solid #CBD5DF',
                                      fontSize: '12pt',
                                      color: deductionsList.length > 0 ? '#2A3038' : '#666B73',
                                    }}
                                  >
                                    {d.name}
                                  </td>
                                  <td
                                    className="text-right whitespace-nowrap"
                                    style={{
                                      padding: '7px 10px',
                                      borderBottom: '1px solid #CBD5DF',
                                      fontSize: '12pt',
                                      color: '#2A3038',
                                    }}
                                  >
                                    {formatCurrency(d.amount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div
                          className="mt-2.5 flex items-center justify-between"
                          style={{
                            border: '1px solid #CBD5DF',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(243,247,251,0.55)',
                            padding: '7px 10px',
                            fontSize: '14pt',
                            fontWeight: 700,
                            color: '#2A3038',
                          }}
                        >
                          <span className="uppercase">TOTAL DEDUCTIONS</span>
                          <span className="whitespace-nowrap">
                            {formatCurrency(slip.totals.total_deductions)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Total Net Payable Box */}
                  <div
                    className="flex items-stretch overflow-hidden"
                    style={{
                      border: '1px solid #CBD5DF',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(255,255,255,0.55)',
                      marginBottom: '4mm',
                    }}
                  >
                    <div className="flex-1" style={{ padding: '10px 14px' }}>
                      <p
                        className="uppercase"
                        style={{ fontSize: '14pt', fontWeight: 700, color: '#2A3038', margin: 0 }}
                      >
                        TOTAL NET PAYABLE
                      </p>
                      <p style={{ fontSize: '12pt', color: '#666B73', margin: '2px 0 0 0' }}>
                        Gross Earnings - Total Deductions
                      </p>
                    </div>
                    <div
                      className="flex items-center justify-end whitespace-nowrap"
                      style={{
                        backgroundColor: 'rgba(237,248,240,0.65)',
                        padding: '10px 22px',
                        fontSize: '18pt',
                        fontWeight: 700,
                        color: '#2A3038',
                      }}
                    >
                      {formatCurrency(slip.totals.net_salary)}
                    </div>
                  </div>

                  {/* Amount in Words */}
                  <p style={{ fontSize: '12pt', color: '#2A3038', margin: '0 0 4mm 0' }}>
                    <span style={{ fontWeight: 700 }}>Amount in Words: </span>
                    <span>{slip.totals.net_salary_in_words}</span>
                  </p>

                  {/* Divider & System-generated note */}
                  <div style={{ borderTop: '1px solid #CBD5DF', paddingTop: '3mm' }}>
                    <p style={{ fontSize: '12pt', color: '#666B73', margin: 0 }}>
                      This is a system-generated salary slip.
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottom Fixed Footer */}
              <div className="relative z-10 w-full mt-auto">
                <div
                  className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2"
                  style={{ padding: '0 12mm 4mm 12mm', fontSize: '12pt', color: '#2A3038' }}
                >
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 shrink-0" style={{ color: '#1269BA' }} />
                    <span>www.vernoxy.com</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 shrink-0" style={{ color: '#1269BA' }} />
                    <span>vernoxymedia@gmail.com</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 shrink-0" style={{ color: '#1269BA' }} />
                    <span>+91 9624150967 | +91 9054682018</span>
                  </div>
                </div>
                <div className="relative h-[5mm] w-full overflow-hidden">
                  <div
                    className="absolute bottom-0 right-0 h-[4mm] w-[105mm]"
                    style={{
                      background: 'linear-gradient(90deg, #D5E7F7 0%, #1269BA 55%, #0D5497 100%)',
                      clipPath: 'polygon(5% 0, 100% 0, 100% 100%, 0 100%)',
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
