import React, { useState } from 'react';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { WhatsAppGlyph } from '@/shared/ui/WhatsAppIcon';
import { SectionLoader } from '@/shared/ui/Loader';
import { useConnectWhatsApp, useDisconnectWhatsApp, useWhatsAppAccount } from '../../hooks/useWhatsApp';
import type { WhatsAppAccount, WhatsAppKeysInput } from '../../types/whatsapp.types';
import { parseApiError } from '../../utils/error';
import { FieldError, LoadError, Lozenge, Notice, cardCls, fmtDateTime, inputCls, labelCls, linkCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';

/** The Admin connects the WhatsApp Business number of the company here. */
export const WhatsAppBusiness: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useWhatsAppAccount();
  if (isLoading) return <SectionLoader />;
  if (isError || !data) return <LoadError error={error} onRetry={() => void refetch()} />;
  return <Account account={data} />;
};

const Account: React.FC<{ account: WhatsAppAccount }> = ({ account: a }) => {
  const disconnect = useDisconnectWhatsApp();
  const [changing, setChanging] = useState(false);
  const [done, setDone] = useState(false);
  const connected = a.status === 'Connected';
  const leave = () => {
    if (!window.confirm('Disconnect WhatsApp? Its keys are removed from Pulse. Nobody can send WhatsApp messages, and replies and statuses no longer come in, until you connect again.')) return;
    setDone(false);
    setChanging(false);
    disconnect.mutate();
  };
  return (
    <div className="max-w-3xl space-y-4">
      {done && <Notice tone="ok">WhatsApp is connected. Now do the webhook step below, so statuses and replies come in.</Notice>}
      {disconnect.isError && <Notice tone="error">{parseApiError(disconnect.error).message}</Notice>}
      {!a.available && <Notice tone="info">The server has no MAILBOX_SECRET yet. It encrypts the keys, so set it on the server first.</Notice>}
      {a.problem && <Notice tone="error">{a.problem} Messages are not sent until you connect again.</Notice>}
      {a.token_expires_at && <Notice tone="info">This is a temporary access token. It stops working on {fmtDateTime(a.token_expires_at)}. Use the permanent token of a system user for daily work.</Notice>}
      <section className={`${cardCls} p-4`} aria-label="Connected number">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white"><WhatsAppGlyph className="h-6 w-6" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#172B4D] [overflow-wrap:anywhere]">{a.display_phone ?? 'No number connected'}</p>
            {a.verified_name && <p className="text-sm text-[#42526E]">{a.verified_name}</p>}
            {a.connected_at && <p className="text-xs text-[#5E6C84]">Connected {fmtDateTime(a.connected_at)}</p>}
          </div>
          <Lozenge status={a.status} tone={connected ? 'green' : a.status === 'Reconnect needed' ? 'red' : 'grey'} />
        </div>
        {a.status !== 'Disconnected' && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EBECF0] pt-3">
            {connected && <button type="button" className={secondaryBtn} disabled={!a.available} onClick={() => { setDone(false); setChanging((c) => !c); }}>{changing ? 'Cancel' : 'Change or reconnect'}</button>}
            <button type="button" className={secondaryBtn} disabled={disconnect.isPending} onClick={leave}>{disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}</button>
          </div>
        )}
      </section>
      {a.available && (!connected || changing) && <ConnectForm account={a} onDone={() => { setChanging(false); setDone(true); }} />}
      {a.verify_token && <Webhook token={a.verify_token} seen={a.last_webhook_at} />}
    </div>
  );
};

const FIELDS: { key: keyof WhatsAppKeysInput; label: string; hint: string; secret?: boolean }[] = [
  { key: 'phone_number_id', label: 'Phone number ID', hint: 'Your app, WhatsApp, API Setup. It is an ID, not the phone number itself.' },
  { key: 'waba_id', label: 'WhatsApp Business account ID', hint: 'On the same page.' },
  { key: 'app_id', label: 'App ID', hint: 'Your app, App settings, Basic.' },
  { key: 'app_secret', label: 'App secret', hint: 'On the same page as the App ID.', secret: true },
  { key: 'access_token', label: 'Access token', hint: 'Business settings, System users, Generate token. It needs whatsapp_business_messaging and whatsapp_business_management.', secret: true },
];

