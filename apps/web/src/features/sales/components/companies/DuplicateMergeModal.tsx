import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, MapPin } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { DuplicateMatchItem } from '../../types/sales.types';

export interface DuplicateMergeModalProps {
  isOpen: boolean;
  matches: DuplicateMatchItem[];
  canEdit: boolean;
  isSubmitting: boolean;
  onUpdateAll: (targetCompanyId: number) => void;
  onAddNewOnly: (targetCompanyId: number) => void;
  onCancel: () => void;
}

export const DuplicateMergeModal: React.FC<DuplicateMergeModalProps> = ({
  isOpen,
  matches,
  canEdit,
  isSubmitting,
  onUpdateAll,
  onAddNewOnly,
  onCancel,
}) => {
  const match = matches[0];
  if (!match) return null;

  const diffs = match.diffs ?? [];
  const hasDiffs = diffs.length > 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="This company already exists"
      subtitle={[match.name, match.company_code, match.city].filter(Boolean).join(' · ')}
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {match.name}
                {match.company_code ? ` (${match.company_code})` : ''}
                {match.city ? (
                  <span className="inline-flex items-center gap-1 ml-1.5 font-normal text-amber-800">
                    <MapPin className="h-3 w-3" />
                    {match.city}
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 text-amber-800">
                {hasDiffs
                  ? 'Review the differences below before deciding how to proceed.'
                  : 'This company already exists in the database and no fields differ or add new data.'}
              </p>
            </div>
          </div>
          <Link
            to={`/sales/companies/${match.company_id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-amber-300 bg-white text-amber-900 hover:bg-amber-50 shrink-0"
          >
            <span>Open</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        {hasDiffs && (
          <div className="rounded-xl border border-gray-200 overflow-hidden">
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-2xs sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Field</th>
                    <th className="py-2.5 px-3">Saved value</th>
                    <th className="py-2.5 px-3">New value</th>
                    <th className="py-2.5 px-3 w-20 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {diffs.map((d, idx) => (
                    <tr key={`${d.field}-${idx}`} className="hover:bg-gray-50/60">
                      <td className="py-2 px-3 font-medium text-gray-900">{d.label}</td>
                      <td className="py-2 px-3 text-gray-500">{d.saved ?? <span className="italic text-gray-400">Empty</span>}</td>
                      <td className="py-2 px-3 text-gray-900 font-medium">{d.incoming}</td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold ${
                            d.kind === 'new'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                          }`}
                        >
                          {d.kind === 'new' ? 'New' : 'Changed'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          {hasDiffs && canEdit && (
            <>
              <button
                type="button"
                onClick={() => onAddNewOnly(match.company_id)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50"
              >
                Add new data only
              </button>
              <button
                type="button"
                onClick={() => onUpdateAll(match.company_id)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Update all
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
