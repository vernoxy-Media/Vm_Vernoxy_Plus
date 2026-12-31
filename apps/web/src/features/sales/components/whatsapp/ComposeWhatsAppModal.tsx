import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { SectionLoader } from '@/shared/ui/Loader';
import { useCampaignAccess } from '../../hooks/useCampaignAccess';
import { fetchWhatsAppCompose, useSendWhatsApp, useWhatsAppCompose } from '../../hooks/useWhatsApp';
import type { WhatsAppCompose, WhatsAppDocumentRef } from '../../types/whatsapp.types';
import { parseApiError } from '../../utils/error';
import { FieldError, LoadError, Notice, fmtDateTime, inputCls, labelCls, primaryBtn, secondaryBtn, textareaCls } from '../campaigns/campaign-ui';
import { Modal } from '../common/Modal';
import { Bubble, FileField, TEXT_MAX, fillFields, showNumber } from './whatsapp-ui';

interface Props {
  campaignId: number;
  campaignCompanyId: number;
  companyName: string;
  onClose: () => void;
  onSent: (message: string) => void;
}

/** Writes and sends one WhatsApp message to a company of a campaign, from the business number of the company. */
export const ComposeWhatsAppModal: React.FC<Props> = (props) => {
  const { isAdmin } = useCampaignAccess();
  const { data, isLoading, isError, error, refetch } = useWhatsAppCompose(props.campaignId, props.campaignCompanyId);
  if (data?.from) return <ComposeForm {...props} data={data} />;
  return (
    <Modal isOpen onClose={props.onClose} title={<span className="inline-flex items-center gap-2"><WhatsAppIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Send WhatsApp message</span>} subtitle={props.companyName}>
      {isLoading ? <SectionLoader /> : isError || !data ? <LoadError error={error} onRetry={() => void refetch()} /> : (
        <div className="py-4 text-center">
          <WhatsAppIcon className="mx-auto h-10 w-10" aria-hidden="true" />
          <p className="mt-3 font-semibold text-[#172B4D]">WhatsApp is not connected</p>
          <p className="mx-auto mb-4 mt-1 max-w-sm text-sm text-[#5E6C84]">{isAdmin ? 'Connect the WhatsApp Business number of your company first.' : 'Your Admin has to connect the WhatsApp Business number of your company first.'}</p>
          {isAdmin && <Link to="/admin/settings/whatsapp-business" className={primaryBtn}>Open WhatsApp Business</Link>}
        </div>
      )}
    </Modal>
  );
};

type Draft = WhatsAppCompose['draft'];

