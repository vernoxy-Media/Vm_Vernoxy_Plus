import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Plus,
  Search,
  Edit3,
  Power,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  Download,
  Trash2,
} from 'lucide-react';
import { getAccessToken } from '@vernoxy-pulse/api-client';
import {
  TemplateCategoryKey,
  TemplateMasterItem,
  useTemplateCategoriesQuery,
  useTemplateMasterListQuery,
  useTemplateMasterMutations,
} from '../hooks/use-template-master';
import {
  renderTemplateSamplePreview,
  TEMPLATE_SAMPLE_PREVIEW_CSS,
} from '../utils/sample-preview';
import { QuotationTemplatePreview } from '../components/QuotationTemplatePreview';
import { VernoxyLetterheadShell } from '../../../shared/components/VernoxyLetterheadShell';
import { Spinner } from '@/shared/ui/Loader';

const CATEGORY_BADGE: Record<TemplateCategoryKey, string> = {
  quotation: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  salary_slip: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  internship_confirmation: 'bg-sky-50 text-sky-700 border-sky-200',
  internship_completion: 'bg-amber-50 text-amber-700 border-amber-200',
};

export const TemplateMasterListPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<TemplateCategoryKey | ''>('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [previewItem, setPreviewItem] = useState<TemplateMasterItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TemplateMasterItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: categories = [] } = useTemplateCategoriesQuery();
  const { data, isLoading, isError, refetch } = useTemplateMasterListQuery({
    search,
    category,
    status,
    page,
    limit: 15,
  });
  const { activate, deactivate, toggleQuotationStatus, remove, removeQuotationTemplate } =
    useTemplateMasterMutations();

  const isDeleting = remove.isPending || removeQuotationTemplate.isPending;

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      if (deleteTarget.category === 'quotation') {
        await removeQuotationTemplate.mutateAsync(deleteTarget.template_id);
      } else {
        await remove.mutateAsync(deleteTarget.template_id);
      }
      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete template.');
    }
  };

  const handleToggleActive = async (item: TemplateMasterItem) => {
    if (item.category === 'quotation') {
      await toggleQuotationStatus.mutateAsync({
        id: item.template_id,
        is_active: !item.is_active,
      });
      return;
    }
    if (item.is_active) {
      await deactivate.mutateAsync(item.template_id);
    } else {
      await activate.mutateAsync(item.template_id);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Template Master</h1>
            <p className="text-xs text-slate-500">
              Manage reusable document templates across Quotation, Salary Slip, and Internship Letters.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/sales/quotation-master/new"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
          >
            <ExternalLink className="w-4 h-4" />
            <span>New Quotation Template</span>
          </Link>
          <Link
            to="/admin/templates/new"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Create Template</span>
          </Link>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setCategory('');
            setPage(1);
          }}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
            category === ''
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => {
              setCategory(cat.key);
              setPage(1);
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
              category === cat.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search templates by name or purpose..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-4 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          {(['all', 'active', 'inactive'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setStatus(s);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                status === s ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Spinner className="w-5 h-5 text-blue-600" />
            <span>Loading templates...</span>
          </div>
        ) : isError ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-rose-600 font-medium">Failed to load templates.</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200"
            >
              Retry
            </button>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No templates found matching the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Template Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Purpose</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.items.map((item) => (
                  <tr key={`${item.category}-${item.template_id}`} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{item.name}</span>
                        {item.is_readonly && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            Read-only
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          CATEGORY_BADGE[item.category] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {item.category_label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 max-w-md truncate" title={item.purpose}>
                      {item.purpose}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          item.is_active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {item.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 text-xs whitespace-nowrap">
                      {new Date(item.created_at).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {item.is_readonly && item.editor_url ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                            title="View template preview"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <Link
                            to={`${item.editor_url}?from=template-master`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </Link>
                          <button
                            type="button"
                            disabled={toggleQuotationStatus.isPending}
                            onClick={() => handleToggleActive(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                              item.is_active
                                ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{item.is_active ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(item);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                            title="Delete template"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                            title="View template format"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <Link
                            to={`/admin/templates/${item.template_id}/edit`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </Link>
                          <button
                            type="button"
                            disabled={activate.isPending || deactivate.isPending}
                            onClick={() => handleToggleActive(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                              item.is_active
                                ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{item.is_active ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(item);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                            title="Delete template"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && data.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50/50 text-xs text-slate-600">
            <span>
              Page {data.page} of {data.total_pages} ({data.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Template</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to delete{' '}
                  <span className="font-semibold text-slate-900">{deleteTarget.name}</span>?
                  Existing generated documents using this template will not be affected.
                </p>
              </div>
            </div>
            {deleteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting && <Spinner className="w-3.5 h-3.5" />}
                <span>{isDeleting ? 'Deleting...' : 'Delete Template'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-900 text-sm">{previewItem.name}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                    Preview with sample data
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {previewItem.category_label} • {previewItem.purpose}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {previewItem.category !== 'quotation' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const token = getAccessToken();
                      const res = await fetch(
                        `/api/v1/admin/templates/${previewItem.template_id}/sample-docx`,
                        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
                      );
                      if (!res.ok) return;
                      const disp = res.headers.get('content-disposition') || '';
                      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = fnMatch?.[1] || `${previewItem.name.replace(/\s+/g, '_')}_Sample.docx`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download as Word</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto bg-slate-100/80 flex justify-center">
              {previewItem.category === 'quotation' ? (
                <div className="w-full bg-white rounded-xl p-4">
                  <QuotationTemplatePreview templateId={previewItem.template_id} />
                </div>
              ) : (
                <>
                  <style>{TEMPLATE_SAMPLE_PREVIEW_CSS}</style>
                  {previewItem.category === 'internship_confirmation' ||
                  previewItem.category === 'internship_completion' ? (
                    <VernoxyLetterheadShell
                      showWatermark={previewItem.category !== 'internship_confirmation'}
                      className="w-full border border-slate-200 rounded-xl shadow-sm"
                    >
                      <div
                        className="tpl-sample-preview true-size"
                        dangerouslySetInnerHTML={{
                          __html: renderTemplateSamplePreview(
                            previewItem.content_html,
                            categories.find((c) => c.key === previewItem.category)?.placeholders ?? [],
                          ),
                        }}
                      />
                    </VernoxyLetterheadShell>
                  ) : (
                    <div
                      className={`tpl-sample-preview true-size bg-white shadow-sm ${
                        previewItem.category === 'salary_slip'
                          ? 'w-full max-w-[210mm] overflow-x-auto'
                          : 'w-full border border-slate-200 rounded-xl p-6'
                      }`}
                      dangerouslySetInnerHTML={{
                        __html: renderTemplateSamplePreview(
                          previewItem.content_html,
                          categories.find((c) => c.key === previewItem.category)?.placeholders ?? [],
                        ),
                      }}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
