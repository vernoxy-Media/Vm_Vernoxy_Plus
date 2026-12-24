import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import type {
  ProjectCustomFieldItem,
  TaskCustomFieldValueItem,
} from '../api/custom-fields.api';
import { formatCustomFieldValue } from '../utils/custom-fields';

const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]';

export interface MemberOption {
  emp_id: number;
  name: string;
}

/**
 * Inline-editable row for a single custom field in ProjectIssueView Details panel.
 */
export const IssueCustomFieldRow: React.FC<{
  item: TaskCustomFieldValueItem;
  members: MemberOption[];
  canEdit: boolean;
  onSave: (fieldId: number, value: string | number | number[] | null) => Promise<void>;
}> = ({ item, members, canEdit, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | number | number[] | null>(item.value);
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    if (!canEdit) return;
    setDraft(item.value);
    setEditing(true);
  };

  const cancel = () => {
    setDraft(item.value);
    setEditing(false);
  };

  const commit = async (val: string | number | number[] | null) => {
    setSaving(true);
    try {
      await onSave(item.field_id, val);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const display = formatCustomFieldValue(item);

  return (
    <div className="grid grid-cols-[110px_1fr] items-start gap-2 py-1 text-[13px]">
      <span className="truncate pt-1 font-medium text-[#5E6C84]" title={item.description ?? item.name}>
        {item.name}
        {item.is_required && <span className="ml-0.5 text-[#DE350B]">*</span>}
      </span>
      <div className="min-w-0">
        {!editing ? (
          <button
            type="button"
            disabled={!canEdit}
            onClick={startEdit}
            className={`w-full rounded-[3px] px-1.5 py-1 text-left transition ${
              canEdit ? 'cursor-pointer hover:bg-[#F4F5F7]' : 'cursor-default'
            } ${display === 'None' ? 'text-[#7A869A]' : 'text-[#172B4D]'}`}
          >
            {display}
          </button>
        ) : (
          <div className="space-y-1.5">
            {item.field_type === 'short_text' && (
              <input
                type="text"
                autoFocus
                value={typeof draft === 'string' ? draft : ''}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => commit(draft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commit(draft);
                  } else if (e.key === 'Escape') {
                    cancel();
                  }
                }}
                className="h-8 w-full rounded-[3px] border-2 border-[#4C9AFF] bg-white px-2 text-[13px] text-[#172B4D] focus:outline-none"
              />
            )}

            {item.field_type === 'paragraph' && (
              <div className="space-y-1">
                <textarea
                  autoFocus
                  rows={3}
                  value={typeof draft === 'string' ? draft : ''}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cancel();
                  }}
                  className="w-full rounded-[3px] border-2 border-[#4C9AFF] bg-white p-2 text-[13px] text-[#172B4D] focus:outline-none"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => commit(draft)}
                    className="cursor-pointer rounded-[3px] bg-[#0052CC] p-1 text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cancel}
                    className="cursor-pointer rounded-[3px] bg-[#EBECF0] p-1 text-[#42526E]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {item.field_type === 'number' && (
              <input
                type="number"
                step="any"
                autoFocus
                value={draft === null || draft === undefined ? '' : String(draft)}
                onChange={(e) => setDraft(e.target.value === '' ? null : e.target.value)}
                onBlur={() => commit(draft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commit(draft);
                  } else if (e.key === 'Escape') {
                    cancel();
                  }
                }}
                className="h-8 w-full rounded-[3px] border-2 border-[#4C9AFF] bg-white px-2 text-[13px] text-[#172B4D] focus:outline-none"
              />
            )}

            {item.field_type === 'date' && (
              <input
                type="date"
                autoFocus
                value={typeof draft === 'string' ? draft : ''}
                onChange={(e) => {
                  const val = e.target.value || null;
                  setDraft(val);
                  commit(val);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') cancel();
                }}
                className="h-8 w-full rounded-[3px] border-2 border-[#4C9AFF] bg-white px-2 text-[13px] text-[#172B4D] focus:outline-none"
              />
            )}

            {item.field_type === 'single_select' && (
              <div className="space-y-1">
                <SearchSelect
                  value={draft != null ? String(draft) : ''}
                  onChange={(v) => commit(v ? Number(v) : null)}
                  options={[
                    ...(!item.is_required ? [{ value: '', label: 'None' }] : []),
                    ...item.options
                      .filter((o) => !o.is_archived || Number(item.value) === o.option_id)
                      .map((o) => ({ value: String(o.option_id), label: o.label })),
                  ]}
                  placeholder="Select…"
                  buttonClassName={JIRA_SELECT_BTN}
                />
                <button
                  type="button"
                  onClick={cancel}
                  className="cursor-pointer text-[11px] text-[#5E6C84] hover:underline"
                >
                  Cancel
                </button>
              </div>
            )}

            {item.field_type === 'multi_select' && (
              <div className="space-y-1.5 rounded-[3px] border border-[#DFE1E6] bg-white p-2">
                {item.options
                  .filter(
                    (o) =>
                      !o.is_archived ||
                      (Array.isArray(item.value) && item.value.includes(o.option_id)),
                  )
                  .map((o) => {
                    const selected = Array.isArray(draft) ? draft.includes(o.option_id) : false;
                    return (
                      <label
                        key={o.option_id}
                        className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#172B4D]"
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(e) => {
                            const cur = Array.isArray(draft) ? draft : [];
                            setDraft(
                              e.target.checked
                                ? [...cur, o.option_id]
                                : cur.filter((id) => id !== o.option_id),
                            );
                          }}
                          className="h-3.5 w-3.5 rounded accent-[#0052CC]"
                        />
                        <span>{o.label}</span>
                      </label>
                    );
                  })}
                <div className="flex justify-end gap-1 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => commit(Array.isArray(draft) ? draft : [])}
                    className="cursor-pointer rounded-[3px] bg-[#0052CC] px-2 py-0.5 text-[11px] font-medium text-white"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={cancel}
                    className="cursor-pointer rounded-[3px] bg-[#EBECF0] px-2 py-0.5 text-[11px] text-[#42526E]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {item.field_type === 'user' && (
              <div className="space-y-1">
                <SearchSelect
                  value={draft != null ? String(draft) : ''}
                  onChange={(v) => commit(v ? Number(v) : null)}
                  options={[
                    ...(!item.is_required ? [{ value: '', label: 'None' }] : []),
                    ...members.map((m) => ({ value: String(m.emp_id), label: m.name })),
                  ]}
                  placeholder="Select user…"
                  buttonClassName={JIRA_SELECT_BTN}
                />
                <button
                  type="button"
                  onClick={cancel}
                  className="cursor-pointer text-[11px] text-[#5E6C84] hover:underline"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Form input for a custom field inside Create Issue modal.
 */
export const CreateIssueCustomFieldInput: React.FC<{
  field: ProjectCustomFieldItem;
  value: string | number | number[] | null | undefined;
  members: MemberOption[];
  onChange: (val: string | number | number[] | null) => void;
}> = ({ field, value, members, onChange }) => {
  const activeOptions = field.options.filter((o) => !o.is_archived);

  return (
    <div>
      <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
        {field.name}
        {field.is_required && <span className="ml-0.5 text-[#DE350B]">*</span>}
      </label>

      {field.field_type === 'short_text' && (
        <input
          type="text"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.description ?? ''}
          className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
        />
      )}

      {field.field_type === 'paragraph' && (
        <textarea
          rows={3}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.description ?? ''}
          className="w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] p-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
        />
      )}

      {field.field_type === 'number' && (
        <input
          type="number"
          step="any"
          value={value === null || value === undefined ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
          className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
        />
      )}

      {field.field_type === 'date' && (
        <input
          type="date"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
          className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
        />
      )}

      {field.field_type === 'single_select' && (
        <SearchSelect
          value={value != null ? String(value) : ''}
          onChange={(v) => onChange(v ? Number(v) : null)}
          options={[
            ...(!field.is_required ? [{ value: '', label: 'None' }] : []),
            ...activeOptions.map((o) => ({ value: String(o.option_id), label: o.label })),
          ]}
          placeholder="Select…"
          buttonClassName={JIRA_SELECT_BTN}
        />
      )}

      {field.field_type === 'multi_select' && (
        <div className="flex flex-wrap gap-2 rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] p-2">
          {activeOptions.map((o) => {
            const selected = Array.isArray(value) ? value.includes(o.option_id) : false;
            return (
              <label
                key={o.option_id}
                className="flex cursor-pointer items-center gap-1.5 text-[13px] text-[#172B4D]"
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(e) => {
                    const cur = Array.isArray(value) ? value : [];
                    onChange(
                      e.target.checked
                        ? [...cur, o.option_id]
                        : cur.filter((id) => id !== o.option_id),
                    );
                  }}
                  className="h-3.5 w-3.5 rounded accent-[#0052CC]"
                />
                <span>{o.label}</span>
              </label>
            );
          })}
        </div>
      )}

      {field.field_type === 'user' && (
        <SearchSelect
          value={value != null ? String(value) : ''}
          onChange={(v) => onChange(v ? Number(v) : null)}
          options={[
            ...(!field.is_required ? [{ value: '', label: 'None' }] : []),
            ...members.map((m) => ({ value: String(m.emp_id), label: m.name })),
          ]}
          placeholder="Select user…"
          buttonClassName={JIRA_SELECT_BTN}
        />
      )}
    </div>
  );
};
