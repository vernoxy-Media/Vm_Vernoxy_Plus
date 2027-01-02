import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, History, House, Network, Plus, Power, ShieldCheck, Trash2 } from 'lucide-react';
import { SectionLoader, Spinner } from '@/shared/ui/Loader';
import { parseApiError } from '@/shared/utils/api-error';
import {
  useNetworkAccessEvents,
  useNetworkAccessSettings,
  useRemoteEmployees,
  useRevokeRemoteAccess,
  useUpdateNetworkAccess,
  type AllowedNetwork,
  type NetworkAccessMode,
  type NetworkAccessSettings,
} from '../api/network-access.api';
import { describeEvent, formatDateTime, MODE_LABELS } from '../utils/network-access';

const MODES: Array<{ value: NetworkAccessMode; icon: typeof Power; text: string }> = [
  { value: 'off', icon: Power, text: 'Everyone can use the app from anywhere.' },
  { value: 'monitor', icon: Eye, text: 'Nobody is blocked. You see who uses the app outside the office.' },
  { value: 'enforce', icon: ShieldCheck, text: 'Only the office network, Admins, and people with work from home access.' },
];

const input =
  'h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const secondary =
  'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
const primary =
  'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';

const Heading: React.FC<{ icon: typeof Power; title: string; text: string }> = ({ icon: Icon, title, text }) => (
  <div className="flex items-start gap-3">
    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
    <div className="min-w-0">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-0.5 text-sm text-slate-500">{text}</p>
    </div>
  </div>
);

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="min-w-0">{children}</span>
  </p>
);

export const SettingsNetworkAccessSection: React.FC = () => {
  const { data, error } = useNetworkAccessSettings();
  return (
    <section aria-label="Network access" className="space-y-8">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <Network className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">Network access</h2>
          <p className="text-sm text-slate-500">Choose where your team can use the app. Admins can always use it from anywhere.</p>
        </div>
      </div>
      {error ? <ErrorNote>{parseApiError(error).message}</ErrorNote> : data ? <SettingsForm saved={data} /> : <SectionLoader />}
      <RemotePeople />
      <Activity />
    </section>
  );
};

