import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import {
  createProjectLabel,
  deleteProjectLabel,
  updateProjectLabel,
  type TaskLabel,
} from '../api/task-labels.api';
import { Spinner } from '@/shared/ui/Loader';

export const JIRA_LABEL_PALETTE = [
  '#0052CC',
  '#00875A',
  '#FF991F',
  '#DE350B',
  '#6554C0',
  '#00B8D9',
  '#42526E',
  '#974F0C',
] as const;

export const TaskLabelChips: React.FC<{
  labels?: TaskLabel[];
  max?: number;
  onRemove?: (labelId: number) => void;
  disabled?: boolean;
}> = ({ labels = [], max, onRemove, disabled = false }) => {
  if (!labels.length) return null;
  const visible = max ? labels.slice(0, max) : labels;
  const extra = max && labels.length > max ? labels.length - max : 0;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((l) => (
        <span
          key={l.label_id}
          title={l.description || l.name}
          style={{
            backgroundColor: `${l.color}18`,
            color: l.color,
            borderColor: `${l.color}40`,
          }}
          className="inline-flex max-w-[140px] items-center gap-1 rounded-[3px] border px-1.5 py-px text-[11px] font-semibold leading-4"
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: l.color }}
          />
          <span className="truncate">{l.name}</span>
          {onRemove && !disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(l.label_id);
              }}
              aria-label={`Remove label ${l.name}`}
              className="ml-0.5 cursor-pointer rounded hover:bg-black/10"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {extra > 0 && (
        <span className="inline-flex items-center rounded-[3px] bg-[#DFE1E6] px-1.5 py-px text-[11px] font-semibold text-[#42526E]">
          +{extra}
        </span>
      )}
    </div>
  );
};

export interface TaskLabelPickerProps {
  labels: TaskLabel[];
  availableLabels: TaskLabel[];
  canEdit: boolean;
  canManageLabels: boolean;
  onAttach: (labelId: number) => Promise<void>;
  onDetach: (labelId: number) => Promise<void>;
  onCreateProjectLabel?: (payload: { name: string; color: string }) => Promise<TaskLabel>;
}

