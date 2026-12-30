import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, X, Zap } from 'lucide-react';
import { fetchProjectEpics, updateTaskEpic } from '../api/project-epics.api';
import type { TaskDetailDto } from '../types';
import { EpicChip } from './EpicChip';
import { Spinner } from '@/shared/ui/Loader';

export interface EpicPickerProps {
  taskId: number;
  projectId?: number | null;
  parentTaskId?: number | null;
  epicId?: number | null;
  epicKey?: string | null;
  epicName?: string | null;
  epicColor?: string | null;
  canEdit: boolean;
  disabled?: boolean;
  onUpdated?: (updated: TaskDetailDto) => void;
}

export const EpicPicker: React.FC<EpicPickerProps> = ({
  taskId,
  projectId,
  parentTaskId,
  epicId,
  epicKey,
  epicName,
  epicColor,
  canEdit,
  disabled = false,
  onUpdated,
}) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const isSubtask = parentTaskId != null;
  const editable = Boolean(projectId) && canEdit && !disabled && !isSubtask;

  const { data: epics = [] } = useQuery({
    queryKey: ['project-epics', projectId],
    queryFn: () => fetchProjectEpics(projectId!),
    enabled: Boolean(projectId) && (editable || open),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!projectId) {
    return <span className="text-[13px] text-[#7A869A]">—</span>;
  }

  if (!editable) {
    return epicId && epicName ? (
      <span title={isSubtask ? 'Sub-tasks inherit their epic from the parent task' : undefined}>
        <EpicChip epicKey={epicKey} name={epicName} color={epicColor} compact />
      </span>
    ) : (
      <span className="text-[13px] text-[#7A869A]">None</span>
    );
  }

  const handleSelect = async (nextEpicId: number | null) => {
    if (nextEpicId === (epicId ?? null)) {
      setOpen(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateTaskEpic(taskId, nextEpicId);
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['task-detail', taskId] }),
        queryClient.invalidateQueries({ queryKey: ['project-epics', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['my-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['project'] }),
      ]);
      onUpdated?.(updated);
    } catch (err: any) {
      setError(err?.detail || err?.message || 'Could not update epic');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        disabled={saving}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Change epic"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] px-1.5 py-0.5 transition-colors hover:bg-[rgba(9,30,66,0.08)] disabled:opacity-60"
      >
        {epicId && epicName ? (
          <EpicChip epicKey={epicKey} name={epicName} color={epicColor} compact />
        ) : (
          <span className="inline-flex items-center gap-1 text-[13px] text-[#7A869A]">
            <Zap className="h-3.5 w-3.5" /> Add epic
          </span>
        )}
        {saving ? (
          <Spinner className="h-3.5 w-3.5 text-[#5E6C84]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#5E6C84]" />
        )}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Project epics"
          className="absolute left-0 top-full z-50 mt-1 max-h-60 min-w-[220px] overflow-y-auto rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]"
        >
          {epicId != null && (
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className="flex w-full cursor-pointer items-center gap-2 border-b border-[#DFE1E6] px-2.5 py-1.5 text-left text-[12.5px] text-[#5E6C84] hover:bg-[#F4F5F7]"
            >
              <X className="h-3.5 w-3.5" /> None (Clear epic)
            </button>
          )}
          {epics.length === 0 ? (
            <div className="px-3 py-2 text-[12px] text-[#7A869A]">No epics in this project yet</div>
          ) : (
            epics.map((ep) => {
              const selected = ep.epic_id === epicId;
              return (
                <button
                  key={ep.epic_id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => handleSelect(ep.epic_id)}
                  className={`flex w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-[13px] ${
                    selected ? 'bg-[#E9F2FF] font-semibold text-[#0052CC]' : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <span
                    style={{ backgroundColor: ep.color }}
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                  />
                  <span className="shrink-0 font-mono text-[11px] text-[#5E6C84]">{ep.epic_key}</span>
                  <span className="min-w-0 flex-1 truncate">{ep.name}</span>
                </button>
              );
            })
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1 text-[11px] text-[#BF2600]">
          {error}
        </p>
      )}
    </div>
  );
};
