import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Edit3,
  Loader2,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import {
  createProjectCustomField,
  deleteProjectCustomField,
  fetchProjectCustomFields,
  reorderProjectCustomFields,
  updateProjectCustomField,
  type CustomFieldType,
  type ProjectCustomFieldItem,
} from '../api/custom-fields.api';
import { CUSTOM_FIELD_TYPE_LABELS } from '../utils/custom-fields';

const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]';

const TYPE_OPTIONS: Array<{ value: CustomFieldType; label: string }> = [
  { value: 'short_text', label: 'Short text' },
  { value: 'paragraph', label: 'Paragraph (long text)' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'single_select', label: 'Single select' },
  { value: 'multi_select', label: 'Multi select' },
  { value: 'user', label: 'User (project member)' },
];

interface OptionDraft {
  option_id?: number;
  label: string;
  color?: string | null;
  is_archived?: boolean;
}

export const ProjectCustomFieldsView: React.FC<{
  projectId: number;
  canManage: boolean;
}> = ({ projectId, canManage }) => {
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectCustomFieldItem | null>(null);

  const [name, setName] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('short_text');
  const [description, setDescription] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [options, setOptions] = useState<OptionDraft[]>([]);
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: fields = [], isLoading } = useQuery({
    queryKey: ['project-custom-fields', projectId, 'all'],
    queryFn: () => fetchProjectCustomFields(projectId, true),
    enabled: projectId > 0,
  });

  const visibleFields = useMemo(
    () => (showArchived ? fields : fields.filter((f) => !f.is_archived)),
    [fields, showArchived],
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['project-custom-fields', projectId] });
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setFieldType('short_text');
    setDescription('');
    setIsRequired(false);
    setOptions([]);
    setNewOptionLabel('');
    setModalOpen(true);
  };

  const openEdit = (field: ProjectCustomFieldItem) => {
    setEditing(field);
    setName(field.name);
    setFieldType(field.field_type);
    setDescription(field.description ?? '');
    setIsRequired(field.is_required);
    setOptions(
      field.options.map((o) => ({
        option_id: o.option_id,
        label: o.label,
        color: o.color,
        is_archived: o.is_archived,
      })),
    );
    setNewOptionLabel('');
    setModalOpen(true);
  };

  const addOptionDraft = () => {
    const trimmed = newOptionLabel.trim();
    if (!trimmed) return;
    if (options.some((o) => o.label.toLowerCase() === trimmed.toLowerCase())) {
      window.dispatchEvent(new CustomEvent('vernoxy:toast', { detail: { message: 'Option label already exists', tone: 'error' } }));
      return;
    }
    setOptions((prev) => [...prev, { label: trimmed, is_archived: false }]);
    setNewOptionLabel('');
  };

  const moveOption = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= options.length) return;
    setOptions((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item!);
      return next;
    });
  };

  const showToast = (message: string, tone: 'info' | 'error' = 'info') => {
    window.dispatchEvent(new CustomEvent('vernoxy:toast', { detail: { message, tone } }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Field name is required', 'error');
      return;
    }
    const isSelect = fieldType === 'single_select' || fieldType === 'multi_select';
    if (isSelect && options.length === 0) {
      showToast('Add at least one option', 'error');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateProjectCustomField(projectId, editing.field_id, {
          name: name.trim(),
          description: description.trim() || null,
          is_required: isRequired,
          ...(isSelect
            ? {
                options: options.map((o, idx) => ({
                  option_id: o.option_id,
                  label: o.label.trim(),
                  color: o.color ?? null,
                  is_archived: Boolean(o.is_archived),
                  position: idx,
                })),
              }
            : {}),
        });
        showToast('Custom field updated');
      } else {
        await createProjectCustomField(projectId, {
          name: name.trim(),
          field_type: fieldType,
          description: description.trim() || null,
          is_required: isRequired,
          ...(isSelect
            ? { options: options.map((o) => ({ label: o.label.trim(), color: o.color ?? null })) }
            : {}),
        });
        showToast('Custom field created');
      }
      invalidate();
      setModalOpen(false);
    } catch (err) {
      showToast(parseApiError(err, 'Failed to save custom field').message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchive = async (field: ProjectCustomFieldItem) => {
    try {
      await updateProjectCustomField(projectId, field.field_id, {
        is_archived: !field.is_archived,
      });
      showToast(field.is_archived ? 'Field restored' : 'Field archived');
      invalidate();
    } catch (err) {
      showToast(parseApiError(err, 'Failed to update field').message, 'error');
    }
  };

  const handleDelete = async (field: ProjectCustomFieldItem) => {
    try {
      await deleteProjectCustomField(projectId, field.field_id);
      showToast('Custom field deleted');
      invalidate();
    } catch (err) {
      showToast(parseApiError(err, 'Failed to delete field').message, 'error');
    }
  };

  const handleMoveField = async (idx: number, dir: -1 | 1) => {
    const active = fields.filter((f) => !f.is_archived);
    const target = idx + dir;
    if (target < 0 || target >= active.length) return;
    const next = [...active];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved!);
    try {
      await reorderProjectCustomFields(
        projectId,
        next.map((f) => f.field_id),
      );
      invalidate();
    } catch (err) {
      showToast(parseApiError(err, 'Failed to reorder fields').message, 'error');
    }
  };

  if (!canManage) {
    return (
      <div className="p-6 text-[14px] text-[#5E6C84]">
        Only Project Managers and Admins can manage custom fields.
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[#172B4D]">Custom fields</h2>
          <p className="text-[13px] text-[#5E6C84]">
            Define fields specific to this project. They appear in issue Details, Create Issue, and filters.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-[#42526E]">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0052CC]"
            />
            Show archived
          </label>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6]"
          >
            <Plus className="h-4 w-4" />
            Create field
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <div className="h-10 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
          <div className="h-10 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
        </div>
      ) : visibleFields.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[3px] border border-dashed border-[#DFE1E6] bg-[#FAFBFC] py-12 text-center">
          <SlidersHorizontal className="mb-2 h-8 w-8 text-[#7A869A]" />
          <p className="text-[14px] font-medium text-[#172B4D]">No custom fields yet</p>
          <p className="mt-1 text-[13px] text-[#5E6C84]">
            Create a field like Environment, Story category, or Target date.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6] bg-white">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Required</th>
                <th className="px-3 py-2.5">Used by</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6]">
              {visibleFields.map((field, idx) => (
                <tr key={field.field_id} className={field.is_archived ? 'bg-[#FAFBFC] opacity-70' : 'hover:bg-[#FAFBFC]'}>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#172B4D]">{field.name}</span>
                      {field.is_archived && (
                        <span className="rounded-[3px] bg-[#EBECF0] px-1.5 py-0.5 text-[11px] font-semibold text-[#42526E]">
                          Archived
                        </span>
                      )}
                    </div>
                    {field.description && (
                      <p className="mt-0.5 text-[12px] text-[#5E6C84]">{field.description}</p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[#42526E]">
                    {CUSTOM_FIELD_TYPE_LABELS[field.field_type]}
                  </td>
                  <td className="px-3 py-2.5">
                    {field.is_required ? (
                      <span className="rounded-[3px] bg-[#FFEBE6] px-1.5 py-0.5 text-[11px] font-semibold text-[#BF2600]">
                        Required
                      </span>
                    ) : (
                      <span className="text-[#5E6C84]">Optional</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[#42526E]">
                    {field.used_count} {field.used_count === 1 ? 'issue' : 'issues'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {!field.is_archived && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMoveField(idx, -1)}
                            disabled={idx === 0}
                            title="Move up"
                            className="cursor-pointer rounded-[3px] p-1 text-[#5E6C84] hover:bg-[#EBECF0] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveField(idx, 1)}
                            disabled={idx === visibleFields.length - 1}
                            title="Move down"
                            className="cursor-pointer rounded-[3px] p-1 text-[#5E6C84] hover:bg-[#EBECF0] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(field)}
                        title="Edit field"
                        className="cursor-pointer rounded-[3px] p-1 text-[#42526E] hover:bg-[#EBECF0]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(field)}
                        title={field.is_archived ? 'Restore field' : 'Archive field'}
                        className="cursor-pointer rounded-[3px] p-1 text-[#42526E] hover:bg-[#EBECF0]"
                      >
                        {field.is_archived ? (
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(field)}
                        disabled={field.used_count > 0}
                        title={
                          field.used_count > 0
                            ? 'Cannot delete while issues have values'
                            : 'Delete field'
                        }
                        className="cursor-pointer rounded-[3px] p-1 text-[#DE350B] hover:bg-[#FFEBE6] disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Edit custom field' : 'Create custom field'}
            className="w-full max-w-lg rounded-[3px] bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
              <h3 className="text-[16px] font-semibold text-[#172B4D]">
                {editing ? 'Edit custom field' : 'Create custom field'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-[3px] p-1 text-[#5E6C84] hover:bg-[#EBECF0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 p-5 text-[14px]">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                  Name <span className="text-[#DE350B]">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  placeholder="e.g. Environment"
                  className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Type</label>
                {editing ? (
                  <div className="flex h-8 items-center rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] px-2 text-[13px] text-[#5E6C84]">
                    {CUSTOM_FIELD_TYPE_LABELS[fieldType]}
                  </div>
                ) : (
                  <SearchSelect
                    aria-label="Field type"
                    value={fieldType}
                    onChange={(v) => setFieldType(v as CustomFieldType)}
                    options={TYPE_OPTIONS}
                    placeholder="Select field type"
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={500}
                  placeholder="Optional help text shown to users"
                  className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#172B4D]">
                <input
                  type="checkbox"
                  checked={isRequired}
                  onChange={(e) => setIsRequired(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0052CC]"
                />
                Required when creating an issue
              </label>

              {(fieldType === 'single_select' || fieldType === 'multi_select') && (
                <div className="space-y-2 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3">
                  <label className="block text-[12px] font-semibold text-[#42526E]">
                    Options
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newOptionLabel}
                      onChange={(e) => setNewOptionLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addOptionDraft();
                        }
                      }}
                      placeholder="Add option label…"
                      className="h-8 flex-1 rounded-[3px] border-2 border-[#DFE1E6] bg-white px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addOptionDraft}
                      className="cursor-pointer rounded-[3px] bg-[#EBECF0] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#DFE1E6]"
                    >
                      Add
                    </button>
                  </div>
                  <ul className="max-h-44 space-y-1 overflow-y-auto">
                    {options.map((opt, idx) => (
                      <li
                        key={opt.option_id ?? `new-${idx}`}
                        className="flex items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2 py-1"
                      >
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) =>
                            setOptions((prev) =>
                              prev.map((o, i) => (i === idx ? { ...o, label: e.target.value } : o)),
                            )
                          }
                          className={`flex-1 bg-transparent text-[13px] focus:outline-none ${
                            opt.is_archived ? 'text-[#7A869A] line-through' : 'text-[#172B4D]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => moveOption(idx, -1)}
                          disabled={idx === 0}
                          className="cursor-pointer p-0.5 text-[#5E6C84] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOption(idx, 1)}
                          disabled={idx === options.length - 1}
                          className="cursor-pointer p-0.5 text-[#5E6C84] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        {opt.option_id ? (
                          <button
                            type="button"
                            onClick={() =>
                              setOptions((prev) =>
                                prev.map((o, i) =>
                                  i === idx ? { ...o, is_archived: !o.is_archived } : o,
                                ),
                              )
                            }
                            title={opt.is_archived ? 'Restore option' : 'Archive option'}
                            className="cursor-pointer p-0.5 text-[#5E6C84] hover:text-[#172B4D]"
                          >
                            {opt.is_archived ? (
                              <ArchiveRestore className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="cursor-pointer p-0.5 text-[#DE350B]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-[3px] px-3 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editing ? 'Save changes' : 'Create field'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
