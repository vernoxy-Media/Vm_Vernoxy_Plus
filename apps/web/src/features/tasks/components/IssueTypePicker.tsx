import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { updateTaskIssueType } from '../api/task-issue-type.api';
import type { TaskDetailDto } from '../types';
import { IssueTypeIcon } from './IssueTypeIcon';
import { getIssueTypeMeta } from '../utils/issue-type';
import { Spinner } from '@/shared/ui/Loader';

export interface IssueTypePickerProps {
  taskId: number;
  parentTaskId?: number | null;
  issueTypeId?: number | null;
  issueTypeCode?: string | null;
  issueTypeLabel?: string | null;
  canEdit: boolean;
  disabled?: boolean;
  onUpdated?: (updated: TaskDetailDto) => void;
}

export const IssueTypePicker: React.FC<IssueTypePickerProps> = ({
  taskId,
  parentTaskId,
  issueTypeId,
  issueTypeCode,
  issueTypeLabel,
  canEdit,
  disabled = false,
  onUpdated,
}) => {
  const queryClient = useQueryClient();
  const { data: options = [] } = useLookupsQuery('issue_type');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const isSubtask = parentTaskId != null || issueTypeCode?.toLowerCase() === 'subtask';
  const editable = canEdit && !disabled && !isSubtask;
  const meta = getIssueTypeMeta({ code: issueTypeCode, label: issueTypeLabel, parentTaskId });

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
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

  if (!editable || options.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5" title={isSubtask ? 'Sub-tasks derive issue type automatically' : meta.label}>
        <IssueTypeIcon code={meta.code} label={meta.label} parentTaskId={parentTaskId} showLabel />
      </span>
    );
  }

  const handleSelect = async (nextId: number) => {
    if (nextId === issueTypeId || (meta.code === 'task' && !issueTypeId && options.find((o) => o.id === nextId)?.code === 'task')) {
      setOpen(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateTaskIssueType(taskId, nextId);
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['task-detail', taskId] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['my-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['project'] }),
      ]);
      onUpdated?.(updated);
    } catch (err: any) {
      setError(err?.detail || err?.message || 'Could not update issue type');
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
        aria-label="Change issue type"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] px-1.5 py-0.5 transition-colors hover:bg-[rgba(9,30,66,0.08)] disabled:opacity-60"
      >
        <IssueTypeIcon code={meta.code} label={meta.label} parentTaskId={parentTaskId} showLabel />
        {saving ? (
          <Spinner className="h-3.5 w-3.5 text-[#5E6C84]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#5E6C84]" />
        )}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Issue type options"
          className="absolute left-0 top-full z-50 mt-1 min-w-[160px] rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]"
        >
          {options.map((opt) => {
            const selected = opt.code === meta.code;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => handleSelect(opt.id)}
                className={`flex w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-[13px] ${
                  selected ? 'bg-[#E9F2FF] font-semibold text-[#0052CC]' : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                }`}
              >
                <IssueTypeIcon code={opt.code} label={opt.label} showLabel />
              </button>
            );
          })}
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
