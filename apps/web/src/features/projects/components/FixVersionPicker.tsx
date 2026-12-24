import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Package, X } from 'lucide-react';
import { fetchProjectVersions, setTaskFixVersion } from '@/features/projects/api/versions.api';
import { parseApiError } from '@/shared/utils/api-error';

interface FixVersionPickerProps {
  taskId?: number;
  projectId: number | null | undefined;
  parentTaskId?: number | null;
  value: number | null | undefined;
  versionName?: string | null;
  disabled?: boolean;
  /** Form mode: when omitted `taskId`, selecting updates local form value instead of calling PATCH API. */
  onChange?: (versionId: number | null, versionName: string | null) => void;
  onUpdated?: () => void;
}

/**
 * Jira-style inline Fix Version picker (used in Details panel and Create/Edit forms).
 * Top-level issues only: sub-tasks show the parent's fix version read-only.
 */
export const FixVersionPicker: React.FC<FixVersionPickerProps> = ({
  taskId,
  projectId,
  parentTaskId,
  value,
  versionName,
  disabled = false,
  onChange,
  onUpdated,
}) => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const isSubTask = parentTaskId !== null && parentTaskId !== undefined;

  const { data: versions = [] } = useQuery({
    queryKey: ['project-versions', projectId],
    queryFn: () => fetchProjectVersions(projectId!),
    enabled: Boolean(projectId),
  });

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!projectId) {
    return <span className="text-[12px] text-[#7A869A]">Project tasks only</span>;
  }

  const matched = versions.find((v) => v.version_id === value);
  const displayName = matched?.name ?? versionName ?? null;

  if (isSubTask) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-[3px] bg-[#F4F5F7] px-2 py-0.5 text-[12px] font-medium text-[#5E6C84]"
        title="Sub-tasks inherit fix version from the parent issue"
      >
        <Package className="h-3.5 w-3.5" />
        <span>{displayName ?? 'None (inherited)'}</span>
      </span>
    );
  }

  const filtered = versions.filter(
    (v) =>
      v.status !== 'archived' &&
      v.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const handleSelect = async (nextId: number | null, nextName: string | null) => {
    setErrMsg(null);
    if (onChange || !taskId) {
      onChange?.(nextId, nextName);
      setOpen(false);
      return;
    }
    if ((value ?? null) === nextId) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await setTaskFixVersion(taskId, nextId);
      setOpen(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['project-versions', projectId] }),
        qc.invalidateQueries({ queryKey: ['issues-search'] }),
        qc.invalidateQueries({ queryKey: ['issues-filter-options'] }),
      ]);
      onUpdated?.();
    } catch (err) {
      setErrMsg(parseApiError(err, 'Could not update fix version.').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative inline-block w-full">
      <button
        type="button"
        disabled={disabled || saving}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`inline-flex w-full items-center justify-between gap-1.5 rounded-[3px] px-2 py-1 text-left text-[13px] transition ${
          disabled
            ? 'cursor-default text-[#42526E]'
            : 'cursor-pointer hover:bg-[#EBECF0] text-[#172B4D]'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {displayName ? (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1.5 py-0.5 text-[12px] font-medium text-[color:var(--ac-dark,#0747A6)]">
              <Package className="h-3 w-3 shrink-0" />
              <span className="truncate">{displayName}</span>
            </span>
          ) : (
            <span className="text-[13px] text-[#7A869A]">None</span>
          )}
        </span>
        {!disabled && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" />}
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-64 rounded-[3px] border border-[#DFE1E6] bg-white p-1.5 shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25)]">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search versions…"
            autoFocus
            className="mb-1.5 h-7 w-full rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[12px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
          />
          {errMsg && (
            <p className="mb-1 rounded bg-[#FFEBE6] px-2 py-1 text-[11px] text-[#BF2600]">
              {errMsg}
            </p>
          )}
          <div className="max-h-52 overflow-y-auto">
            {value != null && (
              <button
                type="button"
                onClick={() => void handleSelect(null, null)}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-[3px] px-2 py-1.5 text-left text-[12px] text-[#5E6C84] hover:bg-[#F4F5F7]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear fix version</span>
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="px-2 py-2 text-[12px] text-[#7A869A]">
                No unreleased/released versions
              </div>
            ) : (
              filtered.map((v) => {
                const selected = v.version_id === value;
                return (
                  <button
                    key={v.version_id}
                    type="button"
                    onClick={() => void handleSelect(v.version_id, v.name)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left text-[13px] ${
                      selected
                        ? 'bg-[color:var(--ac-50,#DEEBFF)] font-medium text-[color:var(--ac-dark,#0747A6)]'
                        : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                    }`}
                  >
                    <span className="truncate">{v.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <span className="rounded bg-[#EBECF0] px-1 text-[10px] uppercase text-[#5E6C84]">
                        {v.status}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
