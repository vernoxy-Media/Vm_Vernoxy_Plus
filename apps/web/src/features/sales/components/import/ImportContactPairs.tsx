import React, { useState } from 'react';
import { AlertTriangle, Pencil, Users } from 'lucide-react';
import type { ImportContactRow } from '../../types/sales.types';
import { columnOf, contactCells, isUnknownName, type ImportContact } from '../../utils/import-contacts';
import { Spinner } from '@/shared/ui/Loader';

const SHOWN_AT_FIRST = 20;
/** The server keeps up to 2,000 characters of a corrected cell; more people than this could be cut off. */
const MAX_EDITABLE = 40;

interface ImportContactPairsProps {
  rows: ImportContactRow[];
  mapping: Record<string, string | null>;
  isSaving: boolean;
  /** Checks the file again with the corrected cells of this row. Resolves to false when that did not work. */
  onCorrect: (row: number, cells: Record<string, string>) => Promise<boolean>;
}

/** Which name goes with which number and email, for companies with several contacts, before anything is saved. */
export const ImportContactPairs: React.FC<ImportContactPairsProps> = ({ rows, mapping, isSaving, onCorrect }) => {
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<{ row: number; people: ImportContact[] } | null>(null);
  if (rows.length === 0) return null;

  const sorted = [...rows].sort((a, b) => Number(b.warnings.length > 0) - Number(a.warnings.length > 0) || a.row - b.row);
  const shown = showAll ? sorted : sorted.slice(0, SHOWN_AT_FIRST);
  const canEditCells = Boolean(columnOf(mapping, 'contact_name') && columnOf(mapping, 'mobile'));
  const hasEmail = Boolean(columnOf(mapping, 'email'));

  const change = (index: number, patch: Partial<ImportContact>) =>
    setEditing((e) => (e ? { ...e, people: e.people.map((p, i) => (i === index ? { ...p, ...patch } : p)) } : e));

  const save = async () => {
    if (!editing) return;
    if (await onCorrect(editing.row, contactCells(editing.people, mapping))) setEditing(null);
  };

  const input = 'w-full min-w-0 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs text-gray-900 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20';

  return (
    <section className="space-y-2.5" aria-label="Contacts to check">
      <div>
        <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
          <Users className="w-4 h-4 text-gray-500" />
          <span>Check Contacts ({rows.length})</span>
        </h4>
        <p className="mt-1 text-xs text-gray-500">
          The first name goes with the first number, the second with the second. If the order in the file is wrong, correct it here.
        </p>
      </div>

      <ul className="space-y-2.5">
        {shown.map((r) => {
          const isEditing = editing?.row === r.row;
          return (
            <li key={r.row} className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-2xs" data-testid={`contacts-row-${r.row}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-sm font-semibold text-gray-900 break-words">
                  {r.company || '—'} <span className="font-normal text-xs text-gray-500">· Row {r.row}</span>
                </p>
                {!isEditing && canEditCells && r.own.length > 0 && r.own.length <= MAX_EDITABLE && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setEditing({ row: r.row, people: r.own })}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {r.warnings.map((w) => (
                <p key={w} className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-800">
                  <AlertTriangle className="mt-px w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>{w}</span>
                </p>
              ))}

              {isEditing ? (
                <div className="mt-3 space-y-3 sm:space-y-2">
                  {editing.people.map((p, i) => (
                    <div key={i} className={`grid gap-2 ${hasEmail ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                      <input
                        aria-label={`Name ${i + 1}`}
                        placeholder="Name not known"
                        className={input}
                        value={isUnknownName(p.name) ? '' : p.name}
                        onChange={(e) => change(i, { name: e.target.value })}
                      />
                      <input aria-label={`Mobile ${i + 1}`} placeholder="Mobile" inputMode="tel" className={input} value={p.mobile ?? ''} onChange={(e) => change(i, { mobile: e.target.value })} />
                      {hasEmail && (
                        <input aria-label={`Email ${i + 1}`} placeholder="Email" inputMode="email" className={input} value={p.email ?? ''} onChange={(e) => change(i, { email: e.target.value })} />
                      )}
                    </div>
                  ))}
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" disabled={isSaving} onClick={() => setEditing(null)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      Cancel
                    </button>
                    <button type="button" disabled={isSaving} onClick={save} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                      {isSaving && <Spinner className="w-3.5 h-3.5" />}
                      <span>Save and check again</span>
                    </button>
                  </div>
                </div>
              ) : (
                <ol className="mt-2 divide-y divide-gray-100 text-xs">
                  {r.contacts.map((c, i) => (
                    <li key={i} className="grid gap-x-3 gap-y-0.5 py-1.5 sm:grid-cols-3">
                      <span className={`min-w-0 break-words font-medium ${c.unknown ? 'italic text-amber-800' : 'text-gray-900'}`}>
                        {c.name}
                        {i === 0 && <span className="ml-1.5 not-italic rounded-full bg-blue-50 px-1.5 py-0.5 text-2xs font-semibold text-blue-700">Main</span>}
                      </span>
                      <span className="font-mono text-gray-700">{c.mobile ?? 'No number'}</span>
                      <span className="min-w-0 break-all text-gray-600">{c.email ?? ''}</span>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>

      {!showAll && sorted.length > SHOWN_AT_FIRST && (
        <button type="button" onClick={() => setShowAll(true)} className="text-xs font-semibold text-blue-600 hover:underline">
          Show all {sorted.length} companies
        </button>
      )}
    </section>
  );
};
