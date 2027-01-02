import React, { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { SearchableSelect } from '../common/SearchableSelect';
import type { ImportErrorFix, ImportErrorGroup } from '../../types/sales.types';

const VALUES_AT_FIRST = 8;
const LEAVE_EMPTY = '__empty__';
const BUTTON = 'inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

const rowsText = (n: number): string => `${n} ${n === 1 ? 'row' : 'rows'}`;
const rowCount = (g: ImportErrorGroup): number => new Set(g.rows.map((r) => r.row)).size;

interface GroupProps {
  group: ImportErrorGroup;
  isSaving: boolean;
  onFix: (fixes: ImportErrorFix[]) => Promise<boolean>;
}

const Group: React.FC<GroupProps> = ({ group, isSaving, onFix }) => {
  const [showRows, setShowRows] = useState(false);
  const [showAllValues, setShowAllValues] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const count = rowCount(group);
  const canReplace = group.actions.includes('replace');
  const values = showAllValues ? group.values : group.values.slice(0, VALUES_AT_FIRST);
  const options = [{ value: LEAVE_EMPTY, label: 'Leave empty' }, ...group.allowed_values.map((v) => ({ value: v, label: v }))];
  const picked = group.values.filter((v) => chosen[v.value]);

  const applyValues = async () => {
    const fixes = picked.map((v): ImportErrorFix =>
      chosen[v.value] === LEAVE_EMPTY
        ? { group: group.id, action: 'clear', from: v.value }
        : { group: group.id, action: 'replace', from: v.value, to: chosen[v.value] },
    );
    if (await onFix(fixes)) setChosen({});
  };

  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 space-y-3" data-testid="error-group">
      <div>
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
          <span className="min-w-0 break-words">{group.title}</span>
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-2xs font-semibold text-red-700 ring-1 ring-red-100">{rowsText(count)}</span>
        </p>
        <p className="mt-0.5 text-xs text-gray-600">{group.help}</p>
      </div>

      {canReplace && (
        <div className="space-y-2">
          {values.map((v) => (
            <div key={v.value} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 rounded-lg bg-gray-50 px-3 py-2">
              <p className="min-w-0 break-words text-xs text-gray-900">
                <b className="font-semibold">{v.value}</b> <span className="text-gray-500">· {rowsText(v.rows)}</span>
              </p>
              <SearchableSelect
                value={chosen[v.value] ?? ''}
                onChange={(next) => setChosen((prev) => ({ ...prev, [v.value]: next }))}
                options={options}
                placeholder="Choose the right value"
                ariaLabel={`Right value for ${v.value}`}
              />
            </div>
          ))}
          {group.values.length > VALUES_AT_FIRST && (
            <button type="button" onClick={() => setShowAllValues((s) => !s)} className="text-xs font-semibold text-blue-700 hover:underline">
              {showAllValues ? 'Show fewer values' : `Show all ${group.values.length} values`}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {canReplace && (
          <button
            type="button"
            onClick={applyValues}
            disabled={isSaving || picked.length === 0}
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {picked.length > 0 ? `Apply to ${rowsText(picked.reduce((n, v) => n + v.rows, 0))}` : 'Apply'}
          </button>
        )}
        {group.actions.includes('separate') && (
          <button type="button" disabled={isSaving} onClick={() => onFix([{ group: group.id, action: 'separate' }])} className={BUTTON}>
            Import as separate companies
          </button>
        )}
        {group.actions.includes('clear') && group.clear_label && (
          <button type="button" disabled={isSaving} onClick={() => onFix([{ group: group.id, action: 'clear' }])} className={BUTTON}>
            {canReplace ? 'Leave all empty' : group.clear_label}
          </button>
        )}
        <button type="button" aria-expanded={showRows} onClick={() => setShowRows((s) => !s)} className="inline-flex items-center gap-1 px-1 py-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900">
          {showRows ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          {showRows ? 'Hide rows' : 'Show rows'}
        </button>
      </div>

      {showRows && (
        <div className="max-h-60 overflow-auto rounded-lg border border-gray-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-gray-50 text-gray-600">
              <tr>
                <th className="w-16 px-3 py-2 font-semibold">Row</th>
                <th className="px-3 py-2 font-semibold">Company</th>
                <th className="px-3 py-2 font-semibold">Value in your file</th>
                {group.kind === 'shared' && <th className="px-3 py-2 font-semibold">Problem</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {group.rows.map((r, i) => (
                <tr key={`${r.row}-${i}`}>
                  <td className="px-3 py-1.5 font-mono text-gray-700">{r.row}</td>
                  <td className="px-3 py-1.5 text-gray-900 break-words">{r.company || '—'}</td>
                  <td className="px-3 py-1.5 text-gray-600 break-words">{r.value ?? <span className="italic text-gray-400">Empty</span>}</td>
                  {group.kind === 'shared' && <td className="px-3 py-1.5 text-gray-600 break-words">{r.problem}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
};

interface ImportErrorGroupsProps {
  groups: ImportErrorGroup[];
  /** Rows that are not imported because of these problems. */
  errorRows: number;
  hasCorrections: boolean;
  isSaving: boolean;
  /** Corrects every row with the problem and checks the file again. Resolves to false when that did not work. */
  onFix: (fixes: ImportErrorFix[]) => Promise<boolean>;
  onUndoAll: () => void;
}

/** The problems of the file, each one once with the rows that have it, so many rows are corrected together. */
export const ImportErrorGroups: React.FC<ImportErrorGroupsProps> = ({ groups, errorRows, hasCorrections, isSaving, onFix, onUndoAll }) => {
  if (groups.length === 0 && !hasCorrections) return null;
  return (
    <section className="space-y-2.5" aria-label="Problems to fix">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
            <AlertCircle className={`h-4 w-4 ${groups.length > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
            {groups.length > 0 ? `Problems to fix (${groups.length})` : 'All problems are fixed'}
          </h4>
          <p className="mt-0.5 text-xs text-gray-600" role="status">
            {groups.length > 0
              ? `${rowsText(errorRows)} will not be imported until these problems are fixed. One fix changes all rows with the same problem. Your original file does not change.`
              : 'Every row of your file can be imported now.'}
          </p>
        </div>
        {hasCorrections && (
          <button type="button" onClick={onUndoAll} disabled={isSaving} className={`${BUTTON} gap-1.5`}>
            <RotateCcw className="h-3.5 w-3.5" />
            Undo all corrections
          </button>
        )}
      </div>
      {groups.length > 0 && (
        <ul className="space-y-2.5">
          {groups.map((g) => (
            <Group key={g.id} group={g} isSaving={isSaving} onFix={onFix} />
          ))}
        </ul>
      )}
    </section>
  );
};
