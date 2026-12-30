import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { useSalesRights } from '../hooks/useSalesRights';
import {
  useQuotationTemplate,
  useQuotationTemplateDefaults,
  useQuotationTemplateMutations,
  useServiceOptions,
  type QuotationTemplateItemDto,
} from '../hooks/useQuotationTemplates';
import { parseApiError } from '../utils/error';
import { useUnsavedChanges } from '@/shared/hooks/useUnsavedChanges';
import { Spinner } from '@/shared/ui/Loader';

const INPUT =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-50 disabled:text-slate-600';
const TEXTAREA =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-50 disabled:text-slate-600';

const emptyItem = (index: number): QuotationTemplateItemDto => ({
  sr_no: index + 1,
  service_name: '',
  description: '',
  key_features: '',
  unit: 'Each',
  amount: null,
  amount_note: '',
  sort_order: index + 1,
});

export const QuotationTemplateFormPage: React.FC = () => {
  const { id, templateId: templateIdParam } = useParams<{ id?: string; templateId?: string }>();
  const [searchParams] = useSearchParams();
  const isFromTemplateMaster = searchParams.get('from') === 'template-master';
  const fromQuery = isFromTemplateMaster ? '?from=template-master' : '';
  const clientId = id ? Number(id) : NaN;
  const hasClient = Number.isInteger(clientId) && clientId > 0;
  const baseTemplatesPath = hasClient
    ? `/sales/clients/${clientId}/quotation-master`
    : '/sales/quotation-master';
  const backDestination = isFromTemplateMaster
    ? '/admin/templates/new?category=quotation'
    : baseTemplatesPath;
  const saveDestination = `${baseTemplatesPath}${fromQuery}`;
  const templateId = templateIdParam ? Number(templateIdParam) : undefined;
  const isNew = !templateId;
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useSalesRights();
  const readOnly = !isAdmin || (!isNew && !location.pathname.endsWith('/edit'));

  const { data: existing, isLoading, isError, refetch } = useQuotationTemplate(templateId);
  const { data: defaults, isLoading: loadingDefaults } = useQuotationTemplateDefaults(isNew);
  const { data: serviceOptions = [] } = useServiceOptions();
  const { create, update } = useQuotationTemplateMutations();

  const [name, setName] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [title, setTitle] = useState('');
  const [aboutUs, setAboutUs] = useState('');
  const [majorServices, setMajorServices] = useState('');
  const [systemOverview, setSystemOverview] = useState('');
  const [keyHighlights, setKeyHighlights] = useState('');
  const [objective, setObjective] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [signatureBlock, setSignatureBlock] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<QuotationTemplateItemDto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const formSnapshot = useMemo(
    () => ({
      name,
      serviceType,
      title,
      aboutUs,
      majorServices,
      systemOverview,
      keyHighlights,
      objective,
      termsAndConditions,
      signatureBlock,
      isActive,
      items,
    }),
    [
      name,
      serviceType,
      title,
      aboutUs,
      majorServices,
      systemOverview,
      keyHighlights,
      objective,
      termsAndConditions,
      signatureBlock,
      isActive,
      items,
    ],
  );

  const { isDirty, hasBaseline, resetBaseline, confirmLeave } = useUnsavedChanges({
    value: formSnapshot,
    enabled: !readOnly,
  });

  useEffect(() => {
    if (isNew && defaults) {
      const nextAboutUs = aboutUs || defaults.about_us;
      const nextMajorServices = majorServices || defaults.major_services;
      const nextTerms = termsAndConditions || defaults.terms_and_conditions;
      const nextSignature = signatureBlock || defaults.signature_block;
      setAboutUs(nextAboutUs);
      setMajorServices(nextMajorServices);
      setTermsAndConditions(nextTerms);
      setSignatureBlock(nextSignature);
      if (!hasBaseline) {
        resetBaseline({
          name: '',
          serviceType: '',
          title: '',
          aboutUs: nextAboutUs,
          majorServices: nextMajorServices,
          systemOverview: '',
          keyHighlights: '',
          objective: '',
          termsAndConditions: nextTerms,
          signatureBlock: nextSignature,
          isActive: true,
          items: [],
        });
      }
    }
  }, [isNew, defaults, hasBaseline, resetBaseline]);

  useEffect(() => {
    if (existing) {
      const normalizedItems = existing.items.map((it, idx) => ({
        ...it,
        sr_no: idx + 1,
        sort_order: idx + 1,
        description: it.description ?? '',
        key_features: it.key_features ?? '',
        unit: it.unit ?? '',
        amount_note: it.amount_note ?? '',
      }));
      const snapshot = {
        name: existing.name,
        serviceType: existing.service_type,
        title: existing.title,
        aboutUs: existing.about_us,
        majorServices: existing.major_services,
        systemOverview: existing.system_overview ?? '',
        keyHighlights: existing.key_highlights ?? '',
        objective: existing.objective ?? '',
        termsAndConditions: existing.terms_and_conditions ?? '',
        signatureBlock: existing.signature_block ?? '',
        isActive: existing.is_active,
        items: normalizedItems,
      };
      setName(snapshot.name);
      setServiceType(snapshot.serviceType);
      setTitle(snapshot.title);
      setAboutUs(snapshot.aboutUs);
      setMajorServices(snapshot.majorServices);
      setSystemOverview(snapshot.systemOverview);
      setKeyHighlights(snapshot.keyHighlights);
      setObjective(snapshot.objective);
      setTermsAndConditions(snapshot.termsAndConditions);
      setSignatureBlock(snapshot.signatureBlock);
      setIsActive(snapshot.isActive);
      setItems(snapshot.items);
      resetBaseline(snapshot);
    }
  }, [existing, resetBaseline]);

  const patchItem = (idx: number, patch: Partial<QuotationTemplateItemDto>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((it, i) => ({ ...it, sr_no: i + 1, sort_order: i + 1 }));
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx).map((it, i) => ({ ...it, sr_no: i + 1, sort_order: i + 1 })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || (!isNew && (!hasBaseline || !isDirty))) return;
    setFormError(null);

    const payload = {
      name: name.trim(),
      service_type: serviceType.trim(),
      title: title.trim(),
      about_us: aboutUs,
      major_services: majorServices,
      system_overview: systemOverview || null,
      key_highlights: keyHighlights || null,
      objective: objective || null,
      terms_and_conditions: termsAndConditions || null,
      signature_block: signatureBlock || null,
      is_active: isActive,
      items: items.map((it, idx) => ({
        sr_no: idx + 1,
        service_name: it.service_name.trim(),
        description: it.description || null,
        key_features: it.key_features || null,
        unit: it.unit?.trim() || null,
        amount: it.amount === null || it.amount === undefined || String(it.amount) === '' ? null : Number(it.amount),
        amount_note: it.amount_note?.trim() || null,
        sort_order: idx + 1,
      })),
    };

    try {
      if (isNew) {
        await create.mutateAsync(payload);
      } else if (templateId) {
        await update.mutateAsync({ id: templateId, body: payload });
      }
      resetBaseline(formSnapshot);
      navigate(saveDestination, { replace: true });
    } catch (err) {
      setFormError(parseApiError(err).message || 'Please check the highlighted fields.');
    }
  };

  if ((templateId && isLoading) || (isNew && loadingDefaults)) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-center gap-3 py-24">
        <Spinner className="h-7 w-7 text-blue-600" />
        <p className="text-sm text-slate-500">Loading template...</p>
      </div>
    );
  }

  if (templateId && isError) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
        <p className="text-sm font-semibold text-slate-800">Could not load template.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Retry
          </button>
          <Link to={backDestination} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
            {isFromTemplateMaster ? 'Back to Template Master' : 'Back to Quotation Master'}
          </Link>
        </div>
      </div>
    );
  }

  const saving = create.isPending || update.isPending;
  const saveDisabled = saving || (!isNew && (!hasBaseline || !isDirty));

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-5xl space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to={backDestination}
            onClick={(e) => {
              if (!confirmLeave()) e.preventDefault();
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {isNew ? 'New Quotation Template' : readOnly ? 'View Quotation Template' : 'Edit Quotation Template'}
            </h1>
            <p className="text-xs text-slate-500">
              Preserve line breaks, **bold** emphasis, and bullet points (● / •) as they should appear in quotations.
            </p>
          </div>
        </div>
      </div>

      {formError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Basic Details */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">1. Template Identity</h2>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              disabled={readOnly}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Active
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Template Name *</label>
            <input
              type="text"
              required
              disabled={readOnly}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Student Teacher Data Management System"
              className={INPUT}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Service *</label>
            <select
              required
              disabled={readOnly}
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              className={INPUT}
            >
              <option value="">Select a service...</option>
              {serviceType &&
                !serviceOptions.some((s) => s.label === serviceType) && (
                  <option value={serviceType}>{serviceType}</option>
                )}
              {serviceOptions.map((s) => (
                <option key={s.code} value={s.label}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Quotation Title *</label>
            <input
              type="text"
              required
              disabled={readOnly}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Quotation For Student & Teacher Management System"
              className={INPUT}
            />
          </div>
        </div>
      </section>

      {/* About Us & Major Services */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900">2. About Us & Our Major Services</h2>
          <p className="text-xs text-slate-500">Pre-filled with standard company profile text for new templates.</p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">About Us *</label>
          <textarea rows={5} required disabled={readOnly} value={aboutUs} onChange={(e) => setAboutUs(e.target.value)} className={TEXTAREA} />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Our Major Services *</label>
          <textarea rows={12} required disabled={readOnly} value={majorServices} onChange={(e) => setMajorServices(e.target.value)} className={TEXTAREA} />
        </div>
      </section>

      {/* Overview (Stored separately so Projects can override/extend later) */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900">3. System Overview, Highlights & Objective</h2>
          <p className="text-xs text-slate-500">Default overview for this template (can be replaced or extended by a linked Project when creating a quotation).</p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">System Overview</label>
          <textarea rows={6} disabled={readOnly} value={systemOverview} onChange={(e) => setSystemOverview(e.target.value)} className={TEXTAREA} />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Key Highlights</label>
          <textarea rows={6} disabled={readOnly} value={keyHighlights} onChange={(e) => setKeyHighlights(e.target.value)} className={TEXTAREA} />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Objective</label>
          <textarea rows={3} disabled={readOnly} value={objective} onChange={(e) => setObjective(e.target.value)} className={TEXTAREA} />
        </div>
      </section>

      {/* Commercial Items */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">4. Commercial Items ({items.length})</h2>
            <p className="text-xs text-slate-500">Add, remove, or reorder line items. Amount can be left blank when using an Amount Note (e.g. Inclusive, As per actual).</p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, emptyItem(prev.length)])}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No commercial items added yet.</p>
        ) : (
          <div className="space-y-4">
            {items.map((item, idx) => (
              <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-100 text-blue-700">{idx + 1}</span>
                    Item #{idx + 1}
                  </span>

                  {!readOnly && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        title="Move up"
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        title="Move down"
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        title="Remove item"
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-8">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Service Name *</label>
                      <input
                        type="text"
                        required
                        disabled={readOnly}
                        value={item.service_name}
                        onChange={(e) => patchItem(idx, { service_name: e.target.value })}
                        className={INPUT}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Unit</label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.unit ?? ''}
                        onChange={(e) => patchItem(idx, { unit: e.target.value })}
                        placeholder="Each / 01"
                        className={INPUT}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Amount (INR)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={readOnly}
                        value={item.amount ?? ''}
                        onChange={(e) => patchItem(idx, { amount: e.target.value === '' ? null : Number(e.target.value) })}
                        placeholder="Optional"
                        className={INPUT}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Amount Note</label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.amount_note ?? ''}
                        onChange={(e) => patchItem(idx, { amount_note: e.target.value })}
                        placeholder="e.g. Inclusive, As per actual"
                        className={INPUT}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">Description</label>
                    <textarea
                      rows={3}
                      disabled={readOnly}
                      value={item.description ?? ''}
                      onChange={(e) => patchItem(idx, { description: e.target.value })}
                      className={TEXTAREA}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">Key Features (bullets / line breaks)</label>
                    <textarea
                      rows={6}
                      disabled={readOnly}
                      value={item.key_features ?? ''}
                      onChange={(e) => patchItem(idx, { key_features: e.target.value })}
                      className={TEXTAREA}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Terms & Signature */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900">5. Commercial Terms & Conditions and Signature</h2>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Terms & Conditions</label>
          <textarea
            rows={14}
            disabled={readOnly}
            value={termsAndConditions}
            onChange={(e) => setTermsAndConditions(e.target.value)}
            className={TEXTAREA}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Signature Block</label>
          <textarea
            rows={4}
            disabled={readOnly}
            value={signatureBlock}
            onChange={(e) => setSignatureBlock(e.target.value)}
            className={TEXTAREA}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs sm:px-6">
        <Link
          to={backDestination}
          onClick={(e) => {
            if (!confirmLeave()) e.preventDefault();
          }}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
        {!readOnly && (
          <button
            type="submit"
            disabled={saveDisabled}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {isNew ? 'Create Template' : 'Save Changes'}
          </button>
        )}
      </div>
    </form>
  );
};