const ConnectForm: React.FC<{ account: WhatsAppAccount; onDone: () => void }> = ({ account, onDone }) => {
  const connect = useConnectWhatsApp();
  const [v, setV] = useState<WhatsAppKeysInput>({ phone_number_id: account.phone_number_id ?? '', waba_id: account.waba_id ?? '', app_id: account.app_id ?? '', app_secret: '', access_token: '' });
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setProblem(null);
    connect.mutate(v, {
      onSuccess: onDone,
      onError: (err) => {
        const { fieldErrors, message } = parseApiError(err);
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) setProblem(message);
      },
    });
  };
  return (
    <form className={`${cardCls} space-y-4 p-4`} onSubmit={submit} aria-label="Connect WhatsApp" noValidate>
      <div>
        <h3 className="text-sm font-semibold text-[#172B4D]">Connect the number</h3>
        <p className="mt-0.5 text-sm text-[#5E6C84]">You find these values at <a className={linkCls} href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer">developers.facebook.com/apps</a>. They are tried at Meta before they are saved.</p>
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {FIELDS.map((f) => (
        <div key={f.key}>
          <label className={labelCls} htmlFor={`wb-${f.key}`}>{f.label}</label>
          <div className="relative">
            <input id={`wb-${f.key}`} type={f.secret && !visible[f.key] ? 'password' : 'text'} autoComplete={f.secret ? 'new-password' : 'off'} spellCheck={false} className={`${inputCls} ${f.secret ? '!pr-12' : ''}`} value={v[f.key]} onChange={(e) => { setV((x) => ({ ...x, [f.key]: e.target.value })); setErrors((x) => ({ ...x, [f.key]: '' })); }} />
            {f.secret && <button type="button" aria-label={`${visible[f.key] ? 'Hide' : 'Show'} ${f.label.toLowerCase()}`} onClick={() => setVisible((s) => ({ ...s, [f.key]: !s[f.key] }))} className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-[#5E6C84] hover:text-[#172B4D]">{visible[f.key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>}
          </div>
          <FieldError message={errors[f.key]} />
          <p className="mt-1 text-xs text-[#5E6C84]">{f.hint}</p>
        </div>
      ))}
      <p className="text-xs text-[#5E6C84]">The app secret and the token are kept encrypted and are never shown again.</p>
      <button type="submit" className={`${primaryBtn} max-sm:w-full`} disabled={connect.isPending}>{connect.isPending ? 'Checking…' : 'Connect'}</button>
    </form>
  );
};

const Webhook: React.FC<{ token: string; seen: string | null }> = ({ token, seen }) => (
  <section className={`${cardCls} space-y-3 p-4`} aria-label="Webhook">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-[#172B4D]">Webhook: how statuses and replies come in</h3>
      <Lozenge status={seen ? 'Working' : 'Nothing received yet'} tone={seen ? 'green' : 'yellow'} />
    </div>
    <ol className="list-decimal space-y-1 pl-5 text-sm text-[#42526E]">
      <li>At Meta open your app, WhatsApp, Configuration, and press Edit at Webhook.</li>
      <li>Paste these two values and press Verify and save.</li>
      <li>Subscribe to these fields: <strong>messages</strong>, <strong>message_template_status_update</strong> and <strong>user_preferences</strong>.</li>
    </ol>
    <CopyRow label="Callback URL" value={`${window.location.origin}/api/v1/whatsapp/webhook`} />
    <CopyRow label="Verify token" value={token} />
    <p className="text-xs text-[#5E6C84]">{seen ? `Last update from Meta: ${fmtDateTime(seen)}.` : 'Meta can only reach a public https address, so this does not work on your own computer.'}</p>
  </section>
);

const CopyRow: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 rounded-[3px] bg-[#F4F5F7] px-2.5 py-2 text-xs text-[#172B4D] [overflow-wrap:anywhere]">{value}</code>
        <button type="button" className={secondaryBtn} aria-label={`Copy ${label}`} onClick={() => void navigator.clipboard?.writeText(value).then(() => setCopied(true))}><Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy'}</button>
      </div>
    </div>
  );
};
