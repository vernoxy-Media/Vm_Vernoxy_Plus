import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Edit2,
  Eye,
  GitBranch,
  Download,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import {
  useQuotationsList,
  useQuotationMutations,
  fetchQuotationPdfLink,
  downloadQuotationPdfDirect,
  downloadQuotationDocxDirect,
  openPdfTabPlaceholder,
  showPdfTabError,
  type QuotationOwner,
  type QuotationStatus,
  type QuotationSummaryDto,
} from '../../hooks/useQuotations';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { QuotationSetupModal } from '../quotations/QuotationSetupModal';
import { parseApiError } from '../../utils/error';
import { istToday } from '@/shared/utils/ist';
import { Spinner } from '@/shared/ui/Loader';

const STATUS_STYLES: Record<QuotationStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  sent: 'bg-blue-50 text-blue-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
};

const formatInr = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(val);

export interface ClientQuotationsSectionProps {
  clientId?: number;
  owner?: QuotationOwner;
  ownerLabel?: string;
  canCreate?: boolean;
  showHeaderActions?: boolean;
}

export const ClientQuotationsSection: React.FC<ClientQuotationsSectionProps> = ({
  clientId,
  owner: ownerProp,
  ownerLabel,
  canCreate = true,
  showHeaderActions = true,
}) => {
  const owner: QuotationOwner = ownerProp ?? { type: 'client', id: clientId ?? 0 };
  const baseOwnerPath =
    owner.type === 'lead' ? `/sales/leads/${owner.id}` : `/sales/clients/${owner.id}`;

  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuotationStatus>('all');
  const debouncedSearch = useDebounce(search, 250);

  const { data, isLoading, isError, error, refetch } = useQuotationsList(owner, {
    search: debouncedSearch,
    status: statusFilter === 'all' ? undefined : statusFilter,
  });
  const { revise, remove } = useQuotationMutations(owner);

  const [setupOpen, setSetupOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<QuotationSummaryDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);

  const quotations = data ?? [];

  const handlePreviewPdf = async (q: QuotationSummaryDto) => {
    setActionError(null);
    const win = openPdfTabPlaceholder();
    setPdfBusyKey(`preview-${q.quotation_id}`);
    try {
      const link = await fetchQuotationPdfLink(owner, q.quotation_id);
      if (win && !win.closed) {
        win.location.replace(link.url);
      } else {
        window.open(link.url, '_blank');
      }
    } catch (err) {
      const msg = parseApiError(err).message || 'Could not generate PDF preview.';
      showPdfTabError(win, msg);
      setActionError(msg);
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleDownloadPdf = async (q: QuotationSummaryDto) => {
    setActionError(null);
    setPdfBusyKey(`download-${q.quotation_id}`);
    try {
      await downloadQuotationPdfDirect(owner, q.quotation_id);
    } catch (err) {
      setActionError(parseApiError(err).message || 'Could not download PDF.');
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleDownloadDocx = async (q: QuotationSummaryDto) => {
    setActionError(null);
    setPdfBusyKey(`docx-${q.quotation_id}`);
    try {
      await downloadQuotationDocxDirect(owner, q.quotation_id);
    } catch (err) {
      setActionError(parseApiError(err).message || 'Could not download Word document.');
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleRevise = async (q: QuotationSummaryDto) => {
    setActionError(null);
    try {
      const created = await revise.mutateAsync(q.quotation_id);
      navigate(`${baseOwnerPath}/quotations/${created.quotation_id}/edit`);
    } catch (err) {
      setActionError(parseApiError(err).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await remove.mutateAsync(deleteTarget.quotation_id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(parseApiError(err).message);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              Quotations ({quotations.length})
            </h2>
            <p className="text-xs text-slate-500">
              {owner.type === 'lead'
                ? 'Quotations prepared for this lead.'
                : 'Quotations prepared for this client.'}
            </p>
          </div>
        </div>

        {showHeaderActions && (
          <div className="flex flex-wrap items-center gap-2">
            {owner.type === 'client' && (
              <button
                type="button"
                onClick={() => navigate(`/sales/clients/${owner.id}/quotation-master`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                Quotation Master
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Quotation
              </button>
            )}
          </div>
        )}
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search offer number, title, or type..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
          {(['all', 'draft', 'sent', 'accepted', 'rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition cursor-pointer ${statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Table / List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-500">
          <Spinner className="mr-2 h-4 w-4 text-blue-600" />
          Loading quotations...
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-6 text-center">
          <p className="text-xs font-medium text-rose-800">{parseApiError(error).message}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700"
          >
            Try Again
          </button>
        </div>
      ) : quotations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
          <p className="text-sm font-medium text-slate-600">
            {search || statusFilter !== 'all'
              ? `No matching quotations for this ${owner.type}.`
              : `No quotations created for this ${owner.type} yet.`}
          </p>
          {!search && statusFilter === 'all' && canCreate && showHeaderActions && (
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Quotation
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
          {quotations.map((q) => {
            const isDraft = q.status === 'draft';
            const revLabel = `Rev ${String(q.revision).padStart(2, '0')}`;
            return (
              <div
                key={q.quotation_id}
                className="flex flex-col gap-3 bg-white p-4 transition hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      {q.offer_number}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {revLabel}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLES[q.status]}`}
                    >
                      {q.status}
                    </span>
                  </div>
                  <p className="truncate text-sm font-semibold text-slate-900">{q.title}</p>
                  <p className="text-xs text-slate-500">
                    {q.service_type} &bull; {q.quotation_date} &bull;{' '}
                    {q.valid_until && (
                      <span className={q.status === 'sent' && q.valid_until < istToday() ? 'font-semibold text-rose-600' : ''}>
                        {q.status === 'sent' && q.valid_until < istToday() ? 'Expired on' : 'Valid until'} {q.valid_until} &bull;{' '}
                      </span>
                    )}
                    <span className="font-semibold text-slate-700">
                      {formatInr(
                        (q.gst_percent ?? 0) > 0
                          ? Math.round(q.numeric_total * (1 + (q.gst_percent ?? 0) / 100) * 100) / 100
                          : q.numeric_total,
                      )}
                    </span>{' '}
                    <span>
                      {(q.gst_percent ?? 0) > 0 ? `(Incl. ${q.gst_percent}% GST)` : '(GST extra)'}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate(`${baseOwnerPath}/quotations/${q.quotation_id}`)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                  <button
                    type="button"
                    disabled={pdfBusyKey === `preview-${q.quotation_id}`}
                    onClick={() => handlePreviewPdf(q)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    {pdfBusyKey === `preview-${q.quotation_id}` ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    Preview
                  </button>
                  {isDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`${baseOwnerPath}/quotations/${q.quotation_id}/edit`)
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                  {!isDraft && (
                    <button
                      type="button"
                      disabled={revise.isPending}
                      onClick={() => handleRevise(q)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Revise
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pdfBusyKey === `docx-${q.quotation_id}`}
                    onClick={() => handleDownloadDocx(q)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                  >
                    {pdfBusyKey === `docx-${q.quotation_id}` ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Download as Word
                  </button>
                  <button
                    type="button"
                    disabled={pdfBusyKey === `download-${q.quotation_id}`}
                    onClick={() => handleDownloadPdf(q)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    {pdfBusyKey === `download-${q.quotation_id}` ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Download as PDF
                  </button>
                  {isDraft && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(q)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete draft"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <QuotationSetupModal
        isOpen={setupOpen}
        onClose={() => setSetupOpen(false)}
        owner={owner}
        ownerLabel={ownerLabel}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Draft Quotation"
        message={`Are you sure you want to delete "${deleteTarget?.offer_number}"?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={remove.isPending}
      />
    </div>
  );
};
