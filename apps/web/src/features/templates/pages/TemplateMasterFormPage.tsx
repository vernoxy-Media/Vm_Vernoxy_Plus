import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save, Loader2, AlertCircle, ExternalLink } from 'lucide-react';
import {
  TemplateCategoryKey,
  useTemplateCategoriesQuery,
  useTemplateMasterDetailQuery,
  useTemplateMasterMutations,
} from '../hooks/use-template-master';
import { TemplateRichTextEditor } from '../components/TemplateRichTextEditor';
import { parseApiError } from '@/shared/utils/api-error';
import { useUnsavedChanges } from '@/shared/hooks/useUnsavedChanges';

export const TemplateMasterFormPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const templateId = id ? Number(id) : undefined;
  const isNew = !templateId;
  const navigate = useNavigate();

  const initialCategoryParam = searchParams.get('category');
  const initialCategory: TemplateCategoryKey =
    initialCategoryParam === 'quotation' ||
    initialCategoryParam === 'salary_slip' ||
    initialCategoryParam === 'internship_confirmation' ||
    initialCategoryParam === 'internship_completion'
      ? initialCategoryParam
      : 'salary_slip';

  const { data: categories = [] } = useTemplateCategoriesQuery();
  const { data: existing, isLoading } = useTemplateMasterDetailQuery(templateId);
  const { create, update } = useTemplateMasterMutations();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<TemplateCategoryKey>(initialCategory);
  const [purpose, setPurpose] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [editorMode, setEditorMode] = useState<'rich' | 'sample'>('rich');
  const [error, setError] = useState<string | null>(null);

  const formSnapshot = useMemo(
    () => ({
      name,
      category,
      purpose,
      contentHtml,
      isActive,
    }),
    [name, category, purpose, contentHtml, isActive],
  );

  const { isDirty, hasBaseline, resetBaseline, patchBaseline, confirmLeave } =
    useUnsavedChanges({
      value: formSnapshot,
      enabled: !isQuotationMode(category),
    });

  function isQuotationMode(cat: TemplateCategoryKey) {
    return cat === 'quotation';
  }

  useEffect(() => {
    if (isNew) {
      resetBaseline({
        name: '',
        category: initialCategory,
        purpose: '',
        contentHtml: '',
        isActive: true,
      });
    }
  }, [isNew, initialCategory, resetBaseline]);

  useEffect(() => {
    if (existing) {
      const snapshot = {
        name: existing.name,
        category: existing.category,
        purpose: existing.purpose,
        contentHtml: existing.content_html,
        isActive: existing.is_active,
      };
      setName(snapshot.name);
      setCategory(snapshot.category);
      setPurpose(snapshot.purpose);
      setContentHtml(snapshot.contentHtml);
      setIsActive(snapshot.isActive);
      resetBaseline(snapshot);
    }
  }, [existing, resetBaseline]);

  const handleContentNormalized = useCallback(
    (normalizedHtml: string) => {
      setContentHtml(normalizedHtml);
      if (!isDirty) {
        patchBaseline({ contentHtml: normalizedHtml });
      }
    },
    [isDirty, patchBaseline],
  );

  const activeCategoryMeta = categories.find((c) => c.key === category);
  const isQuotation = category === 'quotation';
  const saving = create.isPending || update.isPending;
  const saveDisabled = saving || (!isNew && (!hasBaseline || !isDirty));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isNew && (!hasBaseline || !isDirty)) {
      return;
    }
    if (isQuotation) {
      navigate('/sales/quotation-master/new');
      return;
    }

    if (!name.trim()) {
      setError('Template Name is required.');
      return;
    }
    if (!purpose.trim()) {
      setError('Purpose is required.');
      return;
    }
    if (!contentHtml.trim()) {
      setError('Template Format HTML is required.');
      return;
    }

    try {
      if (isNew) {
        await create.mutateAsync({
          name: name.trim(),
          category,
          purpose: purpose.trim(),
          content_html: contentHtml,
          is_active: isActive,
        });
      } else if (templateId) {
        await update.mutateAsync({
          id: templateId,
          body: {
            name: name.trim(),
            category,
            purpose: purpose.trim(),
            content_html: contentHtml,
            is_active: isActive,
          },
        });
      }
      resetBaseline(formSnapshot);
      navigate('/admin/templates');
    } catch (err: unknown) {
      setError(parseApiError(err).message || 'Failed to save template.');
    }
  };

  if (!isNew && isLoading) {
    return (
      <div className="py-24 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span>Loading template...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/templates"
            onClick={(e) => {
              if (!confirmLeave()) e.preventDefault();
            }}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {isNew ? 'Create Template' : 'Edit Template'}
            </h1>
            <p className="text-xs text-slate-500">
              Configure template metadata, placeholders, and HTML layout.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-2xs">
        <div className={`grid grid-cols-1 gap-4 ${isQuotation ? 'md:grid-cols-1 max-w-md' : 'md:grid-cols-3'}`}>
          {!isQuotation && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Template Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Standard Monthly Salary Slip"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TemplateCategoryKey)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:border-blue-500 focus:outline-hidden"
            >
              {categories.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {!isQuotation && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Status *
              </label>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsActive(true)}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setIsActive(false)}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
                    !isActive
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Inactive
                </button>
              </div>
            </div>
          )}
        </div>

        {!isQuotation && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Purpose *
            </label>
            <textarea
              rows={2}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Describe the intended use of this template..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
            />
          </div>
        )}
      </div>

      {isQuotation ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-2xs">
          <h2 className="text-base font-bold text-slate-900">Quotation Template Builder</h2>
          <p className="text-sm text-slate-600 max-w-xl mx-auto">
            Quotation templates use the dedicated Quotation Master builder (Service Type, Cover &amp; About Us, Commercial Items, and PDF layout).
          </p>
          <Link
            to="/sales/quotation-master/new?from=template-master"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-sm"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open Quotation Template Builder</span>
          </Link>
        </div>
      ) : (
        <>
          {/* Rich Text & HTML Source Editor */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs">
            <TemplateRichTextEditor
              value={contentHtml}
              onChange={setContentHtml}
              onContentNormalized={handleContentNormalized}
              mode={editorMode}
              onModeChange={setEditorMode}
              placeholders={activeCategoryMeta?.placeholders ?? []}
            />
          </div>

          {/* Bottom Save Bar */}
          <div className="flex items-center justify-end gap-3">
            <Link
              to="/admin/templates"
              onClick={(e) => {
                if (!confirmLeave()) e.preventDefault();
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saveDisabled}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{isNew ? 'Create Template' : 'Save Changes'}</span>
            </button>
          </div>
        </>
      )}
    </form>
  );
};
