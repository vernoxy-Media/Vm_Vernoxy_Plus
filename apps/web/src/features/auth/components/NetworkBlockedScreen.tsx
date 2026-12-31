import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { NETWORK_BLOCKED_EVENT, restoreSession } from '@vernoxy-pulse/api-client';
import { Spinner } from '@/shared/ui/Loader';
import { useAuth } from '../context/AuthContext';

const DEFAULT_MESSAGE =
  'Access is limited to the office network. Please connect to the office internet, or ask your Admin for work from home access.';

/** Covers the app when the server says this network is not allowed. The person stays signed in for when they are back. */
export const NetworkBlockedScreen: React.FC = () => {
  const { logout } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<'retry' | 'logout' | null>(null);
  const [stillBlocked, setStillBlocked] = useState(false);
  /** The page that was open. Behind this screen the app moves to the sign-in page, so it is kept here. */
  const page = useRef('/dashboard');
  const retryButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const show = (e: Event) => {
      const { pathname, search } = window.location;
      if (!pathname.startsWith('/login')) page.current = pathname + search;
      setMessage((e as CustomEvent<{ message?: string }>).detail?.message || DEFAULT_MESSAGE);
    };
    window.addEventListener(NETWORK_BLOCKED_EVENT, show);
    return () => window.removeEventListener(NETWORK_BLOCKED_EVENT, show);
  }, []);

  const open = message !== null;
  useEffect(() => {
    if (!open) return;
    retryButton.current?.focus();
    // Nothing behind the screen can be reached with the keyboard or a screen reader
    const root = document.getElementById('network-blocked');
    const behind = [...(root?.parentElement?.children ?? [])].filter((el) => el !== root);
    behind.forEach((el) => el.setAttribute('inert', ''));
    return () => behind.forEach((el) => el.removeAttribute('inert'));
  }, [open]);

  if (!open) return null;

  const retry = async () => {
    setBusy('retry');
    setStillBlocked(false);
    if (await restoreSession()) return window.location.replace(page.current);
    setStillBlocked(true);
    setBusy(null);
  };

  const signOut = async () => {
    setBusy('logout');
    await logout();
    window.location.assign('/login');
  };

  return (
    <div
      id="network-blocked"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="network-blocked-title"
      aria-describedby="network-blocked-text"
      className="fixed inset-0 z-[200] flex overflow-y-auto bg-slate-50 p-4"
    >
      <div className="m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <WifiOff className="h-7 w-7" />
        </span>
        <h1 id="network-blocked-title" className="mt-5 text-xl font-bold text-slate-900">
          You are outside the office network
        </h1>
        <p id="network-blocked-text" className="mt-2 text-sm leading-relaxed text-slate-600">
          {message}
        </p>
        <p role="status" className="mt-3 min-h-5 text-sm font-medium text-amber-700">
          {stillBlocked && 'Still not on the office network.'}
        </p>
        <div className="mt-4 flex flex-col gap-3">
          <button
            ref={retryButton}
            type="button"
            onClick={retry}
            disabled={busy !== null}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-600/25 disabled:opacity-60"
          >
            {busy === 'retry' && <Spinner className="h-4 w-4" />} Try again
          </button>
          <button
            type="button"
            onClick={signOut}
            disabled={busy !== null}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {busy === 'logout' && <Spinner className="h-4 w-4" />} Sign out
          </button>
        </div>
      </div>
    </div>
  );
};
