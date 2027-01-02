import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import { Modal } from '../common/Modal';
import { ImportDiffTable } from './ImportDiffTable';
import type { ImportExistingMatch } from '../../types/sales.types';
import {
  importLabel,
  initialFieldChoices,
  planImport,
  type FieldChoice,
  type ImportDuplicateAction,
  type MatchDecision,
  type SavedMode,
} from '../../utils/import-review';

export interface ImportDuplicatesModalProps {
  isOpen: boolean;
  existing: ImportExistingMatch[];
  /** All matches of the file; the list holds at most the first 200. */
  totalExisting: number;
  newCount: number;
  exactDuplicatesCount: number;
  errorCount?: number;
  canEdit: boolean;
  isSubmitting: boolean;
  onConfirm: (actions: Record<string, ImportDuplicateAction>, fieldChoices: Record<string, Record<string, FieldChoice>>) => void;
  onCancel: () => void;
}

const Tile: React.FC<{ label: string; value: number; tone: string }> = ({ label, value, tone }) => (
  <div className={`rounded-lg border px-3 py-2 ${tone}`}>
    <span className="text-2xs font-semibold">{label}</span>
    <p className="text-lg font-bold">{value}</p>
  </div>
);

const RowTag: React.FC<{ row: number }> = ({ row }) => (
  <span className="font-mono text-2xs px-1.5 py-0.5 rounded bg-gray-200 text-gray-700 shrink-0">Row {row}</span>
);

const savedRef = (m: ImportExistingMatch): string => m.matched_company_code ?? 'the saved company';

