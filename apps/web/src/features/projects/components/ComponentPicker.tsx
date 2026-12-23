import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Layers, X } from 'lucide-react';
import {
  fetchProjectComponents,
  setTaskComponents,
  type TaskComponentRef,
} from '@/features/projects/api/components.api';
import { resolveComponentDefaultAssigneeFromList } from '@/features/projects/utils/component-rules';
import { parseApiError } from '@/shared/utils/api-error';

interface ComponentPickerProps {
  taskId?: number;
  projectId: number | null | undefined;
  projectManagerId?: number | null;
  valueIds?: number[];
  selectedItems?: TaskComponentRef[];
  disabled?: boolean;
  /** Form mode: called with selected component IDs and resolved default assignee (if any). */
  onChange?: (
    componentIds: number[],
    resolvedDefaultAssigneeId: number | null,
  ) => void;
  onUpdated?: () => void;
}

/**
 * Jira-style multi-select Component picker for Create/Edit forms and Issue Details.
 * Works on both top-level issues and sub-tasks.
 */
export const ComponentPicker: React.FC<ComponentPickerProps> = ({
  taskId,
  projectId,
  projectManagerId,
  valueIds,
  selectedItems,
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

  const { data: components = [] } = useQuery({
    queryKey: ['project-components', projectId],
    queryFn: () => fetchProjectComponents(projectId!),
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

  const activeIds =
    valueIds !== undefined
      ? valueIds
      : (selectedItems ?? []).map((c) => c.component_id);
  const activeSet = new Set(activeIds);

  const compMap = new Map(components.map((c) => [c.component_id, c.name]));
  const selectedNameMap = new Map(
    (selectedItems ?? []).map((c) => [c.component_id, c.name]),
  );
  const chips: TaskComponentRef[] = activeIds.map((id) => ({
    component_id: id,
    name: compMap.get(id) ?? selectedNameMap.get(id) ?? `#${id}`,
  }));

  const filtered = components.filter((c) =>
    c.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const applySelection = async (nextIds: number[]) => {
    setErrMsg(null);
    if (onChange || !taskId) {
      const defEmpId = resolveComponentDefaultAssigneeFromList(
        nextIds,
        components,
        projectManagerId,
      );
      onChange?.(nextIds, defEmpId);
      return;
    }
    setSaving(true);
    try {
      await setTaskComponents(taskId, nextIds);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['project-components', projectId] }),
        qc.invalidateQueries({ queryKey: ['issues-search'] }),
        qc.invalidateQueries({ queryKey: ['issues-filter-options'] }),
      ]);
      onUpdated?.();
    } catch (err) {
      setErrMsg(parseApiError(err, 'Could not update components.').message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = (componentId: number) => {
    const next = activeSet.has(componentId)
      ? activeIds.filter((id) => id !== componentId)
      : [...activeIds, componentId];
    void applySelection(next);
  };

  return (
    <div ref={wrapRef} className="relative inline-block w-full">
      <button
        type="button"
        disabled={disabled || saving}
        onClick={() => !disabled && setOpen((v) => !v)}
        data-testid="component-picker-trigger"
        className={`flex min-h-[32px] w-full items-center justify-between gap-1.5 rounded-[3px] px-2 py-1 text-left text-[13px] transition ${
          disabled
            ? 'cursor-default text-[#42526E]'
            : 'cursor-pointer hover:bg-[#EBECF0] text-[#172B4D]'
        }`}
      >
        <div className="flex flex-1 flex-wrap items-center gap-1">
          {chips.length > 0 ? (
            chips.map((c) => (
              <span
                key={c.component_id}
                className="inline-flex items-center gap-1 rounded-[3px] bg-[#EAE6FF] px-1.5 py-0.5 text-[11px] font-medium text-[#403294]"
              >
                <Layers className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[140px]">{c.name}</span>
              </span>
            ))
          ) : (
            <span className="text-[13px] text-[#7A869A]">None</span>
          )}
        </div>
        {!disabled && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" />}
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-72 rounded-[3px] border border-[#DFE1E6] bg-white p-1.5 shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25)]">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search components…"
            autoFocus
            className="mb-1.5 h-7 w-full rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[12px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
          />
          {errMsg && (
            <p className="mb-1 rounded bg-[#FFEBE6] px-2 py-1 text-[11px] text-[#BF2600]">
              {errMsg}
            </p>
          )}
          <div className="max-h-52 overflow-y-auto">
            {activeIds.length > 0 && (
              <button
                type="button"
                onClick={() => void applySelection([])}
                className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-[12px] text-[#5E6C84] hover:bg-[#F4F5F7]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear all components</span>
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="px-2 py-3 text-center text-[12px] text-[#7A869A]">
                {components.length === 0
                  ? 'No components configured for this project.'
                  : 'No matching components'}
              </div>
            ) : (
              filtered.map((c) => {
                const isSelected = activeSet.has(c.component_id);
                return (
                  <button
                    key={c.component_id}
                    type="button"
                    onClick={() => toggle(c.component_id)}
                    data-testid={`component-option-${c.component_id}`}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left text-[13px] transition ${
                      isSelected
                        ? 'bg-[#EAE6FF]/60 font-medium text-[#403294]'
                        : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" />
                        <span className="truncate">{c.name}</span>
                      </div>
                      {c.default_assignee !== 'none' && (
                        <div className="ml-5 text-[11px] text-[#5E6C84]">
                          Default:{' '}
                          {c.default_assignee === 'component_lead'
                            ? c.lead_name
                              ? `Lead (${c.lead_name})`
                              : 'Component lead'
                            : 'Project lead'}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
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
