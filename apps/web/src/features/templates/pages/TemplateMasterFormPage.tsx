import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle, ExternalLink } from 'lucide-react';
import {
  TemplateCategoryKey,
  useTemplateCategoriesQuery,
  useTemplateMasterDetailQuery,
  useTemplateMasterMutations,
} from '../hooks/use-template-master';
import { TemplateRichTextEditor } from '../components/TemplateRichTextEditor';
import { parseApiError } from '@/shared/utils/api-error';
import {
  NAME_MAX,
  PURPOSE_MAX,
  TEMPLATE_FIELD_ORDER,
  validateTemplateForm,
  type TemplateField,
} from '../utils/template-form';
import { useUnsavedChanges } from '@/shared/hooks/useUnsavedChanges';
import { Spinner } from '@/shared/ui/Loader';

const inputClass = (invalid: boolean) =>
  `w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-hidden focus:ring-2 ${
    invalid ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
  }`;

/** A label, its control and the message under it, tied together for screen readers. */
const Field: React.FC<{
  id: string;
  label: string;
  error?: string;
  counter?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ id, label, error, counter, className, children }) => (
  <div className={className}>
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {label} <span className="text-rose-600" aria-hidden="true">*</span>
      </label>
      {counter && <span className="text-xs text-slate-400 tabular-nums">{counter}</span>}
    </div>
    {children}
    {error && (
      <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
      </p>
    )}
  </div>
);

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
  // Messages appear after the first try to save, and each one goes away as its field is filled in
  const [showErrors, setShowErrors] = useState(false);
  const statusLabelId = useId();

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
  const fieldErrors = useMemo(
    () => (showErrors ? validateTemplateForm({ name, category, purpose, contentHtml }) : {}),
    [showErrors, name, category, purpose, contentHtml],
  );
  const describe = (field: TemplateField) =>
    fieldErrors[field] ? { 'aria-invalid': true, 'aria-describedby': `template-${field}-error` } : {};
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

    setError(null);
    const problems = validateTemplateForm({ name, category, purpose, contentHtml });
    const first = TEMPLATE_FIELD_ORDER.find((field) => problems[field]);
    if (first) {
      setShowErrors(true);
      if (first === 'content') setEditorMode('rich');
      // The editor is only on the page in Edit mode, so the focus waits for it to be drawn
      window.setTimeout(() => {
        const el = document.getElementById(`template-${first}`);
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 0);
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
        <Spinner className="w-5 h-5 text-blue-600" />
        <span>Loading template...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-6xl space-y-5 pb-28 sm:space-y-6 sm:pb-12">
      <div className="flex items-center gap-3">
        <Link
          to="/admin/templates"
          aria-label="Back to templates"
          onClick={(e) => {
            if (!confirmLeave()) e.preventDefault();
          }}
          className="shrink-0 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 sm:text-xl">{isNew ? 'Create Template' : 'Edit Template'}</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Fields marked <span className="text-rose-600">*</span> are required.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
        {!isQuotation && (
          <Field id="template-name" label="Template Name" error={fieldErrors.name} className="sm:col-span-2">
            <input
              id="template-name"
              type="text"
              required
              maxLength={NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Standard Monthly Salary Slip"
              className={inputClass(Boolean(fieldErrors.name))}
              {...describe('name')}
            />
          </Field>
        )}

        <Field id="template-category" label="Category" error={fieldErrors.category} className={isQuotation ? 'sm:col-span-2' : undefined}>
          <select
            id="template-category"
            required
            value={category}
            onChange={(e) => setCategory(e.target.value as TemplateCategoryKey)}
            className={inputClass(Boolean(fieldErrors.category))}
            {...describe('category')}
          >
            {categories.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {cat.label}
              </option>
            ))}
          </select>
        </Field>

        {!isQuotation && (
          <>
            <div>
              <p id={statusLabelId} className="mb-1.5 text-sm font-medium text-slate-800">Status</p>
              <div role="group" aria-labelledby={statusLabelId} className="flex gap-1 rounded-xl bg-slate-100 p-1">
                {([true, false] as const).map((active) => (
                  <button
                    key={String(active)}
                    type="button"
                    aria-pressed={isActive === active}
                    onClick={() => setIsActive(active)}
                    className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                      isActive === active
                        ? `bg-white shadow-2xs ${active ? 'text-emerald-700' : 'text-slate-900'}`
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {active ? 'Active' : 'Inactive'}
                  </button>
                ))}
              </div>
            </div>

            <Field
              id="template-purpose"
              label="Purpose"
              error={fieldErrors.purpose}
              counter={`${purpose.length}/${PURPOSE_MAX}`}
              className="sm:col-span-2 lg:col-span-4"
            >
              <textarea
                id="template-purpose"
                rows={2}
                required
                maxLength={PURPOSE_MAX}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="When is this template used?"
                className={inputClass(Boolean(fieldErrors.purpose))}
                {...describe('purpose')}
              />
            </Field>
          </>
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
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
            <TemplateRichTextEditor
              error={fieldErrors.content}
              value={contentHtml}
              onChange={setContentHtml}
              onContentNormalized={handleContentNormalized}
              mode={editorMode}
              onModeChange={setEditorMode}
              placeholders={activeCategoryMeta?.placeholders ?? []}
            />
          </div>

          {/* Bottom Save Bar */}
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:justify-end sm:border-0 sm:bg-transparent sm:p-0">
            <Link
              to="/admin/templates"
              onClick={(e) => {
                if (!confirmLeave()) e.preventDefault();
              }}
              className="flex-1 sm:flex-none text-center px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saveDisabled}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {saving ? (
                <Spinner className="w-4 h-4" />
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
