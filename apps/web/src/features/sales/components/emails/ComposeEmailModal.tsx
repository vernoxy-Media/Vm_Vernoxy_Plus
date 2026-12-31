import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Send } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { fetchCompose, useCompose, useSendEmail } from '../../hooks/useEmails';
import type { ComposeData, EmailDocumentRef } from '../../types/email.types';
import { openFields, splitAddresses } from '../../utils/email';
import { parseApiError } from '../../utils/error';
import { FieldError, LoadError, Notice, inputCls, labelCls, linkCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';
import { Modal } from '../common/Modal';
import { Attachments } from './Attachments';
import { EmailEditor } from './EmailEditor';

interface Props {
  campaignId: number;
  campaignCompanyId: number;
  companyName: string;
  onClose: () => void;
  onSent: (message: string) => void;
}

/** Writes and sends one email to a company of a campaign, from the person's own mailbox. */
export const ComposeEmailModal: React.FC<Props> = (props) => {
  const { data, isLoading, isError, error, refetch } = useCompose(props.campaignId, props.campaignCompanyId);
  if (data && data.mailbox.status === 'Connected') return <ComposeForm {...props} data={data} />;
  return (
    <Modal isOpen onClose={props.onClose} title="Send email" subtitle={props.companyName}>
      {isLoading ? <SectionLoader /> : isError || !data ? <LoadError error={error} onRetry={() => void refetch()} /> : (
        <div className="py-4 text-center">
          <Mail className="mx-auto h-8 w-8 text-[#5E6C84]" aria-hidden="true" />
          <p className="mt-3 font-semibold text-[#172B4D]">{data.mailbox.status === 'Disconnected' ? 'Connect your email account first' : 'Connect your email account again'}</p>
          <p className="mx-auto mb-4 mt-1 max-w-sm text-sm text-[#5E6C84]">
            {!data.mailbox.available ? 'Email accounts are not set up on this server yet. Ask your Admin.' : data.mailbox.status === 'Disconnected' ? 'Emails go out from your own address, and replies come to your own inbox.' : 'The mail server no longer accepts the saved password.'}
          </p>
          {data.mailbox.available && <Link to="/settings/email" className={primaryBtn}>Open email account</Link>}
        </div>
      )}
    </Modal>
  );
};

const ComposeForm: React.FC<Props & { data: ComposeData }> = ({ campaignId, campaignCompanyId, companyName, onClose, onSent, data }) => {
  const send = useSendEmail(campaignId, campaignCompanyId);
  const [contact, setContact] = useState(data.draft.contact_id ? String(data.draft.contact_id) : '');
  const [to, setTo] = useState(data.draft.to);
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [copies, setCopies] = useState(false);
  const [template, setTemplate] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [documents, setDocuments] = useState<EmailDocumentRef[]>([]);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [edited, setEdited] = useState(false);
  const [filling, setFilling] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // Kept while the answer is unknown, so pressing Send again after a lost connection never sends twice
  const requestKey = useRef(crypto.randomUUID());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const clear = (field: string) => setErrors((e) => (e[field] ? { ...e, [field]: '' } : e));

  const fill = async (templateId: string, contactId: string) => {
    setFilling(true);
    setProblem(null);
    try {
      const { draft } = await fetchCompose(campaignId, campaignCompanyId, { template_id: Number(templateId), contact_id: Number(contactId) || undefined });
      if (!alive.current) return;
      setSubject(draft.subject);
      setBody(draft.body_html);
      setDocuments(draft.documents);
      setLeftOut(draft.left_out);
      setEdited(false);
      setErrors({});
    } catch (e) {
      if (alive.current) setProblem(parseApiError(e).message);
    } finally {
      if (alive.current) setFilling(false);
    }
  };

  const pickTemplate = (id: string) => {
    if (id && edited && !window.confirm('Replace what you wrote with this template?')) return;
    setTemplate(id);
    if (id) void fill(id, contact);
  };
  const pickContact = (id: string) => {
    setContact(id);
    const email = data.contacts.find((c) => String(c.person_id) === id)?.email ?? (id ? '' : data.company_email ?? '');
    setTo(email);
    clear('to');
    // The text greets the contact by name; keep it when the person already changed it
    if (template && !edited) void fill(template, id);
  };

  const close = useCallback(() => {
    if (send.isPending || (edited && !window.confirm('Close without sending? Your text will be lost.'))) return;
    onClose();
  }, [send.isPending, edited, onClose]);

  const submit = () => {
    const next: Record<string, string> = {};
    if (!to.trim()) next.to = 'Please fill this field.';
    if (!subject.trim()) next.subject = 'Please fill this field.';
    if (!body.trim()) next.body_html = 'Please fill this field.';
    setErrors(next);
    setProblem(null);
    if (Object.keys(next).length > 0) return;
    send.mutate(
      {
        request_key: requestKey.current,
        contact_id: contact ? Number(contact) : undefined,
        to: to.trim(),
        cc: splitAddresses(cc),
        bcc: splitAddresses(bcc),
        template_id: template ? Number(template) : undefined,
        subject,
        body_html: body,
        document_ids: documents.map((d) => d.document_id),
      },
      {
        onSuccess: (mail) => {
          if (mail.status !== 'Failed') {
            onSent(mail.status === 'Sending' ? 'The email is being sent.' : `Email sent to ${mail.to_email}.`);
            return onClose();
          }
          // This attempt is closed; the next press is a new email
          requestKey.current = crypto.randomUUID();
          setProblem(`Not sent. ${mail.error ?? ''}`);
        },
        onError: (e) => {
          const parsed = parseApiError(e);
          setErrors(parsed.fieldErrors);
          if (parsed.fieldErrors.cc || parsed.fieldErrors.bcc) setCopies(true);
          if (Object.keys(parsed.fieldErrors).length === 0) setProblem(parsed.message);
        },
      },
    );
  };

  const open = openFields(subject, body);
  const address = (id: 'cc' | 'bcc', label: string, value: string, set: (v: string) => void) => (
    <div>
      <label className={labelCls} htmlFor={`mail-${id}`}>{label}</label>
      <input id={`mail-${id}`} className={inputCls} placeholder="Separate addresses with a comma" value={value} onChange={(e) => { set(e.target.value); clear(id); }} />
      <FieldError message={errors[id]} />
    </div>
  );

  return (
    <Modal
      isOpen
      onClose={close}
      closeOnBackdrop={false}
      size="xl"
      title="Send email"
      subtitle={companyName}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={close} disabled={send.isPending}>Cancel</button>
          <button type="button" className={primaryBtn} onClick={submit} disabled={send.isPending || filling || open.length > 0}><Send className="h-4 w-4" /> {send.isPending ? 'Sending…' : 'Send email'}</button>
        </>
      }
    >
      {problem && <Notice tone="error">{problem}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className={labelCls}>From</span>
          <p className="flex min-h-9 items-center break-all text-sm text-[#172B4D]">{data.from_name} ({data.mailbox.email})</p>
        </div>
        <div>
          <label className={labelCls} htmlFor="mail-template">Template</label>
          <select id="mail-template" className={inputCls} value={template} disabled={filling} onChange={(e) => pickTemplate(e.target.value)}>
            <option value="">No template</option>
            {[...new Set(data.templates.map((t) => t.category))].map((c) => (
              <optgroup key={c} label={c}>
                {data.templates.filter((t) => t.category === c).map((t) => <option key={t.template_id} value={t.template_id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
          <FieldError message={errors.template_id} />
        </div>
        <div>
          <label className={labelCls} htmlFor="mail-contact">Contact</label>
          <select id="mail-contact" className={inputCls} value={contact} disabled={filling} onChange={(e) => pickContact(e.target.value)}>
            <option value="">{data.company_email ? `Company address (${data.company_email})` : 'Another address'}</option>
            {data.contacts.map((c) => <option key={c.person_id} value={c.person_id}>{[c.name, c.designation].filter(Boolean).join(', ')}{c.email ? '' : ' (no email)'}</option>)}
          </select>
          <FieldError message={errors.contact_id} />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label className={labelCls} htmlFor="mail-to">To <span className="text-[#BF2600]">*</span></label>
            {!copies && <button type="button" className={`${linkCls} cursor-pointer text-xs max-sm:py-1.5`} onClick={() => setCopies(true)}>Add CC / BCC</button>}
          </div>
          <input id="mail-to" type="email" className={inputCls} value={to} onChange={(e) => { setTo(e.target.value); clear('to'); }} />
          <FieldError message={errors.to} />
        </div>
        {copies && address('cc', 'CC', cc, setCc)}
        {copies && address('bcc', 'BCC', bcc, setBcc)}
      </div>
      <div>
        <label className={labelCls} htmlFor="mail-subject">Subject <span className="text-[#BF2600]">*</span></label>
        <input id="mail-subject" className={inputCls} maxLength={300} value={subject} onChange={(e) => { setSubject(e.target.value); setEdited(true); clear('subject'); }} />
        <FieldError message={errors.subject} />
      </div>
      <div>
        <span className={labelCls}>Message <span className="text-[#BF2600]">*</span></span>
        <EmailEditor label="Message" value={body} invalid={Boolean(errors.body_html)} onChange={(html) => { setBody(html); setEdited(true); clear('body_html'); }} />
        <FieldError message={errors.body_html} />
      </div>
      {open.length > 0 && <Notice tone="info">There is no value for {open.join(', ')}. Write it in place of the curly brackets, or remove it.</Notice>}
      <div>
        <span className={labelCls}>Attachments</span>
        <Attachments value={documents} onChange={(d) => { setDocuments(d); clear('document_ids'); }} />
        <FieldError message={errors.document_ids} />
        {leftOut.length > 0 && <p className="mt-1 text-xs text-[#974F0C]">Not attached, because it is no longer available for email: {leftOut.join(', ')}</p>}
      </div>
    </Modal>
  );
};
