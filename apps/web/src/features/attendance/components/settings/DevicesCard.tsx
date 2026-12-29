import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Plus, Upload } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import { attendanceAdminApi } from '../../api/work-requests.api';
import { useRefreshRequests } from '../../hooks/use-work-requests';
import type { Device, DeviceCode, ImportResult } from '../../types/work-requests.types';
import { PUNCHES_PER_CALL, parsePunchFile } from '../../utils/work-requests';
import { Busy, DoneNote, ErrorNote, Field, ListState, SidePanel, inputCls, linkBtn, plainBtn, primaryBtn, tdCls, thCls } from '../attendance-ui';
import { SettingsCard } from './RulesCards';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : 'never');
const PUNCH_STATUS: Record<string, string> = { applied: 'Counted', unmatched: 'Unknown code', kept: 'Not counted', pending: 'Waiting' };

export const DevicesCard: React.FC = () => {
  const refresh = useRefreshRequests();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['attendance_admin', 'devices'], queryFn: attendanceAdminApi.devices });
  const [name, setName] = useState('');
  const [key, setKey] = useState<{ device: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const show = (device: string) => (r: { key: string }) => {
    setCopied(false);
    setKey({ device, key: r.key });
    refresh();
  };
  const add = useMutation({ mutationFn: (n: string) => attendanceAdminApi.addDevice(n, null), onSuccess: (r, n) => { show(n)(r); setName(''); } });
  const newKey = useMutation({ mutationFn: (d: Device) => attendanceAdminApi.newKey(d.device_id), onSuccess: (r, d) => show(d.name)(r) });
  const toggle = useMutation({ mutationFn: (d: Device) => attendanceAdminApi.updateDevice(d.device_id, { is_active: !d.is_active }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (d: Device) => attendanceAdminApi.removeDevice(d.device_id), onSuccess: refresh });
  const failed = add.error ?? newKey.error ?? toggle.error ?? remove.error;
  const url = `${window.location.origin}/api/v1/attendance/device/punches`;

  return (
    <div className="space-y-6">
      <SettingsCard title="Biometric devices" note="A device, or the program that reads it, sends its punches with a secret key. The first punch of a day is the check-in and the last one the check-out.">
        <div className="space-y-4">
          {failed && <ErrorNote>{parseApiError(failed, 'That did not work. Please try again.').message}</ErrorNote>}
          {key && (
            <DoneNote onClose={() => setKey(null)}>
              <p className="font-medium">Key of {key.device}. Copy it now: it is not shown again.</p>
              <p className="mt-1.5 break-all font-mono text-xs">{key.key}</p>
              <button type="button" onClick={() => void navigator.clipboard?.writeText(key.key).then(() => setCopied(true))} className={`${linkBtn} mt-1.5 inline-flex min-h-[32px] items-center gap-1.5`}><Copy className="h-3.5 w-3.5" /> {copied ? 'Copied' : 'Copy key'}</button>
            </DoneNote>
          )}
          {!data?.devices.length ? (
            <ListState loading={isLoading} error={isError ? parseApiError(error, 'The devices could not be loaded.').message : null} onRetry={() => refetch()} empty="No device yet." />
          ) : (
            <ul className="divide-y divide-slate-200 border-y border-slate-200">
              {data.devices.map((d) => (
                <li key={d.device_id} className="flex flex-col gap-1 py-3.5 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{d.name}{!d.is_active && <span className="ml-2 font-normal text-slate-500">switched off</span>}</p>
                    <p className="mt-0.5 text-xs text-slate-600">Last seen {when(d.last_seen_at)}, {d.punches_today} punches today, key ends in {d.key_hint}</p>
                  </div>
                  <div className="flex flex-wrap gap-x-4">
                    <button type="button" disabled={newKey.isPending} onClick={() => window.confirm(`Make a new key for ${d.name}? The old key stops working at once.`) && newKey.mutate(d)} className={`${linkBtn} min-h-[36px]`}>New key</button>
                    <button type="button" disabled={toggle.isPending} onClick={() => toggle.mutate(d)} className={`${linkBtn} min-h-[36px]`}>{d.is_active ? 'Switch off' : 'Switch on'}</button>
                    <button type="button" disabled={remove.isPending} onClick={() => window.confirm(`Remove ${d.name}? The punches it sent stay.`) && remove.mutate(d)} className="min-h-[36px] font-semibold text-rose-700 hover:underline cursor-pointer">Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) add.mutate(name.trim());
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <Field label="Name of the new device" htmlFor="de-name" className="sm:w-72"><input id="de-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Main gate" className={inputCls} /></Field>
            <button type="submit" disabled={!name.trim() || add.isPending} className={primaryBtn}>{add.isPending ? <Busy on /> : <Plus className="h-4 w-4" />} Add device</button>
          </form>
          <details className="text-[13px] text-slate-700">
            <summary className="min-h-[36px] cursor-pointer py-2 font-medium">How a device sends punches</summary>
            <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-4 text-xs leading-relaxed">{`POST ${url}\nX-Device-Key: the key above\nContent-Type: application/json\n\n{ "punches": [{ "code": "1042", "time": "2026-11-14 09:31:05" }] }`}</pre>
          </details>
        </div>
      </SettingsCard>

      <ImportCard />
      <CodesCard />

      {Boolean(data?.punches.length) && (
        <SettingsCard title="Latest punches from devices">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="border-y border-slate-200 bg-slate-50"><tr>{['Time', 'Code', 'Employee', 'Device', 'Result'].map((h) => <th key={h} className={thCls}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data!.punches.slice(0, 25).map((p) => (
                  <tr key={p.punch_id}>
                    <td className={`${tdCls} whitespace-nowrap`}>{when(p.punched_at)}</td>
                    <td className={tdCls}>{p.device_code}</td>
                    <td className={tdCls}>{p.employee_name ?? '—'}</td>
                    <td className={tdCls}>{p.device_name ?? 'File'}</td>
                    <td className={tdCls}>{PUNCH_STATUS[p.status] ?? p.status}{p.note && <span className="block text-xs text-slate-500">{p.note}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SettingsCard>
      )}
    </div>
  );
};

const ImportCard: React.FC = () => {
  const refresh = useRefreshRequests();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useMutation({
    mutationFn: async (file: File) => {
      const all = parsePunchFile(await file.text());
      if (!all.length) throw new Error('No punches were found in this file. Each line needs the code and the time, such as 1042,2026-11-14 09:31.');
      const sum: ImportResult = { received: 0, duplicates: 0, applied: 0, kept: 0, invalid: 0, unmatched: [] };
      for (let i = 0; i < all.length; i += PUNCHES_PER_CALL) {
        const r = await attendanceAdminApi.importPunches(all.slice(i, i + PUNCHES_PER_CALL));
        for (const k of ['received', 'duplicates', 'applied', 'kept', 'invalid'] as const) sum[k] += r[k];
        sum.unmatched = [...new Set([...sum.unmatched, ...r.unmatched])];
      }
      return sum;
    },
    onMutate: () => setProblem(null),
    onError: (e) => setProblem(parseApiError(e, 'The file could not be imported.').message),
    onSettled: () => {
      refresh();
      if (input.current) input.current.value = '';
    },
  });
  const r = load.data;
  return (
    <SettingsCard title="Import punches from a file" note="A CSV or text file from the device: the code first, then the date and time. Punches that are already here are left out, so the same file can be loaded twice.">
      <div className="space-y-4">
        <input ref={input} type="file" accept=".csv,.txt,.tsv,.dat,text/csv,text/plain" aria-label="Punch file" className="sr-only" onChange={(e) => e.target.files?.[0] && load.mutate(e.target.files[0])} />
        <button type="button" disabled={load.isPending} onClick={() => input.current?.click()} className={plainBtn}>{load.isPending ? <Busy on /> : <Upload className="h-4 w-4" />} {load.isPending ? 'Importing…' : 'Choose file'}</button>
        {problem && <ErrorNote>{problem}</ErrorNote>}
        {r && !problem && (
          <DoneNote>
            <p>{r.received} punches read: {r.applied} counted, {r.duplicates} already here{r.kept ? `, ${r.kept} on days that are corrected, on leave or locked` : ''}{r.invalid ? `, ${r.invalid} with a wrong time` : ''}.</p>
            {r.unmatched.length > 0 && <p className="mt-1">Nobody has these codes yet: {r.unmatched.slice(0, 20).join(', ')}{r.unmatched.length > 20 ? ' …' : ''}. Set them below and their punches are counted.</p>}
          </DoneNote>
        )}
      </div>
    </SettingsCard>
  );
};

const CodesCard: React.FC = () => {
  const { data = [], isLoading, isError, error, refetch } = useQuery({ queryKey: ['attendance_admin', 'codes'], queryFn: attendanceAdminApi.codes });
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<DeviceCode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((c) => (q ? `${c.name} ${c.employee_code ?? ''} ${c.device_code ?? ''}`.toLowerCase().includes(q) : true)).slice(0, 10);
  }, [data, search]);
  return (
    <SettingsCard title="Codes of employees" note="The number a person has on the device. Without one, the employee code is used.">
      <div className="space-y-4">
        {notice && <DoneNote onClose={() => setNotice(null)}>{notice}</DoneNote>}
        <input aria-label="Search employees for a device code" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or code" className={`${inputCls} sm:max-w-xs`} />
        {rows.length === 0 ? (
          <ListState loading={isLoading} error={isError ? parseApiError(error, 'The codes could not be loaded.').message : null} onRetry={() => refetch()} empty="Nobody matches." />
        ) : (
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {rows.map((c) => (
              <li key={c.emp_id} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
                <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{c.name}</span><span className="block text-xs text-slate-600">{c.device_code ? `Device code ${c.device_code}` : c.employee_code ? `Employee code ${c.employee_code}` : 'No code'}</span></span>
                <button type="button" aria-label={`Device code of ${c.name}`} onClick={() => setEdit(c)} className={`${linkBtn} min-h-[36px] shrink-0`}>Set code</button>
              </li>
            ))}
          </ul>
        )}
        {data.length > rows.length && <p className="text-xs text-slate-500">Showing {rows.length} of {data.length}. Search to find somebody.</p>}
      </div>
      {edit && <CodePanel row={edit} onClose={() => setEdit(null)} onDone={setNotice} />}
    </SettingsCard>
  );
};

const CodePanel: React.FC<{ row: DeviceCode; onClose: () => void; onDone: (m: string) => void }> = ({ row, onClose, onDone }) => {
  const [code, setCode] = useState(row.device_code ?? '');
  const refresh = useRefreshRequests();
  const save = useMutation({
    mutationFn: () => attendanceAdminApi.setCode(row.emp_id, code.trim() || null),
    onSuccess: (r) => {
      refresh();
      onDone(`The code of ${row.name} is saved${r.applied ? ` and ${r.applied} waiting punches are counted` : ''}.`);
      onClose();
    },
  });
  return (
    <SidePanel
      title="Device code"
      subtitle={row.name}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {save.isError && <ErrorNote>{parseApiError(save.error, 'The code could not be saved.').message}</ErrorNote>}
          <div className="flex gap-3 sm:justify-end"><button type="submit" form="code-form" disabled={save.isPending} className={`${primaryBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Save code</button></div>
        </div>
      }
    >
      <form id="code-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Code on the device" htmlFor="co-code" hint={`Leave it empty to use the employee code${row.employee_code ? ` (${row.employee_code})` : ''}.`}><input id="co-code" maxLength={50} value={code} onChange={(e) => setCode(e.target.value)} className={inputCls} /></Field>
      </form>
    </SidePanel>
  );
};
