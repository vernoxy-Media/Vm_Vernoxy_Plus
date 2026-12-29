import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LocateFixed, Plus } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import { getBrowserLocation, googleMapEmbedUrl } from '../../api/attendance.api';
import { attendanceAdminApi } from '../../api/work-requests.api';
import { useRefreshRequests } from '../../hooks/use-work-requests';
import type { GeofenceMode, Office } from '../../types/work-requests.types';
import { Busy, DoneNote, ErrorNote, Field, ListState, SidePanel, dangerBtn, inputCls, linkBtn, plainBtn, primaryBtn } from '../attendance-ui';
import { RulesForm, SettingsCard } from './RulesCards';

const MODES: Array<[GeofenceMode, string, string]> = [
  ['off', 'Do not check the place', 'Everybody can clock in anywhere.'],
  ['flag', 'Check and mark it', 'Everybody can clock in. A clock-in outside the office is marked in the log and the register.'],
  ['block', 'Allow only inside the office', 'A clock-in outside is refused. An approved work from home, remote or on-duty day is still allowed. Signing in no longer clocks people in by itself.'],
];

export const OfficesCard: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['attendance_admin', 'offices'], queryFn: attendanceAdminApi.offices });
  const [edit, setEdit] = useState<Partial<Office> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <SettingsCard title="Office locations" note="The place and the radius around it that count as being at the office.">
        <div className="space-y-4">
          {notice && <DoneNote onClose={() => setNotice(null)}>{notice}</DoneNote>}
          {!data?.length ? (
            <ListState loading={isLoading} error={isError ? parseApiError(error, 'The offices could not be loaded.').message : null} onRetry={() => refetch()} empty="No office yet. Add the first one to check where people clock in." />
          ) : (
            <ul className="divide-y divide-slate-200 border-y border-slate-200">
              {data.map((o) => (
                <li key={o.location_id} className="flex items-start justify-between gap-4 py-3.5 text-[13px]">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{o.name}{!o.is_active && <span className="ml-2 font-normal text-slate-500">switched off</span>}</p>
                    {o.address && <p className="mt-0.5 break-words text-slate-600">{o.address}</p>}
                    <p className="mt-0.5 text-xs text-slate-500">Within {o.radius_m} m of {o.latitude.toFixed(5)}, {o.longitude.toFixed(5)}</p>
                  </div>
                  <button type="button" onClick={() => setEdit(o)} className={`${linkBtn} min-h-[36px]`} aria-label={`Edit ${o.name}`}>Edit</button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setEdit({ radius_m: 200, is_active: true })} className={primaryBtn}><Plus className="h-4 w-4" /> Add office</button>
        </div>
      </SettingsCard>

      <RulesForm title="Clock-in place" note="A phone knows its place within 10 to 50 m, a laptop often only within 1 to 3 km. When a laptop cannot tell, the clock-in is allowed and marked as unsure.">
        {(r, set) => (
          <fieldset className="divide-y divide-slate-200 border-y border-slate-200">
            <legend className="sr-only">Clock-in place</legend>
            {MODES.map(([v, title, hint]) => (
              <label key={v} className="flex cursor-pointer items-start gap-3 py-3.5">
                <input type="radio" name="geofence" checked={r.geofence === v} onChange={() => set({ geofence: v })} className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--ac-main,#5B4CF8)]" />
                <span><span className="block text-[13px] font-medium text-slate-900">{title}</span><span className="block text-xs text-slate-600">{hint}</span></span>
              </label>
            ))}
          </fieldset>
        )}
      </RulesForm>

      {edit && <OfficePanel office={edit} onClose={() => setEdit(null)} onDone={setNotice} />}
    </div>
  );
};

const OfficePanel: React.FC<{ office: Partial<Office>; onClose: () => void; onDone: (m: string) => void }> = ({ office, onClose, onDone }) => {
  const [f, setF] = useState({
    name: office.name ?? '', address: office.address ?? '', lat: office.latitude?.toString() ?? '', lng: office.longitude?.toString() ?? '', radius: office.radius_m ?? 200, active: office.is_active ?? true,
  });
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const refresh = useRefreshRequests();
  const lat = Number(f.lat);
  const lng = Number(f.lng);
  const placed = f.lat.trim() !== '' && f.lng.trim() !== '' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const done = (m: string) => {
    refresh();
    onDone(m);
    onClose();
  };
  const save = useMutation({
    mutationFn: () => attendanceAdminApi.saveOffice({ location_id: office.location_id, name: f.name.trim(), address: f.address.trim() || null, latitude: lat, longitude: lng, radius_m: f.radius, is_active: f.active }),
    onSuccess: () => done(`${f.name.trim()} is saved.`),
  });
  const remove = useMutation({ mutationFn: () => attendanceAdminApi.removeOffice(office.location_id!), onSuccess: () => done(`${office.name} is removed.`) });
  const failed = save.error ?? remove.error;

  const here = async () => {
    setFinding(true);
    setNote(null);
    const p = await getBrowserLocation(15_000);
    setFinding(false);
    if (!p) return setNote('Your browser did not share a location. Type the coordinates, or copy them from Google Maps.');
    setF((x) => ({ ...x, lat: p.latitude.toFixed(6), lng: p.longitude.toFixed(6) }));
    if (p.accuracy > 100) setNote(`This device only knows its place within ${Math.round(p.accuracy)} m. Check the map, or do it from a phone at the office.`);
  };

  return (
    <SidePanel
      title={office.location_id ? 'Edit office' : 'Add office'}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {failed && <ErrorNote>{parseApiError(failed, 'The office could not be saved.').message}</ErrorNote>}
          <div className="flex gap-3 sm:justify-end">
            {office.location_id && <button type="button" disabled={remove.isPending} onClick={() => window.confirm(`Remove ${office.name}?`) && remove.mutate()} className={`${dangerBtn} mr-auto`}><Busy on={remove.isPending} /> Remove</button>}
            <button type="submit" form="office-form" disabled={save.isPending || !placed || !f.name.trim()} className={`${primaryBtn} flex-1 sm:flex-none`}><Busy on={save.isPending} /> Save office</button>
          </div>
        </div>
      }
    >
      <form
        id="office-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-5"
      >
        <Field label="Name" htmlFor="of-name"><input id="of-name" required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Address (optional)" htmlFor="of-address"><input id="of-address" maxLength={300} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude" htmlFor="of-lat"><input id="of-lat" inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} className={inputCls} /></Field>
          <Field label="Longitude" htmlFor="of-lng"><input id="of-lng" inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} className={inputCls} /></Field>
        </div>
        <button type="button" disabled={finding} onClick={here} className={plainBtn}>{finding ? <Busy on /> : <LocateFixed className="h-4 w-4" />} Use where I am now</button>
        {note && <p role="status" className="text-[13px] text-amber-800">{note}</p>}
        {placed && <iframe title="Office on the map" loading="lazy" src={googleMapEmbedUrl(lat, lng, f.radius)} className="h-48 w-full rounded-lg border border-slate-200" />}
        <Field label="Radius in metres" htmlFor="of-radius" hint="50 to 5000. 200 suits most offices.">
          <input id="of-radius" type="number" min={50} max={5000} required value={Number.isNaN(f.radius) ? '' : f.radius} onChange={(e) => setF({ ...f, radius: e.target.valueAsNumber })} className={inputCls} />
        </Field>
        <label className="flex items-center gap-3 text-[13px] text-slate-800"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} className="h-4 w-4 accent-[color:var(--ac-main,#5B4CF8)]" /> Use this office for clock-ins</label>
      </form>
    </SidePanel>
  );
};
