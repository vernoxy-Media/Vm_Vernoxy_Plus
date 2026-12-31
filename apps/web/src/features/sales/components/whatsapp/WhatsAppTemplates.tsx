import React, { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Paperclip, Plus, Power, RefreshCw, Search, Send } from 'lucide-react';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { SectionLoader } from '@/shared/ui/Loader';
import { useSaveWhatsAppTemplate, useWhatsAppApproval, useWhatsAppTemplate, useWhatsAppTemplateMasters, useWhatsAppTemplates, useWhatsAppTemplateUses } from '../../hooks/useWhatsApp';
import type { WhatsAppDocumentRef, WhatsAppTemplateDetail, WhatsAppTemplateMasters } from '../../types/whatsapp.types';
import { parseApiError } from '../../utils/error';
import { FieldError, LoadError, Lozenge, Notice, cardCls, fmtDateTime, inputCls, labelCls, linkCls, primaryBtn, secondaryBtn, textareaCls } from '../campaigns/campaign-ui';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Bubble, FileField, TEXT_MAX, fillFields, showNumber } from './whatsapp-ui';

type Open = { id: number } | { copyOf: WhatsAppTemplateDetail | null } | null;

/** WhatsApp Template Master: a tab of Campaign Management, and a page of Master Data. */
export const WhatsAppTemplates: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useWhatsAppTemplates();
  const { data: masters } = useWhatsAppTemplateMasters();
  const save = useSaveWhatsAppTemplate();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const q = search.trim().toLowerCase();
  const all = data?.items ?? [];
  const items = all.filter((t) => (!category || t.category === category) && (!q || `${t.name} ${t.body}`.toLowerCase().includes(q)));

  return (
    <section className="space-y-3" aria-label="WhatsApp templates">
      {masters && !masters.connected && <Notice tone="info">WhatsApp is not connected, so templates can be written but not sent for approval. The Admin connects it in Admin settings, WhatsApp Business.</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input className={`${inputCls} !pl-8`} placeholder="Search templates" aria-label="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${inputCls} !w-auto`} aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {masters?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" className={`${primaryBtn} max-sm:w-full sm:ml-auto`} disabled={!masters} onClick={() => setOpen({ copyOf: null })}><Plus className="h-4 w-4" /> New template</button>
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {isLoading ? <SectionLoader /> : isError ? <LoadError error={error} onRetry={() => void refetch()} /> : items.length === 0 ? (
        <EmptyState icon={WhatsAppIcon} title={all.length > 0 ? 'No templates match' : 'No WhatsApp templates yet'} description={all.length > 0 ? 'Try another name or category.' : 'WhatsApp accepts a first message only from a template that Meta has approved. Write one and send it for approval.'} />
      ) : (
        <ul className={`${cardCls} divide-y divide-[#EBECF0]`}>
          {items.map((t) => (
            <li key={t.template_id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <button type="button" className={`${linkCls} cursor-pointer break-words text-left text-sm font-semibold max-sm:py-1.5`} onClick={() => setOpen({ id: t.template_id })}>{t.name}</button>
                  <Lozenge status={t.approval_status} tone={t.approval_status === 'Pending' ? 'yellow' : undefined} />
                  {!t.is_active && <Lozenge status="Inactive" />}
                </p>
                <p className="truncate text-sm text-[#42526E]">{t.body}</p>
                <p className="flex flex-wrap items-center gap-x-1 text-xs text-[#5E6C84]">
                  {t.category} · {masters?.languages.find((l) => l.code === t.language)?.label ?? t.language}
                  {t.media_kind && <> · <Paperclip className="h-3 w-3" aria-hidden="true" /> with a file</>}
                  {t.sent_count > 0 && ` · sent ${t.sent_count.toLocaleString('en-IN')} ${t.sent_count === 1 ? 'time' : 'times'}`}
                </p>
              </div>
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
      {masters && open && 'copyOf' in open && <TemplateForm key={open.copyOf?.template_id ?? 'new'} masters={masters} template={null} from={open.copyOf} onClose={() => setOpen(null)} />}
      {masters && open && 'id' in open && <OpenTemplate id={open.id} masters={masters} onCopy={(t) => setOpen({ copyOf: t })} onClose={() => setOpen(null)} />}
    </section>
  );
};

const OpenTemplate: React.FC<{ id: number; masters: WhatsAppTemplateMasters; onCopy: (t: WhatsAppTemplateDetail) => void; onClose: () => void }> = ({ id, masters, onCopy, onClose }) => {
  const { data, isError, error, refetch } = useWhatsAppTemplate(id);
  if (!data) return <Modal isOpen onClose={onClose} title="WhatsApp template">{isError ? <LoadError error={error} onRetry={() => void refetch()} /> : <SectionLoader />}</Modal>;
  return data.approval_status === 'Draft' || data.approval_status === 'Rejected'
    ? <TemplateForm masters={masters} template={data} from={data} onClose={onClose} />
    : <TemplateView template={data} masters={masters} onCopy={() => onCopy(data)} onClose={onClose} />;
};

// ------------------------------------------------- with Meta: read only ----

const TemplateView: React.FC<{ template: WhatsAppTemplateDetail; masters: WhatsAppTemplateMasters; onCopy: () => void; onClose: () => void }> = ({ template: t, masters, onCopy, onClose }) => {
  const approval = useWhatsAppApproval();
  const { data, isLoading, isError, error, refetch } = useWhatsAppTemplateUses(t.template_id);
  const rows: [string, React.ReactNode][] = [
    ['Approval', <Lozenge key="a" status={t.approval_status} tone={t.approval_status === 'Pending' ? 'yellow' : undefined} />],
    ['Category', t.category],
    ['Language', masters.languages.find((l) => l.code === t.language)?.label ?? t.language],
    ...(t.document ? [['File', t.document.problem ? `${t.document.name} (${t.document.problem})` : t.document.name] as [string, string]] : []),
    ['Template ID', <span key="i" className="[overflow-wrap:anywhere]">{t.provider_id ?? '-'}</span>],
    ['Name at Meta', <span key="n" className="[overflow-wrap:anywhere]">{t.provider_name ?? '-'}</span>],
  ];
  return (
    <Modal
      isOpen
      onClose={onClose}
      size="xl"
      title={t.name}
      footer={
        <>
          <button type="button" className={`${secondaryBtn} sm:mr-auto`} onClick={onCopy}><Copy className="h-4 w-4" /> Make a copy</button>
          <button type="button" className={secondaryBtn} disabled={approval.isPending || !masters.connected || !t.provider_id} onClick={() => approval.mutate({ id: t.template_id, action: 'refresh' })}><RefreshCw className="h-4 w-4" /> {approval.isPending ? 'Checking…' : 'Check status'}</button>
          <button type="button" className={primaryBtn} onClick={onClose}>Close</button>
        </>
      }
    >
      {approval.isError && <Notice tone="error">{parseApiError(approval.error).message}</Notice>}
      {t.approval_status === 'Pending' && <Notice tone="info">Meta is checking this template. It usually takes a few minutes, and at most a day or two.</Notice>}
      {t.approval_reason && <Notice tone="error">{t.approval_reason}</Notice>}
      <div className="grid gap-5 md:grid-cols-2">
        <dl className="grid h-fit grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-sm">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-xs font-semibold leading-5 text-[#5E6C84]">{k}</dt>
              <dd className="break-words leading-5 text-[#172B4D]">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
        <Bubble text={t.preview} file={t.document} />
      </div>
      <p className="text-xs text-[#5E6C84]">Meta approved exactly this text, so it cannot be changed. To change it, make a copy.</p>
      <section aria-label="Sending history">
        <h3 className="mb-2 text-sm font-semibold text-[#172B4D]">Sending history</h3>
        {isLoading ? <SectionLoader /> : isError || !data ? <LoadError error={error} onRetry={() => void refetch()} /> : data.items.length === 0 ? <p className="text-sm text-[#5E6C84]">Not sent yet.</p> : (
          <ul className={`${cardCls} max-h-72 divide-y divide-[#EBECF0] overflow-y-auto`}>
            {data.items.map((m) => (
              <li key={m.message_id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <Link to={`/sales/campaigns/${m.campaign_id}?company=${m.campaign_company_id}`} className={`${linkCls} break-words`}>{m.company_name}</Link>
                  <span className="block break-words text-xs text-[#5E6C84]">{showNumber(m.to_phone)} · {m.sent_by_name} · {fmtDateTime(m.at)} · {m.campaign_name}</span>
                </span>
                <span className="shrink-0"><Lozenge status={m.status} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
};

// ----------------------------------------------------- draft or rejected ----

/** `from` fills the form; `template` is the one that is changed, or null for a new one. */
const TemplateForm: React.FC<{ masters: WhatsAppTemplateMasters; template: WhatsAppTemplateDetail | null; from: WhatsAppTemplateDetail | null; onClose: () => void }> = ({ masters, template, from, onClose }) => {
  const save = useSaveWhatsAppTemplate();
  const approval = useWhatsAppApproval();
  // After a refusal of Meta the new template exists already and is changed, not added again
  const [id, setId] = useState(template?.template_id ?? null);
  const [v, setV] = useState({ name: from ? (template ? from.name : `${from.name} (copy)`) : '', category: from?.category ?? '', language: from?.language ?? 'en', body: from?.body ?? '' });
  const [file, setFile] = useState<WhatsAppDocumentRef | null>(from?.document && !from.document.problem ? from.document : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [dirty, setDirty] = useState(template === null && from !== null);
  const body = useRef<HTMLTextAreaElement>(null);
  // Set together with the new text, so what is typed next never lands in the wrong place
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current === null) return;
    body.current?.focus();
    body.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [v.body]);
  const busy = save.isPending || approval.isPending;
  const set = (change: Partial<typeof v>) => {
    setV((x) => ({ ...x, ...change }));
    setDirty(true);
    setErrors((e) => ({ ...e, [Object.keys(change)[0]]: '' }));
  };
  const close = () => {
    if (busy || (dirty && !window.confirm('Close without saving? Your changes will be lost.'))) return;
    onClose();
  };
  const insert = (key: string) => {
    const el = body.current;
    const [a, b] = el ? [el.selectionStart, el.selectionEnd] : [v.body.length, v.body.length];
    const field = `{{${key}}}`;
    set({ body: v.body.slice(0, a) + field + v.body.slice(b) });
    caret.current = a + field.length;
  };
  const submit = async (send: boolean) => {
    const next = Object.fromEntries(Object.entries(v).filter(([, x]) => !x.trim()).map(([k]) => [k, 'Please fill this field.']));
    setErrors(next);
    setProblem(null);
    if (Object.keys(next).length > 0) return;
    try {
      const saved = await save.mutateAsync({ id, values: { ...v, document_id: file?.document_id ?? null } });
      setId(saved.template_id);
      setDirty(false);
      if (send) await approval.mutateAsync({ id: saved.template_id, action: 'submit' });
      onClose();
    } catch (e) {
      const { fieldErrors, message } = parseApiError(e);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setProblem(message);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      closeOnBackdrop={false}
      size="xl"
      title={template ? 'Edit WhatsApp template' : 'New WhatsApp template'}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className={secondaryBtn} onClick={() => void submit(false)} disabled={busy}>{save.isPending ? 'Saving…' : 'Save draft'}</button>
          <button type="button" className={primaryBtn} onClick={() => void submit(true)} disabled={busy || !masters.connected} title={masters.connected ? undefined : 'WhatsApp is not connected yet'}><Send className="h-4 w-4" /> {approval.isPending ? 'Sending…' : 'Send for approval'}</button>
        </>
      }
    >
      {problem && <Notice tone="error">{problem}</Notice>}
      {!problem && template?.approval_reason && <Notice tone="error">{template.approval_status === 'Rejected' ? 'Meta rejected this template. ' : 'Not sent for approval. '}{template.approval_reason}</Notice>}
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="min-w-0 space-y-3">
          <div>
            <label className={labelCls} htmlFor="wt-name">Template name <span className="text-[#BF2600]">*</span></label>
            <input id="wt-name" className={inputCls} maxLength={150} value={v.name} onChange={(e) => set({ name: e.target.value })} />
            <FieldError message={errors.name} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="wt-category">Category <span className="text-[#BF2600]">*</span></label>
              <select id="wt-category" className={inputCls} value={v.category} onChange={(e) => set({ category: e.target.value })}>
                <option value="">Select a category</option>
                {masters.categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <FieldError message={errors.category} />
            </div>
            <div>
              <label className={labelCls} htmlFor="wt-language">Language of the text <span className="text-[#BF2600]">*</span></label>
              <select id="wt-language" className={inputCls} value={v.language} onChange={(e) => set({ language: e.target.value })}>
                {masters.languages.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
              <FieldError message={errors.language} />
            </div>
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
              <label className="text-xs font-semibold text-[#5E6C84]" htmlFor="wt-body">Message <span className="text-[#BF2600]">*</span></label>
              <select aria-label="Insert field" className={`${inputCls} !w-auto`} value="" onChange={(e) => insert(e.target.value)}>
                <option value="">Insert field</option>
                {masters.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </div>
            <textarea id="wt-body" ref={body} rows={8} maxLength={TEXT_MAX} className={textareaCls} value={v.body} onChange={(e) => set({ body: e.target.value })} />
            <FieldError message={errors.body} />
            <p className="mt-1 text-xs text-[#5E6C84]">{v.body.length} of {TEXT_MAX} characters. For bold write *text*, for italic _text_.</p>
          </div>
          <div>
            <span className={labelCls}>File (optional)</span>
            <FileField template value={file} onChange={(d) => { setFile(d); setDirty(true); setErrors((e) => ({ ...e, document_id: '' })); }} />
            <FieldError message={errors.document_id} />
          </div>
        </div>
        <div className="min-w-0">
          <span className={labelCls}>Preview with sample names</span>
          <Bubble text={fillFields(v.body, Object.fromEntries(masters.fields.map((f) => [f.key, f.sample])))} file={file} />
          <p className="mt-2 text-xs text-[#5E6C84]">Tell people how to stop, for example "Reply STOP to get no more messages". Pulse then blocks messages to that number by itself.</p>
        </div>
      </div>
    </Modal>
  );
};
