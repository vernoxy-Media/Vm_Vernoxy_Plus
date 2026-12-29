import React, { useEffect, useState } from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { CompanyDiffItem } from '../../types/sales.types';

export type ImportDuplicateAction = 'update_all' | 'add_new_only' | 'skip';
export type FieldChoice = 'keep_saved' | 'use_new';

export interface ExistingImportItem {
  row: number;
  company: string;
  matched_company_id: number;
  matched_company_code: string | null;
  matched_company_name?: string;
  matched_company_city?: string | null;
  matched_by: string;
  diffs?: CompanyDiffItem[];
}

export interface ImportDuplicatesModalProps {
  isOpen: boolean;
  existing: ExistingImportItem[];
  newCount: number;
  exactDuplicatesCount: number;
  errorCount?: number;
  canEdit: boolean;
  isSubmitting: boolean;
  onConfirm: (
    actions: Record<string, ImportDuplicateAction>,
    fieldChoices: Record<string, Record<string, FieldChoice>>,
  ) => void;
  onCancel: () => void;
}

type DuplicateMode = 'keep' | 'use_new';

export const ImportDuplicatesModal: React.FC<ImportDuplicatesModalProps> = ({
  isOpen,
  existing,
  newCount,
  exactDuplicatesCount,
  errorCount = 0,
  canEdit,
  isSubmitting,
  onConfirm,
  onCancel,
}) => {
  const [mode, setMode] = useState<DuplicateMode>('keep');
  const [fieldChoices, setFieldChoices] = useState<Record<string, Record<string, FieldChoice>>>({});

  useEffect(() => {
    if (!isOpen) return;
    setMode('keep');
    const initChoices: Record<string, Record<string, FieldChoice>> = {};
    for (const item of existing) {
      const rowKey = String(item.row);
      const rowChoices: Record<string, FieldChoice> = {};
      for (const d of item.diffs ?? []) {
        if (d.kind === 'changed') {
          rowChoices[d.choice_key ?? d.field] = 'use_new';
        }
      }
      if (Object.keys(rowChoices).length > 0) {
        initChoices[rowKey] = rowChoices;
      }
    }
    setFieldChoices(initChoices);
  }, [isOpen, existing]);

  const setChoice = (row: number, field: string, choice: FieldChoice) => {
    const rowKey = String(row);
    setFieldChoices((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] ?? {}),
        [field]: choice,
      },
    }));
  };

  const newRowsCount = mode === 'use_new'
    ? existing.reduce((sum, item) => sum + (item.diffs ?? []).filter((d) => d.kind === 'new').length, 0)
    : 0;
  const updatedCount = mode === 'use_new' ? existing.length : 0;
  const addedCount = newCount + newRowsCount;
  const unchangedCount = exactDuplicatesCount + (mode === 'keep' ? existing.length : 0);

  const handleConfirm = () => {
    const actions: Record<string, ImportDuplicateAction> = {};
    if (mode === 'keep' || !canEdit) {
      for (const item of existing) {
        actions[String(item.row)] = 'skip';
      }
      onConfirm(actions, {});
      return;
    }
    for (const item of existing) {
      actions[String(item.row)] = 'update_all';
    }
    onConfirm(actions, fieldChoices);
  };

  const confirmDisabled = isSubmitting || (mode === 'keep' && newCount === 0) || (mode === 'use_new' && !canEdit);
  const confirmLabel = isSubmitting
    ? 'Importing...'
    : mode === 'keep'
    ? newCount > 0
      ? `Import ${newCount} New ${newCount === 1 ? 'Company' : 'Companies'}`
      : 'Nothing to Import'
    : newCount > 0
    ? `Import ${newCount} New & Update ${existing.length} Existing`
    : `Update ${existing.length} Existing ${existing.length === 1 ? 'Company' : 'Companies'}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Existing companies found in database"
      subtitle={`${existing.length} existing ${existing.length === 1 ? 'company matches' : 'companies match'} records already in the database`}
      size="xl"
    >
      <div className="space-y-4">
        {/* Two Options: Keep (default) vs Use New */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode('keep')}
            className={`text-left rounded-xl border p-3.5 transition-all ${
              mode === 'keep'
                ? 'border-gray-900 bg-gray-50 ring-2 ring-gray-900/10'
                : 'border-gray-200 bg-white hover:bg-gray-50/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-900">1. Keep (Default)</span>
              <span
                className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                  mode === 'keep' ? 'border-gray-900 bg-gray-900' : 'border-gray-300 bg-white'
                }`}
              >
                {mode === 'keep' && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
            </div>
            <p className="mt-1 text-2xs text-gray-600">
              Existing companies are not changed at all (no updates and no new rows in any sheet). New companies are still imported.
            </p>
          </button>

          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && setMode('use_new')}
            className={`text-left rounded-xl border p-3.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
              mode === 'use_new'
                ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/15'
                : 'border-gray-200 bg-white hover:bg-gray-50/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-900">2. Use New</span>
              <span
                className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                  mode === 'use_new' ? 'border-blue-600 bg-blue-600' : 'border-gray-300 bg-white'
                }`}
              >
                {mode === 'use_new' && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
            </div>
            <p className="mt-1 text-2xs text-gray-600">
              Update non-empty differing fields, fill empty fields, and add or update Contacts, Addresses, Communications &amp; Follow-ups. Blank cells never erase data.
            </p>
          </button>
        </div>

        {/* Preview Counts: Updated, Added, Unchanged, Errors */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-blue-800">Updated</span>
            <p className="text-lg font-bold text-blue-700">{updatedCount}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-emerald-800">Added</span>
            <p className="text-lg font-bold text-emerald-700">{addedCount}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-gray-600">Unchanged</span>
            <p className="text-lg font-bold text-gray-700">{unchangedCount}</p>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-red-800">Errors</span>
            <p className="text-lg font-bold text-red-700">{errorCount}</p>
          </div>
        </div>

        {!canEdit && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              You do not have edit permission, so existing companies cannot be updated. Only new companies can be imported.
            </span>
          </div>
        )}

        <div className="max-h-96 overflow-y-auto space-y-3 pr-1">
          {existing.map((item) => {
            const diffs = item.diffs ?? [];
            const rowChoices = fieldChoices[String(item.row)] ?? {};

            return (
              <div key={item.row} className="rounded-xl border border-gray-200 overflow-hidden bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 px-3.5 py-2.5 border-b border-gray-200">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-2xs px-1.5 py-0.5 rounded bg-gray-200 text-gray-700">
                      Row {item.row}
                    </span>
                    <span className="font-semibold text-gray-900">
                      {item.matched_company_name ?? item.company}
                    </span>
                    {item.matched_company_code && (
                      <span className="font-mono text-2xs px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                        {item.matched_company_code}
                      </span>
                    )}
                    {item.matched_company_city && (
                      <span className="inline-flex items-center gap-1 text-gray-500">
                        <MapPin className="h-3 w-3" />
                        {item.matched_company_city}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold ${
                      mode === 'keep'
                        ? 'bg-gray-100 text-gray-700'
                        : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                    }`}
                  >
                    {mode === 'keep' ? 'Keep unchanged' : 'Will update'}
                  </span>
                </div>

                {diffs.length > 0 ? (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-gray-50/60 border-b border-gray-100 text-gray-500 font-semibold uppercase tracking-wider text-2xs">
                      <tr>
                        <th className="py-2 px-3">Field / Row</th>
                        <th className="py-2 px-3">Old value</th>
                        <th className="py-2 px-3">New value</th>
                        <th className="py-2 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {diffs.map((d, i) => {
                        const choiceKey = d.choice_key ?? d.field;
                        const choice = mode === 'keep' ? 'keep_saved' : (rowChoices[choiceKey] ?? 'use_new');
                        return (
                          <tr key={`${choiceKey}-${i}`} className={mode === 'keep' ? 'opacity-65' : ''}>
                            <td className="py-1.5 px-3 font-medium text-gray-900">{d.label}</td>
                            <td className="py-1.5 px-3 text-gray-500">
                              {d.saved ?? <span className="italic text-gray-400">Empty</span>}
                            </td>
                            <td className="py-1.5 px-3 text-gray-900 font-medium">{d.incoming}</td>
                            <td className="py-1.5 px-3 text-right">
                              {mode === 'keep' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-gray-100 text-gray-600">
                                  Keep
                                </span>
                              ) : d.kind === 'new' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                                  Add new
                                </span>
                              ) : canEdit ? (
                                <div className="inline-flex rounded-md border border-gray-200 overflow-hidden text-2xs font-semibold">
                                  <button
                                    type="button"
                                    onClick={() => setChoice(item.row, choiceKey, 'keep_saved')}
                                    className={`px-2 py-1 transition-colors ${
                                      choice === 'keep_saved'
                                        ? 'bg-gray-800 text-white'
                                        : 'bg-white text-gray-600 hover:bg-gray-50'
                                    }`}
                                  >
                                    Keep
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setChoice(item.row, choiceKey, 'use_new')}
                                    className={`px-2 py-1 border-l border-gray-200 transition-colors ${
                                      choice === 'use_new'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white text-gray-600 hover:bg-gray-50'
                                    }`}
                                  >
                                    Use New
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                                  Keep
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="px-3.5 py-2.5 text-xs text-gray-500">
                    This company already exists and no fields differ or add new data.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={confirmDisabled}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};