/** Before importing: what to do with the companies of the file that match a saved company. */
export const ImportDuplicatesModal: React.FC<ImportDuplicatesModalProps> = ({
  isOpen,
  existing,
  totalExisting,
  newCount,
  exactDuplicatesCount,
  errorCount = 0,
  canEdit,
  isSubmitting,
  onConfirm,
  onCancel,
}) => {
  const [mode, setMode] = useState<SavedMode>('keep');
  const [decisions, setDecisions] = useState<Record<string, MatchDecision>>({});
  const [fieldChoices, setFieldChoices] = useState<Record<string, Record<string, FieldChoice>>>({});

  useEffect(() => {
    if (!isOpen) return;
    setMode('keep');
    setDecisions({});
    setFieldChoices(initialFieldChoices(existing));
  }, [isOpen, existing]);

  const possible = useMemo(() => existing.filter((m) => m.name_differs), [existing]);
  const saved = useMemo(() => existing.filter((m) => !m.name_differs), [existing]);
  const plan = planImport(existing, { newCount, exactDuplicates: exactDuplicatesCount, mode, decisions, canEdit });

  const choose = (row: number, key: string, choice: FieldChoice) =>
    setFieldChoices((prev) => ({ ...prev, [row]: { ...prev[row], [key]: choice } }));
  const decideAll = (decision: MatchDecision) => setDecisions(Object.fromEntries(possible.map((m) => [m.row, decision])));

  const decisionOptions = (m: ImportExistingMatch): Array<{ value: MatchDecision; label: string; disabled?: boolean }> => [
    { value: 'create_new', label: 'Add as a new company' },
    { value: 'update_all', label: `Update ${savedRef(m)}`, disabled: !canEdit },
    { value: 'skip', label: 'Skip this row' },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Check companies before import"
      subtitle="Some companies in your file match companies that are already saved."
      size="xl"
      footer={
        <>
          {plan.undecided > 0 && (
            <p className="text-xs text-amber-800 sm:mr-auto" role="status">
              Choose what to do with {plan.undecided} more {plan.undecided === 1 ? 'company' : 'companies'}.
            </p>
          )}
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="px-4 py-2 text-xs font-semibold rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(plan.actions, fieldChoices)}
            disabled={isSubmitting || plan.undecided > 0 || plan.created + plan.updated === 0}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Importing...' : importLabel(plan)}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Tile label="New companies" value={plan.created} tone="border-emerald-200 bg-emerald-50/60 text-emerald-700" />
        <Tile label="Will be updated" value={plan.updated} tone="border-blue-200 bg-blue-50/60 text-blue-700" />
        <Tile label="Not changed" value={plan.unchanged} tone="border-gray-200 bg-gray-50 text-gray-700" />
        <Tile label="Rows with errors" value={errorCount} tone="border-red-200 bg-red-50/60 text-red-700" />
      </div>

      {!canEdit && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>You do not have permission to edit companies, so saved companies cannot be updated. You can still add new ones.</span>
        </p>
      )}
      {totalExisting > existing.length && (
        <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
          The first {existing.length} of {totalExisting} matching companies are shown. The others are not changed.
        </p>
      )}

      {possible.length > 0 && (
        <section className="space-y-3" aria-label="Maybe a different company">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                Maybe a different company ({possible.length})
              </h4>
              <p className="mt-0.5 text-xs text-gray-600">The mobile number or email is the same, but the company name is different. Choose what to do.</p>
            </div>
            {possible.length > 1 && (
              <div className="flex gap-2">
                <button type="button" onClick={() => decideAll('create_new')} className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                  Add all as new
                </button>
                <button type="button" onClick={() => decideAll('skip')} className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                  Skip all
                </button>
              </div>
            )}
          </div>

          {possible.map((m) => (
            <div key={m.row} className="rounded-xl border border-amber-200 overflow-hidden bg-white" data-testid={`match-row-${m.row}`}>
              <div className="bg-amber-50/70 px-3.5 py-3 text-xs text-gray-800 space-y-1">
                <p className="flex items-center gap-2">
                  <RowTag row={m.row} />
                  <span className="min-w-0 break-words text-sm font-semibold text-gray-900">{m.company}</span>
                </p>
                <p className="break-words">
                  {m.matched_by === 'email' ? 'Email' : 'Mobile number'} {m.matched_value && <b className="font-semibold">{m.matched_value}</b>} is already saved for{' '}
                  <b className="font-semibold">{m.matched_company_name ?? 'another company'}</b>
                  {` (${[m.matched_company_code, m.matched_company_city].filter(Boolean).join(', ')})`.replace(' ()', '')}.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 px-3.5 py-3" role="radiogroup" aria-label={`What to do with ${m.company}`}>
                {decisionOptions(m).map((o) => (
                  <label key={o.value} className={`inline-flex items-center gap-2 text-xs font-medium text-gray-800 ${o.disabled ? 'opacity-50' : 'cursor-pointer'}`}>
                    <input
                      type="radio"
                      name={`match-${m.row}`}
                      checked={decisions[m.row] === o.value}
                      disabled={o.disabled}
                      onChange={() => setDecisions((prev) => ({ ...prev, [m.row]: o.value }))}
                      className="h-4 w-4"
                    />
                    {o.label}
                  </label>
                ))}
              </div>
              {decisions[m.row] === 'update_all' && (
                <div className="border-t border-gray-100">
                  <ImportDiffTable diffs={m.diffs ?? []} choices={fieldChoices[m.row] ?? {}} editable onChoose={(key, choice) => choose(m.row, key, choice)} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {saved.length > 0 && (
        <section className="space-y-3" aria-label="Already saved">
          <div>
            <h4 className="text-sm font-semibold text-gray-900">Already saved ({saved.length})</h4>
            <p className="mt-0.5 text-xs text-gray-600">These companies are in the database, and your file has different or new details for them.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="What to do with saved companies">
            {([
              ['keep', 'Keep saved details', 'Saved companies do not change. Only new companies are added.'],
              ['use_new', 'Use details from my file', 'Saved companies are updated. Empty cells never remove saved details, and the company name stays the same unless you choose the new one.'],
            ] as const).map(([value, label, help]) => (
              <label
                key={value}
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 ${mode === value ? 'border-blue-600 bg-blue-50/50' : 'border-gray-200 bg-white'} ${value === 'use_new' && !canEdit ? 'opacity-50' : 'cursor-pointer'}`}
              >
                <input type="radio" name="saved-mode" checked={mode === value} disabled={value === 'use_new' && !canEdit} onChange={() => setMode(value)} className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="block text-xs font-semibold text-gray-900">{label}</span>
                  <span className="mt-0.5 block text-xs text-gray-600">{help}</span>
                </span>
              </label>
            ))}
          </div>

          {saved.map((m) => (
            <div key={m.row} className="rounded-xl border border-gray-200 overflow-hidden bg-white" data-testid={`saved-row-${m.row}`}>
              <div className="flex flex-wrap items-center gap-2 bg-gray-50 px-3.5 py-2.5 border-b border-gray-200 text-xs">
                <RowTag row={m.row} />
                <span className="min-w-0 break-words font-semibold text-gray-900">{m.matched_company_name ?? m.company}</span>
                {m.matched_company_code && <span className="font-mono text-2xs px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">{m.matched_company_code}</span>}
                {m.matched_company_city && (
                  <span className="inline-flex items-center gap-1 text-gray-500">
                    <MapPin className="h-3 w-3" />
                    {m.matched_company_city}
                  </span>
                )}
              </div>
              <ImportDiffTable diffs={m.diffs ?? []} choices={fieldChoices[m.row] ?? {}} editable={mode === 'use_new' && canEdit} onChoose={(key, choice) => choose(m.row, key, choice)} />
            </div>
          ))}
        </section>
      )}
    </Modal>
  );
};
