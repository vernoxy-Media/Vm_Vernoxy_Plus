import React from 'react';
import type { CompanyDiffItem } from '../../types/sales.types';
import type { FieldChoice } from '../../utils/import-review';

interface ImportDiffTableProps {
  diffs: CompanyDiffItem[];
  choices: Record<string, FieldChoice>;
  /** False shows what is different without changing anything. */
  editable: boolean;
  onChoose: (key: string, choice: FieldChoice) => void;
}

const PILL = 'inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold';

/** The saved value and the value of the file side by side, with a choice for each difference. */
export const ImportDiffTable: React.FC<ImportDiffTableProps> = ({ diffs, choices, editable, onChoose }) => {
  if (diffs.length === 0) return <p className="px-3.5 py-2.5 text-xs text-gray-500">There is nothing new for this company.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-gray-50/60 border-b border-gray-100 text-gray-500 font-semibold uppercase tracking-wider text-2xs">
          <tr>
            <th className="py-2 px-3">Field</th>
            <th className="py-2 px-3">Saved value</th>
            <th className="py-2 px-3">Value in your file</th>
            <th className="py-2 px-3 text-right">Use</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {diffs.map((d, i) => {
            const key = d.choice_key ?? d.field;
            const choice = choices[key] ?? 'use_new';
            return (
              <tr key={`${key}-${i}`}>
                <td className="py-1.5 px-3 font-medium text-gray-900">{d.label}</td>
                <td className="py-1.5 px-3 text-gray-500 break-words">{d.saved ?? <span className="italic text-gray-400">Empty</span>}</td>
                <td className="py-1.5 px-3 text-gray-900 break-words">{d.incoming}</td>
                <td className="py-1.5 px-3 text-right whitespace-nowrap">
                  {!editable ? (
                    <span className={`${PILL} bg-gray-100 text-gray-600`}>Saved</span>
                  ) : d.kind === 'new' ? (
                    <span className={`${PILL} bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200`}>Add</span>
                  ) : (
                    <span className="inline-flex rounded-md border border-gray-200 overflow-hidden text-2xs font-semibold" role="group" aria-label={`${d.label}: which value to use`}>
                      {([['keep_saved', 'Saved'], ['use_new', 'New']] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={choice === value}
                          onClick={() => onChoose(key, value)}
                          className={`px-2.5 py-1 transition-colors ${
                            choice !== value ? 'bg-white text-gray-600 hover:bg-gray-50' : value === 'use_new' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
