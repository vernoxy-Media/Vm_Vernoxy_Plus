import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import type { TaskBoardQueryDto } from '../types';
import { fetchVisibleLabelOptions } from '../api/task-labels.api';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { FilterButton } from '@/shared/ui/FilterButton';
import { ISSUE_TYPE_FILTER_OPTIONS } from '../utils/issue-type';

export interface TaskFiltersBarProps {
  filters: TaskBoardQueryDto;
  onChange: (filters: TaskBoardQueryDto) => void;
  taskTypeOptions?: { id: number; label: string }[];
  /** Admin: filter by Employee (BFD 2.2). */
  assigneeOptions?: { emp_id: number; name: string }[];
  /** Employee Tasks screen: filter by Source (BFD 3.2). */
  showSource?: boolean;
}

const DEFAULT_STAGES = [
  { code: 'assigned', label: 'To Do' },
  { code: 'in_progress', label: 'In Progress' },
  { code: 'hold', label: 'On Hold' },
  { code: 'requested', label: 'In Review' },
  { code: 'completed', label: 'Done' },
];
const DEFAULT_PRIORITIES = [
  { code: 'critical', label: 'Highest' },
  { code: 'high', label: 'High' },
  { code: 'medium', label: 'Medium' },
  { code: 'low', label: 'Low' },
];
const DEFAULT_SOURCES = [
  { code: 'personal', label: 'Personal Task' },
  { code: 'project', label: 'Project Task' },
  { code: 'quick', label: 'Task created by an employee' },
];

/**
 * Search and filters, Jira style: compact filter buttons (Type, Status, Priority, Label...) that turn
 * blue with "Field: Value" when set. Stage, Priority, Task Type and Source options come from master data.
 */
export const TaskFiltersBar: React.FC<TaskFiltersBarProps> = ({
  filters,
  onChange,
  taskTypeOptions = [],
  assigneeOptions = [],
  showSource = false,
}) => {
  // Master data wins; the built-in list only fills in while master data has no rows, so a filter is never empty.
  const { data: stageRows = [] } = useLookupsQuery('task_stage');
  const { data: priorityRows = [] } = useLookupsQuery('task_priority');
  const { data: sourceRows = [] } = useLookupsQuery('task_source');
  const { data: labelOptions = [] } = useQuery({
    queryKey: ['task-label-options'],
    queryFn: fetchVisibleLabelOptions,
    staleTime: 60_000,
  });
  const stages = stageRows.length ? stageRows : DEFAULT_STAGES;
  const priorities = priorityRows.length ? priorityRows : DEFAULT_PRIORITIES;
  const sources = sourceRows.length ? sourceRows : DEFAULT_SOURCES;

  const hasActiveFilters = Boolean(
    filters.search || filters.priority || filters.task_type_id || filters.issue_type || filters.assignee_id || filters.stage || filters.source || filters.label,
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E6C84]" />
        <input
          type="text"
          placeholder="Search by key or summary"
          aria-label="Search tasks"
          value={filters.search || ''}
          onChange={(e) => onChange({ ...filters, search: e.target.value || undefined })}
          className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] pl-7 pr-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] hover:bg-[#EBECF0] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
        />
      </div>

      {assigneeOptions.length > 0 && (
        <FilterButton
          label="Assignee"
          value={filters.assignee_id ? String(filters.assignee_id) : ''}
          onChange={(v) => onChange({ ...filters, assignee_id: v ? parseInt(v, 10) : undefined })}
          options={assigneeOptions.map((a) => ({ value: String(a.emp_id), label: a.name }))}
          searchPlaceholder="Search people…"
        />
      )}

      <FilterButton
        label="Type"
        value={filters.issue_type || ''}
        onChange={(v) => onChange({ ...filters, issue_type: (v || undefined) as TaskBoardQueryDto['issue_type'] })}
        options={ISSUE_TYPE_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
      />

      <FilterButton
        label="Status"
        value={filters.stage || ''}
        onChange={(v) => onChange({ ...filters, stage: (v || undefined) as TaskBoardQueryDto['stage'] })}
        options={stages.map((s) => ({ value: s.code, label: s.label }))}
      />

      <FilterButton
        label="Priority"
        value={filters.priority || ''}
        onChange={(v) => onChange({ ...filters, priority: (v || undefined) as TaskBoardQueryDto['priority'] })}
        options={priorities.map((p) => ({ value: p.code, label: p.label }))}
      />

      {(labelOptions.length > 0 || filters.label) && (
        <FilterButton
          label="Label"
          value={filters.label || ''}
          onChange={(v) => onChange({ ...filters, label: v || undefined })}
          options={[
            ...(filters.label && !labelOptions.includes(filters.label) ? [filters.label] : []),
            ...labelOptions,
          ].map((name) => ({ value: name, label: name }))}
        />
      )}

      {taskTypeOptions.length > 0 && (
        <FilterButton
          label="Work type"
          value={filters.task_type_id ? String(filters.task_type_id) : ''}
          onChange={(v) => onChange({ ...filters, task_type_id: v ? parseInt(v, 10) : undefined })}
          options={taskTypeOptions.map((o) => ({ value: String(o.id), label: o.label }))}
        />
      )}

      {showSource && (
        <FilterButton
          label="Source"
          value={filters.source || ''}
          onChange={(v) => onChange({ ...filters, source: (v || undefined) as TaskBoardQueryDto['source'] })}
          options={sources.map((s) => ({ value: s.code, label: s.label }))}
        />
      )}

      {hasActiveFilters && (
        <button
          type="button"
          onClick={() => onChange({})}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
        >
          <X className="h-3.5 w-3.5" /> Clear filters
        </button>
      )}
    </div>
  );
};