export const TaskLabelPicker: React.FC<TaskLabelPickerProps> = ({
  labels,
  availableLabels,
  canEdit,
  canManageLabels,
  onAttach,
  onDetach,
  onCreateProjectLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<number | 'create' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const attachedSet = useMemo(() => new Set(labels.map((l) => l.label_id)), [labels]);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => availableLabels.filter((l) => !q || l.name.toLowerCase().includes(q)),
    [availableLabels, q],
  );
  const exactExists = availableLabels.some((l) => l.name.trim().toLowerCase() === q);

  const toggle = async (labelId: number) => {
    setBusyId(labelId);
    setErr(null);
    try {
      if (attachedSet.has(labelId)) await onDetach(labelId);
      else await onAttach(labelId);
    } catch (e) {
      const x = e as { detail?: string; message?: string } | null;
      setErr(x?.detail || x?.message || 'Could not update label');
    } finally {
      setBusyId(null);
    }
  };

  const quickCreate = async () => {
    if (!onCreateProjectLabel || !query.trim() || exactExists) return;
    setBusyId('create');
    setErr(null);
    try {
      const created = await onCreateProjectLabel({
        name: query.trim().slice(0, 40),
        color: JIRA_LABEL_PALETTE[availableLabels.length % JIRA_LABEL_PALETTE.length],
      });
      await onAttach(created.label_id);
      setQuery('');
    } catch (e) {
      const x = e as { detail?: string; message?: string } | null;
      setErr(x?.detail || x?.message || 'Could not create label');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={wrapRef} className="relative space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <TaskLabelChips
          labels={labels}
          onRemove={canEdit ? (id) => toggle(id) : undefined}
          disabled={busyId !== null}
        />
        {!labels.length && !canEdit && <span className="text-[#7A869A]">None</span>}
        {canEdit && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-2 text-[12px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
          >
            <Plus className="h-3 w-3" /> {labels.length ? 'Edit' : 'Add label'}
          </button>
        )}
      </div>

      {err && (
        <p role="alert" className="text-[12px] text-[#BF2600]">
          {err}
        </p>
      )}

      {open && canEdit && (
        <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-[3px] border border-[#DFE1E6] bg-white p-2 shadow-lg">
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or select label…"
            className="mb-2 h-8 w-full rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
          />

          <ul className="max-h-48 space-y-0.5 overflow-y-auto">
            {filtered.length === 0 && (!canManageLabels || !query.trim()) && (
              <li className="px-2 py-2 text-center text-[12px] text-[#7A869A]">
                No matching project labels
              </li>
            )}
            {filtered.map((l) => {
              const checked = attachedSet.has(l.label_id);
              return (
                <li key={l.label_id}>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => toggle(l.label_id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7] disabled:opacity-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: l.color }}
                      />
                      <span className="truncate">{l.name}</span>
                    </span>
                    {checked && <Check className="h-3.5 w-3.5 shrink-0 text-[#0052CC]" />}
                  </button>
                </li>
              );
            })}
          </ul>

          {canManageLabels && onCreateProjectLabel && query.trim().length > 0 && !exactExists && (
            <button
              type="button"
              disabled={busyId !== null}
              onClick={quickCreate}
              className="mt-1.5 flex w-full cursor-pointer items-center gap-1.5 border-t border-[#DFE1E6] px-2 pt-2 text-left text-[12px] font-medium text-[#0052CC] hover:underline"
            >
              {busyId === 'create' ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Create label &ldquo;{query.trim().slice(0, 40)}&rdquo;
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export interface ManageProjectLabelsModalProps {
  projectId: number;
  labels: TaskLabel[];
  isOpen: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

export const ManageProjectLabelsModal: React.FC<ManageProjectLabelsModalProps> = ({
  projectId,
  labels,
  isOpen,
  onClose,
  onChanged,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(JIRA_LABEL_PALETTE[0]);
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string>(JIRA_LABEL_PALETTE[0]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await createProjectLabel(projectId, {
        name: name.trim(),
        color,
        description: description.trim() || null,
      });
      setName('');
      setDescription('');
      await onChanged();
    } catch (error) {
      const ex = error as { detail?: string; message?: string } | null;
      setErr(ex?.detail || ex?.message || 'Failed to create label');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (labelId: number) => {
    if (!editName.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await updateProjectLabel(projectId, labelId, {
        name: editName.trim(),
        color: editColor,
      });
      setEditingId(null);
      await onChanged();
    } catch (error) {
      const ex = error as { detail?: string; message?: string } | null;
      setErr(ex?.detail || ex?.message || 'Failed to update label');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (labelId: number) => {
    setBusy(true);
    setErr(null);
    try {
      await deleteProjectLabel(projectId, labelId);
      setConfirmDeleteId(null);
      await onChanged();
    } catch (error) {
      const ex = error as { detail?: string; message?: string } | null;
      setErr(ex?.detail || ex?.message || 'Failed to delete label');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage project labels"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[3px] border border-[#DFE1E6] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#0052CC]" />
            <h3 className="text-[16px] font-semibold text-[#172B4D]">Manage project labels</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#F4F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <form onSubmit={handleCreate} className="space-y-3 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3">
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New label name (e.g. Backend, Urgent)"
                className="h-8 flex-1 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] bg-[#0052CC] px-3 text-[13px] font-medium text-white hover:bg-[#0065FF] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add label
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" role="group" aria-label="Label color">
                {JIRA_LABEL_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`Color ${c}`}
                    aria-pressed={color === c}
                    style={{ backgroundColor: c }}
                    className={`h-5 w-5 cursor-pointer rounded-full transition ${
                      color === c ? 'ring-2 ring-[#172B4D] ring-offset-1' : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
              <input
                type="text"
                maxLength={200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional short description"
                className="h-7 flex-1 min-w-[160px] rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[12px] text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
              />
            </div>
          </form>

          {err && (
            <p role="alert" className="text-[12px] text-[#BF2600]">
              {err}
            </p>
          )}

          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {labels.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[#7A869A]">
                No labels created in this project yet.
              </p>
            ) : (
              labels.map((l) => (
                <div
                  key={l.label_id}
                  className="flex items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] px-3 py-2"
                >
                  {editingId === l.label_id ? (
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-7 flex-1 min-w-[120px] rounded-[3px] border border-[#4C9AFF] px-2 text-[13px]"
                      />
                      <div className="flex items-center gap-1">
                        {JIRA_LABEL_PALETTE.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditColor(c)}
                            style={{ backgroundColor: c }}
                            className={`h-4 w-4 cursor-pointer rounded-full ${
                              editColor === c ? 'ring-2 ring-[#172B4D] ring-offset-1' : ''
                            }`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={busy || !editName.trim()}
                        onClick={() => handleSaveEdit(l.label_id)}
                        className="h-7 cursor-pointer rounded-[3px] bg-[#0052CC] px-2.5 text-[12px] font-medium text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="h-7 cursor-pointer rounded-[3px] px-2 text-[12px] text-[#42526E] hover:bg-[#F4F5F7]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <TaskLabelChips labels={[l]} />
                        {l.description && (
                          <p className="mt-0.5 truncate text-[11px] text-[#5E6C84]">{l.description}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(l.label_id);
                            setEditName(l.name);
                            setEditColor(l.color);
                          }}
                          aria-label={`Edit ${l.name}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#F4F5F7] hover:text-[#172B4D]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === l.label_id ? (
                          <span className="inline-flex items-center gap-1 rounded-[3px] bg-[#FFEBE6] px-2 py-0.5 text-[11px] text-[#BF2600]">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(l.label_id)}
                              className="cursor-pointer font-semibold underline"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer text-[#42526E]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(l.label_id)}
                            aria-label={`Delete ${l.name}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