const ComposeForm: React.FC<Props & { data: WhatsAppCompose }> = ({ campaignId, campaignCompanyId, companyName, onClose, onSent, data }) => {
  const send = useSendWhatsApp(campaignId, campaignCompanyId);
  const [contact, setContact] = useState(data.draft.contact_id ? String(data.draft.contact_id) : '');
  const [to, setTo] = useState(data.draft.to);
  // What the server knows about this number: may any text be sent, did the person say stop
  const [person, setPerson] = useState<Pick<Draft, 'window_until' | 'opted_out' | 'replies'>>(data.draft);
  const [checked, setChecked] = useState(data.draft.to);
  const [template, setTemplate] = useState<Draft['template']>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [file, setFile] = useState<WhatsAppDocumentRef | null>(null);
  const [edited, setEdited] = useState(false);
  const [filling, setFilling] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // Kept while the answer is unknown, so pressing Send again after a lost connection never sends twice
  const requestKey = useRef(crypto.randomUUID());
  // Only the last question to the server counts
  const asked = useRef(0);
  useEffect(() => () => { asked.current = -1; }, []);

  const free = person.window_until !== null;
  const clear = (field: string) => setErrors((e) => (e[field] ? { ...e, [field]: '' } : e));

  const load = async (q: { template_id?: number; contact_id?: number; to?: string }, use: (d: Draft) => void, block = true) => {
    const mine = ++asked.current;
    setFilling(block);
    // The quiet check of a number must not move the page: the Send button would slip away under the click
    if (block) setProblem(null);
    try {
      const { draft } = await fetchWhatsAppCompose(campaignId, campaignCompanyId, q);
      if (asked.current !== mine) return;
      setPerson(draft);
      setChecked(draft.to);
      use(draft);
    } catch (e) {
      if (asked.current === mine && block) setProblem(parseApiError(e).message);
    } finally {
      if (asked.current === mine) setFilling(false);
    }
  };
  const fillFrom = (d: Draft) => {
    setTemplate(d.template);
    setValues(Object.fromEntries((d.template?.fields ?? []).map((f) => [f.key, f.value])));
    setFile(d.template?.document ?? null);
    setEdited(false);
    setErrors({});
  };

  const contactId = contact ? Number(contact) : undefined;
  const pickTemplate = (id: string) => {
    if (edited && !window.confirm('Replace what you wrote?')) return;
    if (id) return void load({ template_id: Number(id), contact_id: contactId, to }, fillFrom);
    setTemplate(null);
    setFile(null);
    setErrors({});
  };
  const pickContact = (id: string) => {
    setContact(id);
    const mobile = id ? data.contacts.find((c) => String(c.person_id) === id)?.mobile ?? '' : data.company_mobile ?? '';
    setTo(mobile);
    clear('to');
    // The fields carry the name of the contact; keep them when the person already changed them
    void load({ template_id: template && !edited ? template.template_id : undefined, contact_id: id ? Number(id) : undefined, to: mobile }, (d) => template && !edited && fillFrom(d));
  };
  const checkNumber = () => {
    // Without blocking: leaving the field by pressing Send must still send. The server checks the number again anyway
    if (!filling && to.trim() !== checked.trim()) void load({ to }, () => undefined, false);
  };

  const close = useCallback(() => {
    if (send.isPending || (edited && !window.confirm('Close without sending? Your text will be lost.'))) return;
    onClose();
  }, [send.isPending, edited, onClose]);

  const submit = () => {
    const next: Record<string, string> = {};
    if (!to.trim()) next.to = 'Please fill this field.';
    if (template) {
      for (const f of template.fields) if (!values[f.key]?.trim()) next[`values.${f.key}`] = 'Please fill this field.';
      if (template.media_kind && !file) next.document_id = 'This template needs a file.';
    } else if (!free) next.template_id = 'Choose a template.';
    else if (!text.trim() && !file) next.text = 'Write a message or add a file.';
    setErrors(next);
    setProblem(null);
    if (Object.keys(next).length > 0) return;
    send.mutate(
      { request_key: requestKey.current, contact_id: contactId, to: to.trim(), ...(template ? { template_id: template.template_id, values } : { text }), document_id: file?.document_id },
      {
        onSuccess: (m) => {
          if (m.status !== 'Failed') {
            onSent(m.status === 'Sending' ? m.error ?? 'The message is being sent.' : `WhatsApp message sent to ${showNumber(m.to_phone)}.`);
            return onClose();
          }
          // This attempt is closed; the next press is a new message
          requestKey.current = crypto.randomUUID();
          setProblem(`Not sent. ${m.error ?? ''}`);
        },
        onError: (e) => {
          const { fieldErrors, message } = parseApiError(e);
          setErrors(fieldErrors);
          if (Object.keys(fieldErrors).length === 0) setProblem(message);
        },
      },
    );
  };

  const shown = template ? fillFields(template.body, values) : text;
  const max = !template && !file ? 4096 : TEXT_MAX;

  return (
    <Modal
      isOpen
      onClose={close}
      closeOnBackdrop={false}
      size="xl"
      title={<span className="inline-flex items-center gap-2"><WhatsAppIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Send WhatsApp message</span>}
      subtitle={companyName}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={close} disabled={send.isPending}>Cancel</button>
          <button type="button" className={primaryBtn} onClick={submit} disabled={send.isPending || filling || person.opted_out || shown.length > max}><Send className="h-4 w-4" /> {send.isPending ? 'Sending…' : 'Send message'}</button>
        </>
      }
    >
      {problem && <Notice tone="error">{problem}</Notice>}
      {person.opted_out ? (
        <Notice tone="error">This person asked not to get WhatsApp messages from your company. They can write START to your number to allow them again.</Notice>
      ) : free ? (
        <Notice tone="ok">The customer wrote to you, so you can send any text until {fmtDateTime(person.window_until)}.</Notice>
      ) : (
        data.templates.length === 0 && <Notice tone="info">There is no approved WhatsApp template yet. The Admin or a campaign manager can add one.</Notice>
      )}
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="min-w-0 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="wa-contact">Contact</label>
              <select id="wa-contact" className={inputCls} value={contact} disabled={send.isPending} onChange={(e) => pickContact(e.target.value)}>
                <option value="">{data.company_mobile ? `Company number (${data.company_mobile})` : 'Another number'}</option>
                {data.contacts.map((c) => <option key={c.person_id} value={c.person_id}>{[c.name, c.designation].filter(Boolean).join(', ')}{c.mobile ? '' : ' (no mobile)'}</option>)}
              </select>
              <FieldError message={errors.contact_id} />
            </div>
            <div>
              <label className={labelCls} htmlFor="wa-to">WhatsApp number <span className="text-[#BF2600]">*</span></label>
              <input id="wa-to" type="tel" className={inputCls} maxLength={40} value={to} onChange={(e) => { setTo(e.target.value); clear('to'); }} onBlur={checkNumber} />
              <FieldError message={errors.to} />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="wa-template">Template {!free && <span className="text-[#BF2600]">*</span>}</label>
            <select id="wa-template" className={inputCls} value={template?.template_id ?? ''} disabled={filling || send.isPending} onChange={(e) => { pickTemplate(e.target.value); clear('template_id'); }}>
              <option value="">{free ? 'No template, write my own text' : 'Choose a template'}</option>
              {[...new Set(data.templates.map((t) => t.category))].map((c) => (
                <optgroup key={c} label={c}>
                  {data.templates.filter((t) => t.category === c).map((t) => <option key={t.template_id} value={t.template_id}>{t.name}</option>)}
                </optgroup>
              ))}
            </select>
            <FieldError message={errors.template_id} />
          </div>
          {template?.fields.map((f) => (
            <div key={f.key}>
              <label className={labelCls} htmlFor={`wa-${f.key}`}>{f.label} <span className="text-[#BF2600]">*</span></label>
              <input id={`wa-${f.key}`} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => { setValues((v) => ({ ...v, [f.key]: e.target.value })); setEdited(true); clear(`values.${f.key}`); }} />
              <FieldError message={errors[`values.${f.key}`]} />
            </div>
          ))}
          {!template && free && (
            <div>
              <label className={labelCls} htmlFor="wa-text">Message</label>
              <textarea id="wa-text" rows={6} className={textareaCls} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); clear('text'); }} />
              <FieldError message={errors.text} />
            </div>
          )}
          {(template ? template.media_kind !== null : free) && (
            <div>
              <span className={labelCls}>File {template && <span className="text-[#BF2600]">*</span>}</span>
              <FileField value={file} kind={template?.media_kind} template={template !== null} onChange={(d) => { setFile(d); setEdited(true); clear('document_id'); }} />
              {template?.left_out && !file && <p className="mt-1 text-xs text-[#974F0C]">The file of this template can no longer be sent: {template.left_out}. Choose another one.</p>}
            </div>
          )}
          <FieldError message={errors.document_id} />
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <span className={labelCls}>Preview</span>
            <Bubble text={shown} file={file} empty={template ? undefined : free ? undefined : 'Choose a template to see the message.'} />
            {shown.length > max * 0.8 && <p className={`mt-1 text-xs ${shown.length > max ? 'font-semibold text-[#BF2600]' : 'text-[#5E6C84]'}`}>{shown.length} of {max} characters</p>}
            <p className="mt-1 text-xs text-[#5E6C84]">Goes out from {data.from}. Write only to people who agreed to get messages from you.</p>
          </div>
          {person.replies.length > 0 && (
            <div>
              <span className={labelCls}>Last replies</span>
              <ul className="space-y-1.5">
                {person.replies.map((r, i) => (
                  <li key={i} className="rounded-[3px] border border-[#DFE1E6] px-2.5 py-1.5 text-sm">
                    <span className="block text-xs text-[#5E6C84]">{fmtDateTime(r.received_at)}</span>
                    <span className="line-clamp-4 whitespace-pre-line break-words text-[#172B4D]">{r.body}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