const SettingsForm: React.FC<{ saved: NetworkAccessSettings }> = ({ saved }) => {
  const update = useUpdateNetworkAccess();
  const [mode, setMode] = useState(saved.mode);
  const [networks, setNetworks] = useState<AllowedNetwork[]>(saved.allowed_networks);
  const [adminCode, setAdminCode] = useState(saved.admin_otp_outside);
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Read again only after a save by anybody: a refetch on focus must not throw away what is being typed
  useEffect(() => {
    setMode(saved.mode);
    setNetworks(saved.allowed_networks);
    setAdminCode(saved.admin_otp_outside);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.updated_at]);

  const changed =
    mode !== saved.mode || adminCode !== saved.admin_otp_outside || JSON.stringify(networks) !== JSON.stringify(saved.allowed_networks);

  const touch = () => {
    setError(null);
    setDone(false);
    setConfirming(false);
  };

  const add = (network: string, name: string) => {
    touch();
    const value = network.trim();
    if (!value) return setError('Enter an IP address first.');
    if (networks.some((n) => n.network === value)) return setError(`${value} is already in the list.`);
    setNetworks([...networks, { network: value, label: name.trim() }]);
    setAddress('');
    setLabel('');
  };

  const save = async () => {
    setError(null);
    setDone(false);
    if (address.trim()) return setError('Press Add to put the IP address in the list, or clear the field.');
    if (mode === 'enforce' && saved.mode !== 'enforce' && !confirming) return setConfirming(true);
    try {
      await update.mutateAsync({ mode, allowed_networks: networks, admin_otp_outside: adminCode });
      setDone(true);
    } catch (err) {
      setError(parseApiError(err, 'Could not save the settings.').message);
    } finally {
      setConfirming(false);
    }
  };

  const suspects = (saved.suspected_offices ?? []).filter((s) => !networks.some((n) => n.network === s.network));
  const mine = saved.your_network;
  const mineListed = mine !== null && networks.some((n) => n.network === mine);

  return (
    <div className="space-y-6 rounded-xl border border-slate-200 p-4 sm:p-6">
      <fieldset>
        <legend className="text-base font-semibold text-slate-900">Access outside the office</legend>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          {MODES.map(({ value, icon: Icon, text }) => (
            <label
              key={value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition focus-within:ring-2 focus-within:ring-blue-500/40 ${
                mode === value ? 'border-blue-600 bg-blue-50/60' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="network-access-mode"
                value={value}
                checked={mode === value}
                onChange={() => {
                  touch();
                  setMode(value);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon className="h-4 w-4 shrink-0 text-slate-500" /> {MODE_LABELS[value]}
                </span>
                <span className="mt-1 block text-sm text-slate-600">{text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Office IP addresses</h3>
          <p className="mt-0.5 text-sm text-slate-500">Add the public IP address of each office internet connection, including the backup line.</p>
        </div>

        {saved.ip_verified && saved.your_ip ? (
          <div className="flex flex-col gap-3 rounded-lg bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-sm text-slate-700">
              Your IP address now: <strong className="break-words font-semibold text-slate-900">{saved.your_ip}</strong>
              {(mineListed || saved.your_ip_allowed) && <span className="ml-2 text-emerald-700">In the list</span>}
            </p>
            {!mineListed && !saved.your_ip_allowed && (
              <button type="button" onClick={() => add(mine!, 'Office')} className={secondary}>
                <Plus className="h-4 w-4" /> Add my IP address
              </button>
            )}
          </div>
        ) : (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              The server cannot confirm visitor IP addresses yet, so blocking cannot be turned on. Set the same WEB_PROXY_SECRET on the web and API
              servers, then open this page again.
            </span>
          </p>
        )}

        {suspects.map((s) => (
          <div key={s.network} role="status" className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex min-w-0 items-start gap-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0">
                {s.people} employees used <strong className="break-words font-semibold">{s.network}</strong>, which is not in the list (last on {formatDateTime(s.last_at)}). If this
                is an office line, such as the backup internet, add it.
              </span>
            </p>
            <button type="button" onClick={() => add(s.network, 'Backup line')} className={secondary}>
              <Plus className="h-4 w-4" /> Add this address
            </button>
          </div>
        ))}

        {networks.length === 1 && mode === 'enforce' && (
          <p className="text-sm text-slate-500">
            Only one address is saved. If the office switches to its backup internet, everyone in the office is blocked until you add that address too.
          </p>
        )}

        {networks.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {networks.map((n) => (
              <li key={n.network} className="flex items-center justify-between gap-3 py-1.5 pl-3 pr-1.5">
                <span className="min-w-0 text-sm">
                  <span className="break-words font-semibold text-slate-900">{n.network}</span>
                  {n.label && <span className="ml-2 break-words text-slate-500">{n.label}</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${n.network}`}
                  onClick={() => {
                    touch();
                    setNetworks(networks.filter((x) => x !== n));
                  }}
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">No office IP address added yet.</p>
        )}

        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            add(address, label);
          }}
        >
          <input aria-label="IP address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={50} placeholder="203.0.113.7" className={input} />
          <input aria-label="Name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Name, such as Main office" className={input} />
          <button type="submit" className={secondary}>
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>
      </div>

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={adminCode}
          onChange={(e) => {
            touch();
            setAdminCode(e.target.checked);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-900">Ask Admins for an email code outside the office</span>
          <span className="mt-0.5 block text-sm text-slate-500">
            Protects Admin accounts if a password leaks. Sign-in from the office IP addresses needs no code.
          </span>
        </span>
      </label>

      {error && <ErrorNote>{error}</ErrorNote>}
      {confirming && (
        <div role="alertdialog" aria-label="Block access outside the office?" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Block access outside the office?</p>
          <p className="mt-1">
            Employees who are not on {networks.length === 1 ? 'this office IP address' : `one of these ${networks.length} IP addresses`} and have no work from home
            access will be stopped right away.
          </p>
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-slate-500" role="status">
          {done ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Settings saved
            </span>
          ) : saved.updated_at ? (
            `Last changed ${formatDateTime(saved.updated_at)}${saved.updated_by_name ? ` by ${saved.updated_by_name}` : ''}`
          ) : null}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          {confirming && (
            <button type="button" onClick={() => setConfirming(false)} className={secondary}>
              Cancel
            </button>
          )}
          <button type="button" onClick={save} disabled={!changed || update.isPending} className={primary}>
            {update.isPending && <Spinner className="h-4 w-4" />} {confirming ? 'Yes, block access' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

const RemotePeople: React.FC = () => {
  const { data, isLoading, error } = useRemoteEmployees();
  const revoke = useRevokeRemoteAccess();
  return (
    <section className="space-y-3">
      <Heading icon={House} title="Work from home access" text="These people can use the app from anywhere. Open an employee's profile to give access." />
      {(error || revoke.error) && <ErrorNote>{parseApiError(error ?? revoke.error).message}</ErrorNote>}
      {isLoading ? (
        <SectionLoader className="py-6" />
      ) : data?.items.length ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {data.items.map((p) => (
            <li key={p.emp_id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
              <div className="min-w-0 text-sm">
                <Link to={`/admin/employees/${p.emp_id}`} className="break-words font-semibold text-slate-900 hover:text-blue-700 hover:underline">
                  {p.name}
                </Link>
                <p className="text-slate-500">Until {formatDateTime(p.remote_access_until!)}</p>
              </div>
              <button
                type="button"
                aria-label={`End access for ${p.name}`}
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(p.emp_id)}
                className={secondary}
              >
                End access
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !error && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Nobody has work from home access now.</p>
      )}
    </section>
  );
};

const Activity: React.FC = () => {
  const { data, isLoading, error, hasNextPage, fetchNextPage, isFetchingNextPage } = useNetworkAccessEvents();
  const events = data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className="space-y-3">
      <Heading icon={History} title="Activity" text="Use outside the office and every change. The same person and IP address is recorded once in 10 minutes." />
      {error && <ErrorNote>{parseApiError(error).message}</ErrorNote>}
      {isLoading ? (
        <SectionLoader className="py-6" />
      ) : events.length ? (
        <ul aria-label="Network access activity" className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {events.map((e) => {
            const { title, detail } = describeEvent(e);
            return (
              <li key={e.event_id} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-4">
                <div className="min-w-0">
                  <p className={`break-words font-medium ${e.event_type === 'blocked' ? 'text-red-700' : 'text-slate-900'}`}>{title}</p>
                  {detail && <p className="break-words text-slate-500">{detail}</p>}
                </div>
                <time dateTime={e.created_at} className="shrink-0 text-slate-500">
                  {formatDateTime(e.created_at)}
                </time>
              </li>
            );
          })}
        </ul>
      ) : (
        !error && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Nothing recorded yet.</p>
      )}
      {hasNextPage && (
        <button type="button" onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className={secondary}>
          {isFetchingNextPage && <Spinner className="h-4 w-4" />} Show more
        </button>
      )}
    </section>
  );
};
