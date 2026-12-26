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
  canEdit: boolean;
  isSubmitting: boolean;
  onConfirm: (
    actions: Record<string, ImportDuplicateAction>,
    fieldChoices: Record<string, Record<string, FieldChoice>>,
  ) => void;
  onCancel: () => void;
}

export const ImportDuplicatesModal: React.FC<ImportDuplicatesModalProps> = ({
  isOpen,
  existing,
  newCount,
  exactDuplicatesCount,
  canEdit,
  isSubmitting,
  onConfirm,
  onCancel,
}) => {
  const [fieldChoices, setFieldChoices] = useState<Record<string, Record<string, FieldChoice>>>({});

  useEffect(() => {
    if (!isOpen) return;
    const initChoices: Record<string, Record<string, FieldChoice>> = {};
    for (const item of existing) {
      const rowKey = String(item.row);
      const rowChoices: Record<string, FieldChoice> = {};
      for (const d of item.diffs ?? []) {
        if (d.kind === 'changed') {
          rowChoices[d.field] = 'keep_saved';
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

  const handleImportAll = () => {
    const actions: Record<string, ImportDuplicateAction> = {};
    for (const item of existing) {
      actions[String(item.row)] = canEdit ? 'add_new_only' : 'skip';
    }
    onConfirm(actions, fieldChoices);
  };

  const handleImportNewOnly = () => {
    const actions: Record<string, ImportDuplicateAction> = {};
    for (const item of existing) {
      actions[String(item.row)] = 'skip';
    }
    onConfirm(actions, {});
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Existing companies with new data"
      subtitle={`${existing.length} existing ${existing.length === 1 ? 'company carries' : 'companies carry'} new data`}
      size="xl"
    >
      <div className="space-y-4">
        {/* Counts of new, existing-with-new-data, and exact duplicate rows */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-emerald-800">New Companies</span>
            <p className="text-lg font-bold text-emerald-700">{newCount}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-amber-800">Existing with New Data</span>
            <p className="text-lg font-bold text-amber-700">{existing.length}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-gray-600">Exact Duplicates (Skipped)</span>
            <p className="text-lg font-bold text-gray-700">{exactDuplicatesCount}</p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            {canEdit
              ? 'New contacts, phones, emails, addresses and blank fields will be added. For single-value fields that differ, choose whether to keep the saved value (default) or use the new value.'
              : 'You do not have edit permission, so existing companies cannot be updated. You can import only the new companies or cancel.'}
          </span>
        </div>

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
                </div>

                {diffs.length > 0 ? (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-gray-50/60 border-b border-gray-100 text-gray-500 font-semibold uppercase tracking-wider text-2xs">
                      <tr>
                        <th className="py-2 px-3">Field</th>
                        <th className="py-2 px-3">Saved value</th>
                        <th className="py-2 px-3">New value</th>
                        <th className="py-2 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {diffs.map((d, i) => {
                        const choice = rowChoices[d.field] ?? 'keep_saved';
                        return (
                          <tr key={`${d.field}-${i}`}>
                            <td className="py-1.5 px-3 font-medium text-gray-900">{d.label}</td>
                            <td className="py-1.5 px-3 text-gray-500">
                              {d.saved ?? <span className="italic text-gray-400">Empty</span>}
                            </td>
                            <td className="py-1.5 px-3 text-gray-900 font-medium">{d.incoming}</td>
                            <td className="py-1.5 px-3 text-right">
                              {d.kind === 'new' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                                  Add new
                                </span>
                              ) : canEdit ? (
                                <div className="inline-flex rounded-md border border-gray-200 overflow-hidden text-2xs font-semibold">
                                  <button
                                    type="button"
                                    onClick={() => setChoice(item.row, d.field, 'keep_saved')}
                                    className={`px-2 py-1 transition-colors ${
                                      choice === 'keep_saved'
                                        ? 'bg-gray-800 text-white'
                                        : 'bg-white text-gray-600 hover:bg-gray-50'
                                    }`}
                                  >
                                    Keep saved
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setChoice(item.row, d.field, 'use_new')}
                                    className={`px-2 py-1 border-l border-gray-200 transition-colors ${
                                      choice === 'use_new'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white text-gray-600 hover:bg-gray-50'
                                    }`}
                                  >
                                    Use new
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                                  Keep saved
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
            onClick={handleImportNewOnly}
            disabled={isSubmitting || newCount === 0}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50"
          >
            Import new companies only
          </button>
          <button
            type="button"
            onClick={handleImportAll}
            disabled={isSubmitting || !canEdit}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Importing...' : 'Import all'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
