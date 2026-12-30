import React, { useState } from 'react';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useConnectMailbox, useDisconnectMailbox, useMyMailbox } from '../hooks/useEmails';
import type { MyMailbox } from '../types/email.types';
import { parseApiError } from '../utils/error';
import { FieldError, LoadError, Lozenge, Notice, cardCls, fmtDateTime, inputCls, labelCls, primaryBtn, secondaryBtn } from '../components/campaigns/campaign-ui';

/** User settings: the mailbox a person sends campaign emails from. */
export const EmailAccountPage: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useMyMailbox();
  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-12">
      <div>
        <h1 className="text-xl font-semibold text-[#172B4D] sm:text-2xl">Email account</h1>
        <p className="mt-0.5 text-sm text-[#5E6C84]">Campaign emails go out from your own address, and replies come to your own inbox.</p>
      </div>
      {isLoading ? <SectionLoader /> : isError || !data ? <LoadError error={error} onRetry={() => void refetch()} /> : <Account box={data} />}
    </div>
  );
};

const Account: React.FC<{ box: MyMailbox }> = ({ box }) => {
  const disconnect = useDisconnectMailbox();
  const [changing, setChanging] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const connected = box.status === 'Connected';

  const leave = () => {
    if (!window.confirm('Disconnect this email account? Its password is removed from Pulse, and you cannot send campaign emails until you connect again.')) return;
    setDone(null);
    disconnect.mutate();
  };

  return (
    <>
      {done && <Notice tone="ok">{done}</Notice>}
      {disconnect.isError && <Notice tone="error">{parseApiError(disconnect.error).message}</Notice>}
      {!box.available && <Notice tone="info">Email accounts are not set up on this server yet. Ask your Admin.</Notice>}
      {box.problem && <Notice tone="error">{box.problem} Connect the account again to go on sending.</Notice>}
      <section className={`${cardCls} p-4`} aria-label="Connected account">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DEEBFF] text-[#0747A6]"><Mail className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="[overflow-wrap:anywhere] font-semibold text-[#172B4D]">{box.email ?? 'No email account connected'}</p>
            {box.connected_at && <p className="text-xs text-[#5E6C84]">Connected {fmtDateTime(box.connected_at)}</p>}
          </div>
          <Lozenge status={box.status} tone={connected ? 'green' : box.status === 'Reconnect needed' ? 'red' : 'grey'} />
        </div>
        {box.email && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EBECF0] pt-3">
            {connected && <button type="button" className={secondaryBtn} disabled={!box.available} onClick={() => { setDone(null); setChanging((c) => !c); }}>{changing ? 'Cancel' : 'Change or reconnect'}</button>}
            <button type="button" className={secondaryBtn} disabled={disconnect.isPending} onClick={leave}>{disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}</button>
          </div>
        )}
      </section>
      {box.available && (!connected || changing) && <ConnectForm box={box} onDone={(email) => { setChanging(false); setDone(`${email} is connected.`); }} />}
    </>
  );
};

const ConnectForm: React.FC<{ box: MyMailbox; onDone: (email: string) => void }> = ({ box, onDone }) => {
  const connect = useConnectMailbox();
  const [email, setEmail] = useState(box.email ?? box.suggested_email ?? '');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setProblem(null);
    connect.mutate({ email: email.trim(), password }, {
      onSuccess: (b) => {
        setPassword('');
        onDone(b.email ?? '');
      },
      onError: (err) => {
        const { fieldErrors, message } = parseApiError(err);
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) setProblem(message);
      },
    });
  };

  return (
    <form className={`${cardCls} space-y-4 p-4`} onSubmit={submit} aria-label="Connect email account" noValidate>
      <h2 className="text-sm font-semibold text-[#172B4D]">Connect your mailbox</h2>
      {problem && <Notice tone="error">{problem}</Notice>}
      <div>
        <label className={labelCls} htmlFor="box-email">Email address</label>
        <input id="box-email" type="email" className={inputCls} autoComplete="off" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FieldError message={errors.email} />
      </div>
      <div>
        <label className={labelCls} htmlFor="box-password">Mailbox password</label>
        <div className="relative">
          {/* "new-password" keeps the browser from filling in the Pulse password */}
          <input id="box-password" type={visible ? 'text' : 'password'} className={`${inputCls} !pr-12`} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible((s) => !s)} className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-[#5E6C84] hover:text-[#172B4D]">{visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
        </div>
        <FieldError message={errors.password} />
        <p className="mt-1 text-xs text-[#5E6C84]">The password you open your webmail with, not your Pulse password. It is checked with {box.server}, kept encrypted, and never shown to anybody.</p>
      </div>
      <button type="submit" className={`${primaryBtn} max-sm:w-full`} disabled={connect.isPending}>{connect.isPending ? 'Checking…' : 'Connect'}</button>
    </form>
  );
};
