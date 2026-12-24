import React, { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import type { ProjectCustomFieldItem } from '../api/custom-fields.api';
import type { CustomFieldFilterValue } from '../utils/custom-fields';
import type { MemberOption } from './CustomFieldInputs';

const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[13px] text-[#172B4D] hover:bg-[#EBECF0]';

export const CustomFieldMoreFilters: React.FC<{
  fields: ProjectCustomFieldItem[];
  members: MemberOption[];
  value: CustomFieldFilterValue[];
  onChange: (next: CustomFieldFilterValue[]) => void;
}> = ({ fields, members, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      // SearchSelect lists render in a portal; picking an option there is not an outside click.
      if (target?.closest?.('[data-search-select-panel]')) return;
      if (wrapRef.current && !wrapRef.current.contains(target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Let an open SearchSelect list close first.
      if (document.querySelector('[data-search-select-panel]')) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (fields.length === 0) return null;

  const activeCount = value.length;
  const byId = new Map(value.map((v) => [v.field_id, v]));

  const updateField = (fieldId: number, patch: Partial<CustomFieldFilterValue> | null) => {
    const rest = value.filter((v) => v.field_id !== fieldId);
    if (!patch) {
      onChange(rest);
      return;
    }
    const merged: CustomFieldFilterValue = { ...byId.get(fieldId), ...patch, field_id: fieldId };
    const hasData =
      Boolean(merged.text?.trim()) ||
      Boolean(merged.ids && merged.ids.length > 0) ||
      (merged.from !== undefined && merged.from !== '') ||
      (merged.to !== undefined && merged.to !== '');
    onChange(hasData ? [...rest, merged] : rest);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] border px-2.5 text-[13px] font-medium transition ${
          activeCount > 0
            ? 'border-[#0052CC] bg-[#DEEBFF] text-[#0052CC]'
            : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <span>More filters</span>
        {activeCount > 0 && (
          <span className="rounded-full bg-[#0052CC] px-1.5 text-[11px] font-bold text-white">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-9 z-40 w-80 rounded-[3px] border border-[#DFE1E6] bg-white p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between border-b border-[#DFE1E6] pb-2">
            <span className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
              Custom field filters
            </span>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="inline-flex cursor-pointer items-center gap-1 text-[12px] text-[#0052CC] hover:underline"
              >
                <X className="h-3 w-3" />
                Clear all
              </button>
            )}
          </div>

          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {fields.map((f) => {
              const cur = byId.get(f.field_id);
              return (
                <div key={f.field_id} className="space-y-1">
                  <label className="block text-[12px] font-semibold text-[#172B4D]">
                    {f.name}
                  </label>

                  {(f.field_type === 'short_text' || f.field_type === 'paragraph') && (
                    <input
                      type="text"
                      value={cur?.text ?? ''}
                      onChange={(e) => updateField(f.field_id, { text: e.target.value })}
                      placeholder="Contains…"
                      className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                    />
                  )}

                  {f.field_type === 'number' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        step="any"
                        value={cur?.from ?? ''}
                        onChange={(e) =>
                          updateField(f.field_id, {
                            from: e.target.value === '' ? undefined : e.target.value,
                          })
                        }
                        placeholder="Min"
                        className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="number"
                        step="any"
                        value={cur?.to ?? ''}
                        onChange={(e) =>
                          updateField(f.field_id, {
                            to: e.target.value === '' ? undefined : e.target.value,
                          })
                        }
                        placeholder="Max"
                        className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {f.field_type === 'date' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="date"
                        value={typeof cur?.from === 'string' ? cur.from : ''}
                        onChange={(e) =>
                          updateField(f.field_id, { from: e.target.value || undefined })
                        }
                        className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-1.5 text-[12px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="date"
                        value={typeof cur?.to === 'string' ? cur.to : ''}
                        onChange={(e) =>
                          updateField(f.field_id, { to: e.target.value || undefined })
                        }
                        className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-1.5 text-[12px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {f.field_type === 'single_select' && (
                    <SearchSelect
                      value={cur?.ids?.[0] != null ? String(cur.ids[0]) : ''}
                      onChange={(v) =>
                        updateField(f.field_id, { ids: v ? [Number(v)] : [] })
                      }
                      options={[
                        { value: '', label: 'Any' },
                        ...f.options
                          .filter((o) => !o.is_archived)
                          .map((o) => ({ value: String(o.option_id), label: o.label })),
                      ]}
                      placeholder="Any"
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  )}

                  {f.field_type === 'multi_select' && (
                    <div className="space-y-1 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-2">
                      <p className="text-[11px] text-[#5E6C84]">
                        Matches any of the selected options
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {f.options
                          .filter((o) => !o.is_archived)
                          .map((o) => {
                            const selected = cur?.ids?.includes(o.option_id) ?? false;
                            return (
                              <label
                                key={o.option_id}
                                className="flex cursor-pointer items-center gap-1 text-[12px] text-[#172B4D]"
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={(e) => {
                                    const prevIds = cur?.ids ?? [];
                                    const nextIds = e.target.checked
                                      ? [...prevIds, o.option_id]
                                      : prevIds.filter((id) => id !== o.option_id);
                                    updateField(f.field_id, { ids: nextIds });
                                  }}
                                  className="h-3.5 w-3.5 rounded accent-[#0052CC]"
                                />
                                <span>{o.label}</span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {f.field_type === 'user' && (
                    <SearchSelect
                      value={cur?.ids?.[0] != null ? String(cur.ids[0]) : ''}
                      onChange={(v) =>
                        updateField(f.field_id, { ids: v ? [Number(v)] : [] })
                      }
                      options={[
                        { value: '', label: 'Any user' },
                        ...members.map((m) => ({ value: String(m.emp_id), label: m.name })),
                      ]}
                      placeholder="Any user"
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
