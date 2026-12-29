import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  Plus,
  Search,
  Edit2,
  Copy,
  Power,
  Trash2,
  Eye,
  AlertCircle,
  Loader2,
  Layers,
} from 'lucide-react';
import { useSalesRights } from '../hooks/useSalesRights';
import { useDebounce } from '../hooks/useDebounce';
import {
  useQuotationTemplatesList,
  useQuotationTemplateMutations,
  type QuotationTemplateSummaryDto,
} from '../hooks/useQuotationTemplates';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { parseApiError } from '../utils/error';

export const QuotationTemplatesListPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const isFromTemplateMaster = searchParams.get('from') === 'template-master';
  const fromQuery = isFromTemplateMaster ? '?from=template-master' : '';
  const clientId = id ? Number(id) : NaN;
  const hasClient = Number.isInteger(clientId) && clientId > 0;
  const baseMasterPath = hasClient
    ? `/sales/clients/${clientId}/quotation-master`
    : '/sales/quotation-master';
  const navigate = useNavigate();
  const { isAdmin } = useSalesRights();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuotationTemplateSummaryDto | null>(null);

  const isActiveParam = statusFilter === 'all' ? undefined : statusFilter === 'active';
  const { data: templates = [], isLoading, isError, refetch } = useQuotationTemplatesList({
    q: debouncedSearch.trim() || undefined,
    is_active: isActiveParam,
  });

  const { duplicate, setStatus, remove } = useQuotationTemplateMutations();

  const handleDuplicate = async (t: QuotationTemplateSummaryDto) => {
    setActionError(null);
    try {
      const copy = await duplicate.mutateAsync(t.template_id);
      navigate(`${baseMasterPath}/${copy.template_id}/edit${fromQuery}`);
    } catch (err) {
      setActionError(parseApiError(err).message || 'Could not duplicate template.');
    }
  };

  const handleToggleStatus = async (t: QuotationTemplateSummaryDto) => {
    setActionError(null);
    try {
      await setStatus.mutateAsync({ id: t.template_id, is_active: !t.is_active });
    } catch (err) {
      setActionError(parseApiError(err).message || 'Could not update template status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await remove.mutateAsync(deleteTarget.template_id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(parseApiError(err).message || 'Could not delete template.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to={
              isFromTemplateMaster
                ? '/admin/templates'
                : hasClient
                ? `/sales/clients/${clientId}`
                : '/sales/clients'
            }
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            {isFromTemplateMaster
              ? 'Back to Template Master'
              : hasClient
              ? 'Back to Client'
              : 'Back to Clients'}
          </Link>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Quotation Master</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Manage quotation templates by service.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate(`${baseMasterPath}/new${fromQuery}`)}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              New Type
            </button>
          )}
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name, service type, or title..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-blue-500/10"
          />
        </div>

        <div role="tablist" aria-label="Template status" className="inline-flex self-start rounded-xl bg-slate-100 p-1 text-xs font-semibold sm:self-auto">
          {([
            ['all', 'All'],
            ['active', 'Active'],
            ['inactive', 'Inactive'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={statusFilter === val}
              onClick={() => setStatusFilter(val)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 transition ${
                statusFilter === val ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Body */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
              <div className="h-5 w-2/3 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-1/2 rounded bg-slate-100" />
              <div className="mt-8 h-9 w-full rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-10 text-center">
          <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
          <p className="text-sm font-semibold text-slate-800">Could not load quotation templates.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 inline-flex h-9 cursor-pointer items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Try again
          </button>
        </div>
      ) : templates.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={search || statusFilter !== 'all' ? 'No matching templates' : 'No quotation templates yet'}
          description={
            search || statusFilter !== 'all'
              ? 'Try clearing your search or status filter.'
              : isAdmin
              ? 'Create your first quotation template to standardize service scopes and commercial items.'
              : 'Ask an administrator to create quotation templates.'
          }
          actionLabel={isAdmin && !search && statusFilter === 'all' ? 'New Template' : undefined}
          onAction={
            isAdmin && !search && statusFilter === 'all'
              ? () => navigate(`${baseMasterPath}/new${fromQuery}`)
              : undefined
          }
        />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {templates.map((t) => (
            <div
              key={t.template_id}
              className={`flex flex-col gap-3 p-4 transition sm:px-5 lg:flex-row lg:items-center lg:justify-between ${
                !t.is_active ? 'bg-slate-50/70 opacity-75' : 'bg-white hover:bg-slate-50/70'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-sm font-bold text-slate-900 sm:text-base" title={t.name}>
                    {t.name}
                  </h2>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                      t.is_active
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                        : 'bg-slate-100 text-slate-600 ring-slate-200'
                    }`}
                  >
                    {t.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="truncate text-xs text-slate-600">{t.title}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-blue-600">{t.service_type}</span>
                  <span>&bull;</span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    {t.item_count} {t.item_count === 1 ? 'commercial item' : 'commercial items'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate(`${baseMasterPath}/${t.template_id}/edit${fromQuery}`)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={duplicate.isPending}
                      onClick={() => handleDuplicate(t)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {duplicate.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                      Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={setStatus.isPending}
                      onClick={() => handleToggleStatus(t)}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                        t.is_active
                          ? 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {t.is_active ? 'Disable' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      title="Delete template"
                      aria-label={`Delete ${t.name}`}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`${baseMasterPath}/${t.template_id}`)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Quotation Template"
        message={`Are you sure you want to delete "${deleteTarget?.name}"?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={remove.isPending}
      />
    </div>
  );
};
