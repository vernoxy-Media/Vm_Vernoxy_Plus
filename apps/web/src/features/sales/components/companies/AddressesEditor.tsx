import React, { useEffect, useState } from 'react';
import { Building2, ExternalLink, MapPin, Pencil, Plus, Trash2, Link2 } from 'lucide-react';
import { SuggestInput } from '@/shared/ui';
import { citiesFor, countryOfState, stateOfCity, statesFor, type LocationMasters } from '../../utils/location-options';
import { ADDRESS_TYPES, addressLine, bodyOf, externalHref, newAddressRow, type AddressRow } from '../../utils/company-addresses';

export interface AddressesEditorProps {
  value: AddressRow[];
  onChange: (next: AddressRow[]) => void;
  /** Country / state / city lists from Master Data, for the suggestions. */
  masters: LocationMasters;
  /** Message per row, by row key. */
  errors?: Record<number, string>;
}

const INPUT =
  'h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20';
const TEXTAREA =
  'w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20';

const Label: React.FC<{ htmlFor?: string; children: React.ReactNode; required?: boolean }> = ({ htmlFor, children, required }) => (
  <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-slate-700">
    {children}
    {required && <span className="ml-0.5 text-red-500">*</span>}
  </label>
);

/**
 * "Other addresses" of a company: branch offices, plants, warehouses...
 * Saved ones show as a compact card with Edit / Remove; new ones open as a form.
 */
export const AddressesEditor: React.FC<AddressesEditorProps> = ({ value, onChange, masters, errors = {} }) => {
  // Saved rows start closed; new rows (and rows with an error) are always open
  const [editing, setEditing] = useState<Set<number>>(() => new Set());
  // A row with an error stays open after the message clears, so it does not close while it is being fixed
  useEffect(() => {
    const keys = Object.keys(errors).map(Number);
    if (keys.length > 0) setEditing((s) => (keys.every((k) => s.has(k)) ? s : new Set([...s, ...keys])));
  }, [errors]);
  const isOpen = (r: AddressRow) => r.address_id === undefined || editing.has(r.key) || Boolean(errors[r.key]);

  const patch = (key: number, p: Partial<AddressRow>) => onChange(value.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const remove = (key: number) => onChange(value.filter((r) => r.key !== key));
  const add = () => onChange([...value, newAddressRow()]);

  const onCity = (r: AddressRow, city: string) => {
    const state = stateOfCity(masters, city);
    const country = state ? countryOfState(masters, state) : null;
    patch(r.key, { city, ...(state ? { state } : {}), ...(country ? { country } : {}) });
  };
  const onState = (r: AddressRow, state: string) => {
    const country = countryOfState(masters, state);
    const keepCity = !r.city || citiesFor(masters, state).includes(r.city);
    patch(r.key, { state, ...(country ? { country } : {}), ...(keepCity ? {} : { city: '' }) });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Other Addresses</h4>
        <span className="rounded-full bg-slate-100 px-2 py-px text-xs font-medium text-slate-500">{value.length}</span>
        <span className="hidden text-xs text-slate-400 sm:inline">· Branches, plants, warehouses</span>
        <span className="ml-1 h-px flex-1 bg-slate-100" />
      </div>

      {value.map((r, i) => {
        const err = errors[r.key];
        const idBase = `company-address-${r.key}`;
        const line = addressLine(bodyOf(r));

        if (!isOpen(r)) {
          return (
            <div key={r.key} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <MapPin className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">{r.label}</span>
                  {r.google_maps_url.trim() && (
                    <a
                      href={externalHref(r.google_maps_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Map <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </p>
                <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">{line || '—'}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditing((s) => new Set(s).add(r.key))}
                  aria-label={`Edit ${r.label}`}
                  title="Edit"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => remove(r.key)}
                  aria-label={`Remove ${r.label}`}
                  title="Remove"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        }

        const stateList = statesFor(masters, r.country, r.state);
        const cityList = citiesFor(masters, r.state, r.city);
        const countryList = masters.countries ?? [];

        return (
          <div key={r.key} className={`rounded-xl border bg-white p-4 shadow-2xs ${err ? 'border-red-300' : 'border-slate-200'}`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                Address {i + 2}
                {r.label.trim() && <span className="font-normal text-slate-400">· {r.label}</span>}
              </span>
              <div className="flex items-center gap-1">
                {r.address_id !== undefined && !err && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditing((s) => {
                        const n = new Set(s);
                        n.delete(r.key);
                        return n;
                      })
                    }
                    className="h-8 rounded-lg px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    Done
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => remove(r.key)}
                  aria-label="Remove this address"
                  title="Remove"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor={`${idBase}-label`} required>
                  Address Type
                </Label>
                <SuggestInput
                  id={`${idBase}-label`}
                  value={r.label}
                  onChange={(v) => patch(r.key, { label: v })}
                  options={[...ADDRESS_TYPES]}
                  placeholder="e.g. Branch Office, Plant / Factory"
                  maxLength={60}
                  aria-invalid={err && !r.label.trim() ? true : undefined}
                  inputClassName={INPUT}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor={`${idBase}-street`}>Street Address</Label>
                <textarea
                  id={`${idBase}-street`}
                  rows={2}
                  value={r.full_address}
                  onChange={(e) => patch(r.key, { full_address: e.target.value })}
                  placeholder="Plot no, building, street, landmark, area…"
                  className={TEXTAREA}
                />
              </div>
              <div>
                <Label htmlFor={`${idBase}-city`}>City</Label>
                <SuggestInput
                  id={`${idBase}-city`}
                  value={r.city}
                  onChange={(v) => onCity(r, v)}
                  options={cityList}
                  placeholder="e.g. Vapi"
                  inputClassName={INPUT}
                />
              </div>
              <div>
                <Label htmlFor={`${idBase}-state`}>State</Label>
                <SuggestInput
                  id={`${idBase}-state`}
                  value={r.state}
                  onChange={(v) => onState(r, v)}
                  options={stateList}
                  placeholder="e.g. Gujarat"
                  inputClassName={INPUT}
                />
              </div>
              <div>
                <Label htmlFor={`${idBase}-country`}>Country</Label>
                <SuggestInput
                  id={`${idBase}-country`}
                  value={r.country}
                  onChange={(v) => patch(r.key, { country: v })}
                  options={countryList}
                  placeholder="India"
                  inputClassName={INPUT}
                />
              </div>
              <div>
                <Label htmlFor={`${idBase}-pin`}>Pincode</Label>
                <input
                  id={`${idBase}-pin`}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={7}
                  value={r.pin}
                  onChange={(e) => patch(r.key, { pin: e.target.value })}
                  placeholder="e.g. 396195"
                  className={INPUT}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor={`${idBase}-map`}>Google Maps Link</Label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    id={`${idBase}-map`}
                    type="url"
                    inputMode="url"
                    value={r.google_maps_url}
                    onChange={(e) => patch(r.key, { google_maps_url: e.target.value })}
                    placeholder="https://maps.google.com/?q=…"
                    className={`${INPUT} pl-10`}
                  />
                </div>
              </div>
            </div>
            {err && <p className="mt-2 text-xs font-medium text-red-600">{err}</p>}
          </div>
        );
      })}

      <button
        type="button"
        onClick={add}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-sm font-semibold text-slate-600 transition hover:border-primary/50 hover:bg-primary/5 hover:text-primary"
      >
        <Plus className="h-4 w-4" />
        Add another address
      </button>
    </div>
  );
};
