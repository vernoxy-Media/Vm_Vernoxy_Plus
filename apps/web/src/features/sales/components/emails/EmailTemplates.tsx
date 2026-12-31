import React, { useState } from 'react';
import { Eye, Mail, Paperclip, Pencil, Plus, Power, Search } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { previewEmailTemplate, useEmailTemplate, useEmailTemplateMasters, useEmailTemplates, useSaveEmailTemplate } from '../../hooks/useEmails';
import type { EmailDocumentRef, EmailTemplateDetail, EmailTemplateMasters } from '../../types/email.types';
import { parseApiError } from '../../utils/error';
import { FieldError, LoadError, Lozenge, Notice, cardCls, inputCls, labelCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Attachments } from './Attachments';
import { EmailEditor, emailTextCls } from './EmailEditor';

/** Email Template Master: a tab of Campaign Management, and a page of Master Data. */
export const EmailTemplates: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useEmailTemplates();
  const { data: masters } = useEmailTemplateMasters();
  const save = useSaveEmailTemplate();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const q = search.trim().toLowerCase();
  const all = data?.items ?? [];
  const items = all.filter((t) => (!category || t.category === category) && (!q || `${t.name} ${t.subject}`.toLowerCase().includes(q)));

  return (
    <section className="space-y-3" aria-label="Email templates">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input className={`${inputCls} !pl-8`} placeholder="Search templates" aria-label="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${inputCls} !w-auto`} aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {masters?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" className={`${primaryBtn} max-sm:w-full sm:ml-auto`} disabled={!masters} onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New template</button>
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {isLoading ? <SectionLoader /> : isError ? <LoadError error={error} onRetry={() => void refetch()} /> : items.length === 0 ? (
        <EmptyState icon={Mail} title={all.length > 0 ? 'No templates match' : 'No email templates yet'} description={all.length > 0 ? 'Try another name or category.' : 'Write the emails your team sends often. The company and contact names are filled in by themselves.'} />
      ) : (
        <ul className={`${cardCls} divide-y divide-[#EBECF0]`}>
          {items.map((t) => (
            <li key={t.template_id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2"><span className="break-words text-sm font-semibold text-[#172B4D]">{t.name}</span><Lozenge status={t.is_active ? 'Active' : 'Inactive'} /></p>
                <p className="truncate text-sm text-[#42526E]">{t.subject}</p>
                <p className="flex items-center gap-1 text-xs text-[#5E6C84]">{t.category}{t.document_ids.length > 0 && <> · <Paperclip className="h-3 w-3" aria-hidden="true" /> {t.document_ids.length} attached</>}</p>
              </div>
              <button type="button" className={`${secondaryBtn} max-sm:w-11 max-sm:px-0`} aria-label={`Edit ${t.name}`} onClick={() => setEditing(t.template_id)}><Pencil className="h-4 w-4" /> <span className="hidden sm:inline">Edit</span></button>
              <button
                type="button"
                className={`${secondaryBtn} max-sm:w-11 max-sm:px-0`}
                aria-label={`${t.is_active ? 'Make inactive' : 'Make active'}: ${t.name}`}
                disabled={save.isPending}
                onClick={() => { setProblem(null); save.mutate({ id: t.template_id, values: { is_active: !t.is_active } }, { onError: (e) => setProblem(parseApiError(e).message) }); }}
              >
                <Power className="h-4 w-4" /> <span className="hidden sm:inline">{t.is_active ? 'Make inactive' : 'Make active'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {masters && editing === 'new' && <TemplateForm masters={masters} template={null} onClose={() => setEditing(null)} />}
      {masters && typeof editing === 'number' && <EditTemplate id={editing} masters={masters} onClose={() => setEditing(null)} />}
    </section>
  );
};

const EditTemplate: React.FC<{ id: number; masters: EmailTemplateMasters; onClose: () => void }> = ({ id, masters, onClose }) => {
  const { data, isError, error, refetch } = useEmailTemplate(id);
  if (data) return <TemplateForm masters={masters} template={data} onClose={onClose} />;
  return <Modal isOpen onClose={onClose} title="Edit template">{isError ? <LoadError error={error} onRetry={() => void refetch()} /> : <SectionLoader />}</Modal>;
};

const TemplateForm: React.FC<{ masters: EmailTemplateMasters; template: EmailTemplateDetail | null; onClose: () => void }> = ({ masters, template, onClose }) => {
  const save = useSaveEmailTemplate();
  const [v, setV] = useState({ name: template?.name ?? '', category: template?.category ?? '', subject: template?.subject ?? '', body_html: template?.body_html ?? '' });
  const [documents, setDocuments] = useState<EmailDocumentRef[]>(template?.documents ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ subject: string; body_html: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const set = (change: Partial<typeof v>) => {
    setV((x) => ({ ...x, ...change }));
    setDirty(true);
    setErrors((e) => ({ ...e, [Object.keys(change)[0]]: '' }));
  };
  const close = () => {
    if (save.isPending || (dirty && !window.confirm('Close without saving? Your changes will be lost.'))) return;
    onClose();
  };
  const submit = () => {
    const next = Object.fromEntries(Object.entries(v).filter(([, x]) => !x.trim()).map(([k]) => [k, 'Please fill this field.']));
    setErrors(next);
    setProblem(null);
    if (Object.keys(next).length > 0) return setPreview(null);
    save.mutate({ id: template?.template_id ?? null, values: { ...v, document_ids: documents.map((d) => d.document_id) } }, {
      onSuccess: onClose,
      onError: (e) => {
        const { fieldErrors, message } = parseApiError(e);
        setPreview(null);
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) setProblem(message);
      },
    });
  };
  const show = async () => {
    if (preview) return setPreview(null);
    setProblem(null);
    try {
      setPreview(await previewEmailTemplate(v));
    } catch (e) {
      setProblem(parseApiError(e).message);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      closeOnBackdrop={false}
      size="xl"
      title={template ? 'Edit template' : 'New template'}
      footer={
        <>
          <button type="button" className={`${secondaryBtn} sm:mr-auto`} onClick={() => void show()}><Eye className="h-4 w-4" /> {preview ? 'Back to editing' : 'Preview'}</button>
          <button type="button" className={secondaryBtn} onClick={close} disabled={save.isPending}>Cancel</button>
          <button type="button" className={primaryBtn} onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save template'}</button>
        </>
      }
    >
      {problem && <Notice tone="error">{problem}</Notice>}
      {preview ? (
        <div data-testid="template-preview">
          <p className="mb-3 text-xs text-[#5E6C84]">With sample names. The real ones are filled in for each company.</p>
          <p className="border-b border-[#DFE1E6] pb-2 text-base font-semibold text-[#172B4D]">{preview.subject || 'No subject'}</p>
          {/* Cleaned by the server */}
          <div className={`${emailTextCls} py-3`} dangerouslySetInnerHTML={{ __html: preview.body_html }} />
          {documents.length > 0 && <p className="flex items-start gap-1.5 border-t border-[#DFE1E6] pt-2 text-sm text-[#42526E]"><Paperclip className="mt-0.5 h-4 w-4 shrink-0" /> {documents.map((d) => d.name).join(', ')}</p>}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="tpl-name">Template name <span className="text-[#BF2600]">*</span></label>
              <input id="tpl-name" className={inputCls} maxLength={150} value={v.name} onChange={(e) => set({ name: e.target.value })} />
              <FieldError message={errors.name} />
            </div>
            <div>
              <label className={labelCls} htmlFor="tpl-category">Category <span className="text-[#BF2600]">*</span></label>
              <select id="tpl-category" className={inputCls} value={v.category} onChange={(e) => set({ category: e.target.value })}>
                <option value="">Select a category</option>
                {masters.categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <FieldError message={errors.category} />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="tpl-subject">Subject <span className="text-[#BF2600]">*</span></label>
            <div className="flex flex-wrap gap-2">
              <input id="tpl-subject" className={`${inputCls} min-w-0 flex-1 basis-52`} maxLength={300} value={v.subject} onChange={(e) => set({ subject: e.target.value })} />
              <select aria-label="Insert field in subject" className={`${inputCls} !w-auto`} value="" onChange={(e) => set({ subject: `${v.subject}${v.subject && !v.subject.endsWith(' ') ? ' ' : ''}{{${e.target.value}}}` })}>
                <option value="">Insert field</option>
                {masters.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </div>
            <FieldError message={errors.subject} />
          </div>
          <div>
            <span className={labelCls}>Message <span className="text-[#BF2600]">*</span></span>
            <EmailEditor label="Message" fields={masters.fields} value={v.body_html} invalid={Boolean(errors.body_html)} onChange={(body_html) => set({ body_html })} />
            <FieldError message={errors.body_html} />
          </div>
          <div>
            <span className={labelCls}>Attachments</span>
            <Attachments value={documents} onChange={(d) => { setDocuments(d); setDirty(true); setErrors((e) => ({ ...e, document_ids: '' })); }} />
            <FieldError message={errors.document_ids} />
          </div>
        </>
      )}
    </Modal>
  );
};
