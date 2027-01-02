import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUp,
  Equal,
  Clock,
  Eye,
  GitBranch,
  Lock,
  PauseCircle,
  Play,
  RotateCcw,
  Send,
  UserCheck,
  Check,
  X,
  AlertTriangle,
} from 'lucide-react';
import { AvatarStack } from './AvatarStack';
import type { TaskBoardCardDto, TaskBoardResultDto, TaskDetailDto, TaskPriority, TaskStage } from '../types';
import { Avatar } from '@/shared/ui/Avatar';
import { formatMinutesToHuman } from './DurationField';
import { StageDecisionDialog } from './StageDecisionDialog';
import { HoldReasonModal } from './HoldReasonModal';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { IN_QA, STAGE_LOZENGE, STAGE_NAME } from '../utils/stage-labels';
import { formatBlockerWarning } from '../utils/task-links';
import { useTaskLabels } from '../hooks/use-task-labels';
import type { TaskLabel } from '../api/task-labels.api';
import { customFetch } from '@vernoxy-pulse/api-client';
import { IssueTypeIcon } from './IssueTypeIcon';
import { EpicChip } from './EpicChip';
import { BlockedBadge } from './BlockedBadge';
import { StoryPointsBadge } from './StoryPointsBadge';
import { TaskLabelChips } from './TaskLabels';
import { BulkActionBar } from './BulkActionBar';
import { BulkEditModal } from './BulkEditModal';
import {
  applyRangeSelection,
  MAX_BULK_SELECTION,
  toggleGroupSelection,
} from '../utils/bulk-selection';

/** Moves the employee can make from the Stage dropdown (Task BFD 3.3). */
const EMPLOYEE_MOVES: Partial<Record<TaskStage, TaskStage[]>> = {
  assigned: ['in_progress', 'hold'],
  in_progress: ['hold', 'requested'],
  hold: ['assigned', 'in_progress'],
};

export interface TaskListViewProps {
  board: TaskBoardResultDto;
  isAdmin: boolean;
  onCardClick: (taskId: number) => void;
  onMoveStage: (taskId: number, targetStage: TaskStage, note?: string, holdReason?: string) => void;
  /** The Start button: starts the timer, which also moves the task to In Progress. */
  onStartWork?: (taskId: number) => void;
  onBulkCompleted?: () => void;
}

const STAGE_LABELS: Record<TaskStage | 'in_qa', { label: string; badge: string }> = {
  in_qa: { label: IN_QA.name, badge: IN_QA.lozenge },
  assigned: { label: STAGE_NAME.assigned, badge: STAGE_LOZENGE.assigned },
  in_progress: { label: STAGE_NAME.in_progress, badge: STAGE_LOZENGE.in_progress },
  hold: { label: STAGE_NAME.hold, badge: STAGE_LOZENGE.hold },
  requested: { label: STAGE_NAME.requested, badge: STAGE_LOZENGE.requested },
  completed: { label: STAGE_NAME.completed, badge: STAGE_LOZENGE.completed },
};

const PRIORITY_VIEW: Record<TaskPriority, { label: string; icon: React.ElementType; color: string }> = {
  critical: { label: 'Highest', icon: ChevronsUp, color: 'text-[#CD1317]' },
  high: { label: 'High', icon: ChevronUp, color: 'text-[#E9494A]' },
  medium: { label: 'Medium', icon: Equal, color: 'text-[#E97F33]' },
  low: { label: 'Low', icon: ChevronDown, color: 'text-[#2D8738]' },
};

export const TaskListView: React.FC<TaskListViewProps> = ({
  board,
  isAdmin,
  onCardClick,
  onMoveStage,
  onStartWork,
  onBulkCompleted,
}) => {
  const queryClient = useQueryClient();
  const { data: sourceLookups = [] } = useLookupsQuery('task_source');
  const { data: stageLookups = [] } = useLookupsQuery('task_stage');
  const { priorityLabel } = useTaskLabels();
  const sourceLabel = (code?: string | null) => sourceLookups.find((l) => l.code === code)?.label || code || '-';
  // Master data names the stages (Settings > Tasks > Task Stages); the built-in name only fills in when it has no row
  const stageLabel = (code: string) => stageLookups.find((l) => l.code === code)?.label || STAGE_LABELS[code as TaskStage]?.label || code;
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});
  const [subtasksMap, setSubtasksMap] = useState<Record<number, TaskDetailDto[]>>({});
  const [loadingSubtasks, setLoadingSubtasks] = useState<Record<number, boolean>>({});
  const [rejectDialogTarget, setRejectDialogTarget] = useState<{ taskId: number; parentTaskId?: number } | null>(null);
  const [holdModalTarget, setHoldModalTarget] = useState<{ taskId: number; title: string; parentTaskId?: number } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lastAnchorId, setLastAnchorId] = useState<number | null>(null);
  const [bulkModalMode, setBulkModalMode] = useState<'update' | 'delete' | null>(null);
  const [bulkModalTaskIds, setBulkModalTaskIds] = useState<number[]>([]);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const allTasks: TaskBoardCardDto[] = [
    ...(board.columns.assigned || []),
    ...(board.columns.in_progress || []),
    ...(board.columns.hold || []),
    ...(board.columns.requested || []),
    ...(board.columns.completed || []),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const orderedTaskIds = useMemo(() => allTasks.map((t) => t.task_id), [allTasks]);
  const visibleSelectedIds = useMemo(
    () => orderedTaskIds.filter((id) => selectedIds.has(id)),
    [orderedTaskIds, selectedIds],
  );
  const allVisibleSelected =
    orderedTaskIds.length > 0 && orderedTaskIds.slice(0, MAX_BULK_SELECTION).every((id) => selectedIds.has(id));

  const handleToggleAll = () => {
    const res = toggleGroupSelection(orderedTaskIds, selectedIds, MAX_BULK_SELECTION);
    setSelectedIds(res.next);
    if (res.truncatedToLimit) {
      setBulkNotice(`Selection capped at ${MAX_BULK_SELECTION} tasks per batch.`);
    } else {
      setBulkNotice(null);
    }
  };

  const handleRowSelectClick = (taskId: number, e: React.MouseEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const res = applyRangeSelection(
      orderedTaskIds,
      selectedIds,
      lastAnchorId,
      taskId,
      e.shiftKey,
      MAX_BULK_SELECTION,
    );
    setSelectedIds(res.next);
    setLastAnchorId(res.anchor);
    if (res.truncatedToLimit) {
      setBulkNotice(`Selection capped at ${MAX_BULK_SELECTION} tasks per batch.`);
    } else {
      setBulkNotice(null);
    }
  };

  const refreshSubtasks = async (taskId: number) => {
    try {
      const endpoint = isAdmin ? `/api/v1/admin/tasks/${taskId}/subtasks` : `/api/v1/my-tasks/${taskId}/subtasks`;
      const res = await customFetch<any>(endpoint);
      const list = Array.isArray(res) ? res : res?.data || [];
      setSubtasksMap((prev) => ({ ...prev, [taskId]: list }));
    } catch (err) {
      console.error('Failed to load subtasks', err);
    }
  };

  const toggleExpand = async (taskId: number) => {
    const isCurrentlyExpanded = !!expandedRows[taskId];
    setExpandedRows((prev) => ({ ...prev, [taskId]: !isCurrentlyExpanded }));

    // If expanding and subtasks not loaded yet, fetch them
    if (!isCurrentlyExpanded && !subtasksMap[taskId]) {
      setLoadingSubtasks((prev) => ({ ...prev, [taskId]: true }));
      try {
        await refreshSubtasks(taskId);
      } finally {
        setLoadingSubtasks((prev) => ({ ...prev, [taskId]: false }));
      }
    }
  };

  const handleMoveSubtask = async (
    parentTaskId: number,
    subTaskId: number,
    targetStage: TaskStage,
    note?: string,
    holdReason?: string,
  ) => {
    // Optimistic UI update
    setSubtasksMap((prev) => {
      const list = prev[parentTaskId] || [];
      return {
        ...prev,
        [parentTaskId]: list.map((st) => (st.task_id === subTaskId ? { ...st, stage: targetStage } : st)),
      };
    });

    onMoveStage(subTaskId, targetStage, note, holdReason);

    // Refresh after a slight delay to allow backend to persist and cascade
    setTimeout(() => {
      refreshSubtasks(parentTaskId);
    }, 600);
  };

  const handleHoldPrompt = (taskId: number, title?: string, parentTaskId?: number) => {
    const taskTitle = title || allTasks.find((t) => t.task_id === taskId)?.title || `Task #${taskId}`;
    setHoldModalTarget({ taskId, title: taskTitle, parentTaskId });
  };

  const handleRejectPrompt = (taskId: number, parentTaskId?: number) => {
    setRejectDialogTarget({ taskId, parentTaskId });
  };

  const activeHoldTitle = holdModalTarget?.title || '';

  return (
    <div className="overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white">
      {bulkNotice && (
        <div role="status" className="border-b border-[#DFE1E6] bg-[#FFFAE6] px-3 py-1.5 text-[12px] text-[#172B4D]">
          {bulkNotice}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#DFE1E6] bg-white text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]">
              <th className="w-9 py-2 pl-3 pr-1 text-center">
                <input
                  type="checkbox"
                  aria-label="Select all visible tasks"
                  checked={allVisibleSelected}
                  onChange={handleToggleAll}
                  className="h-3.5 w-3.5 cursor-pointer rounded-[2px] border-[#DFE1E6] accent-[#0052CC]"
                />
              </th>
              <th className="py-2 px-2 w-8 text-center"></th>
              <th className="py-2 px-3">Task ID</th>
              <th className="py-2 px-3 min-w-[200px]">Task Name</th>
              {isAdmin && <th className="py-2 px-3 min-w-[150px]">Assigned To</th>}
              <th className="py-2 px-3">Task Type</th>
              <th className="py-2 px-3">Priority</th>
              <th className="py-2 px-3">Allocated Time</th>
              {!isAdmin && <th className="py-2 px-3">Source</th>}
              <th className="py-2 px-3">Stage</th>
              <th className="py-2 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DFE1E6] text-[#172B4D]">
            {allTasks.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-slate-400">
                  No tasks found matching your filters.
                </td>
              </tr>
            ) : (
              allTasks.map((task) => {
                const stageConfig = STAGE_LABELS[task.stage as TaskStage] || STAGE_LABELS.assigned;
                const isExpanded = !!expandedRows[task.task_id];
                const isCompleted = task.stage === 'completed';

                return (
                  <React.Fragment key={task.task_id}>
                    <tr className={`group transition-colors hover:bg-[#F4F5F7] ${selectedIds.has(task.task_id) ? 'bg-[#DEEBFF]/40' : ''}`}>
                      {/* Bulk checkbox */}
                      <td className="py-3 pl-3 pr-1 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select ${task.task_code}`}
                          checked={selectedIds.has(task.task_id)}
                          onClick={(e) => handleRowSelectClick(task.task_id, e)}
                          onChange={() => {}}
                          className="h-3.5 w-3.5 cursor-pointer rounded-[2px] border-[#DFE1E6] accent-[#0052CC]"
                        />
                      </td>
                      {/* Expand / Collapse Chevron */}
                      <td className="py-3 px-2 text-center">
                        {task.has_sub_tasks ? (
                          <button
                            type="button"
                            onClick={() => toggleExpand(task.task_id)}
                            className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                            title={isExpanded ? 'Collapse subtasks' : 'Expand subtasks'}
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-blue-600" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        ) : null}
                      </td>

                      {/* Task ID */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <IssueTypeIcon
                            code={task.issue_type_code}
                            label={task.issue_type_label}
                            parentTaskId={task.parent_task_id}
                          />
                          <button
                            type="button"
                            onClick={() => onCardClick(task.task_id)}
                            className={`cursor-pointer text-[13px] font-medium hover:underline ${isCompleted ? 'text-[#7A869A] line-through' : 'text-[color:var(--ac-main,#0052CC)]'}`}
                          >
                            {task.task_code}
                          </button>
                        </div>
                      </td>

                      {/* Task Name */}
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onCardClick(task.task_id)}
                            className="line-clamp-1 cursor-pointer text-left text-[14px] text-[#172B4D] hover:text-[color:var(--ac-main,#0052CC)] hover:underline"
                          >
                            {task.title}
                          </button>
                          <BlockedBadge
                            isBlocked={(task as { is_blocked?: boolean }).is_blocked}
                            blockedByCodes={(task as { blocked_by_codes?: string[] }).blocked_by_codes}
                          />
                          <StoryPointsBadge points={(task as { story_points?: number | null }).story_points} />
                          {task.has_sub_tasks && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 border border-sky-200 whitespace-nowrap">
                              <GitBranch className="w-2.5 h-2.5" />
                              {task.sub_tasks_count || 0}
                            </span>
                          )}
                        </div>
                        {(task as { labels?: TaskLabel[] }).labels?.length || task.epic_name ? (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {task.epic_name && (
                              <EpicChip
                                epicKey={task.epic_key}
                                name={task.epic_name}
                                color={task.epic_color}
                                compact
                              />
                            )}
                            {(task as { labels?: TaskLabel[] }).labels?.length ? (
                              <TaskLabelChips labels={(task as { labels?: TaskLabel[] }).labels} max={2} />
                            ) : null}
                          </div>
                        ) : null}
                        {task.stage === 'hold' && task.hold_reason && (
                          <div className="flex items-center gap-1 text-[11px] text-amber-700 mt-0.5">
                            <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                            <span className="truncate max-w-[250px]">{task.hold_reason}</span>
                          </div>
                        )}
                      </td>

                      {/* Assigned To (Lead + employee count for tasks with subtasks per BFD Section 2.2) */}
                      {isAdmin && (
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <AvatarStack assignees={task.assignees} size={22} max={2} />
                          <div className="min-w-0">
                            {task.has_sub_tasks && task.lead_employee_name ? (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded text-[10px]">
                                  <UserCheck className="w-2.5 h-2.5 text-amber-600" />
                                  Lead: {task.lead_employee_name}
                                </span>
                                <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap">
                                  ({task.assignees.length} {task.assignees.length === 1 ? 'employee' : 'employees'})
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-700 font-medium truncate text-xs">
                                {task.assignees.map((a) => a.name).join(', ') || 'Unassigned'}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      )}

                      {/* Task Type */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="rounded-[3px] bg-[#F4F5F7] px-1.5 py-px text-[12px] font-medium text-[#42526E]">
                          {task.other_task_type ? `${task.task_type_label}: ${task.other_task_type}` : task.task_type_label || 'General'}
                        </span>
                      </td>

                      {/* Priority */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {(() => {
                          const p = PRIORITY_VIEW[task.priority as TaskPriority] ?? PRIORITY_VIEW.medium;
                          const PIcon = p.icon;
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] text-[#42526E]" title={`Priority: ${priorityLabel(task.priority, p.label)}`}>
                              <PIcon className={`h-4 w-4 ${p.color}`} strokeWidth={3} />
                              {priorityLabel(task.priority, p.label)}
                            </span>
                          );
                        })()}
                      </td>

                      {/* Allocated Time */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {task.allocated_minutes ? (
                          <span className="inline-flex items-center gap-1.5 text-[13px] text-[#42526E]">
                            <Clock className="w-3 h-3 text-[#7A869A]" />
                            {formatMinutesToHuman(task.allocated_minutes)}
                            {(task.actual_minutes ?? 0) > task.allocated_minutes && (
                              <span className="rounded-[3px] bg-[#FFEBE6] px-1 py-px text-[11px] font-semibold text-[#BF2600]">
                                Over estimate
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Source (employee view, BFD 3.2) */}
                      {!isAdmin && <td className="py-2 px-3 whitespace-nowrap text-[13px] capitalize text-[#42526E]">{sourceLabel((task as any).source)}</td>}

                      {/* Stage — the employee changes it from a dropdown, same rules as Kanban (BFD 3.2) */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {!isAdmin && EMPLOYEE_MOVES[task.stage as TaskStage] ? (
                          <select
                            value={task.stage}
                            onChange={(e) => {
                              const target = e.target.value as TaskStage;
                              if (target === task.stage) return;
                              if (target === 'hold') handleHoldPrompt(task.task_id);
                              else onMoveStage(task.task_id, target);
                            }}
                            className={`cursor-pointer rounded-[3px] border-0 px-1.5 py-0.5 text-[11px] font-bold uppercase ${stageConfig.badge}`}
                            aria-label="Change stage"
                          >
                            <option value={task.stage}>{stageLabel(task.stage)}</option>
                            {(EMPLOYEE_MOVES[task.stage as TaskStage] || []).map((st) => (
                              <option key={st} value={st}>
                                {stageLabel(st)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${stageConfig.badge}`}>
                            {isCompleted && <Lock className="w-2.5 h-2.5" />}
                            {stageLabel(task.stage)}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onCardClick(task.task_id)}
                            className="rounded-[3px] p-1 text-[#6B778C] transition-colors hover:bg-[rgba(9,30,66,0.08)] hover:text-[#172B4D] cursor-pointer"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Action Buttons */}
                          {isAdmin && task.stage === 'requested' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onMoveStage(task.task_id, 'completed')}
                                className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                                title="Approve Task"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectPrompt(task.task_id)}
                                className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Reject Task"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}

                          {!isAdmin && task.stage === 'assigned' && (
                            <button
                              type="button"
                              onClick={() => (onStartWork ? onStartWork(task.task_id) : onMoveStage(task.task_id, 'in_progress'))}
                              className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-[#42526E] bg-[rgba(9,30,66,0.04)] hover:bg-[rgba(9,30,66,0.08)] cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5" /> Start
                            </button>
                          )}

                          {!isAdmin && task.stage === 'in_progress' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleHoldPrompt(task.task_id)}
                                className="p-1 rounded text-amber-600 hover:bg-amber-50 cursor-pointer"
                                title="Put on Hold"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMoveStage(task.task_id, 'requested')}
                                className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-white bg-[color:var(--ac-main,#0052CC)] hover:opacity-90 cursor-pointer"
                              >
                                <Send className="w-2.5 h-2.5" /> Submit
                              </button>
                            </>
                          )}

                          {!isAdmin && task.stage === 'hold' && (
                            <button
                              type="button"
                              onClick={() => onMoveStage(task.task_id, 'in_progress')}
                              className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-[#42526E] bg-[rgba(9,30,66,0.04)] hover:bg-[rgba(9,30,66,0.08)] cursor-pointer"
                            >
                              <RotateCcw className="w-2.5 h-2.5" /> Resume
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Sub-tasks Rows */}
                    {isExpanded && task.has_sub_tasks && (
                      <tr className="bg-slate-50/40">
                        <td colSpan={9} className="py-3 px-6 border-y border-slate-100">
                          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <GitBranch className="w-3.5 h-3.5 text-blue-600" />
                                Sub-tasks of {task.task_code}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                Allocated time must sum to main task duration
                              </span>
                            </div>

                            {loadingSubtasks[task.task_id] ? (
                              <div className="py-4 text-center text-xs text-slate-400">
                                Loading sub-tasks...
                              </div>
                            ) : subtasksMap[task.task_id] && subtasksMap[task.task_id].length > 0 ? (
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="text-[10px] uppercase font-semibold text-slate-400 border-b border-slate-100">
                                    <th className="py-1 px-2">Sub-task ID</th>
                                    <th className="py-1 px-2">Title</th>
                                    <th className="py-1 px-2">Assignee</th>
                                    <th className="py-1 px-2">Allocated Time</th>
                                    <th className="py-1 px-2">Stage</th>
                                    <th className="py-1 px-2 text-right">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#DFE1E6]">
                                  {subtasksMap[task.task_id].map((st) => {
                                    const stStage = STAGE_LABELS[st.stage as TaskStage] || STAGE_LABELS.assigned;
                                    return (
                                      <tr key={st.task_id} className="hover:bg-[#F4F5F7]">
                                        <td className="py-2 px-2 font-mono font-bold text-slate-600">
                                          <button
                                            type="button"
                                            onClick={() => onCardClick(st.task_id)}
                                            className="hover:text-blue-600 hover:underline"
                                          >
                                            {st.task_code}
                                          </button>
                                        </td>
                                        <td className="py-2 px-2 font-medium text-slate-800">
                                          <div className="flex items-center gap-1.5">
                                            <span>{st.title}</span>
                                            <StoryPointsBadge points={(st as { story_points?: number | null }).story_points} />
                                          </div>
                                        </td>
                                        <td className="py-2 px-2">
                                          <div className="flex items-center gap-1.5">
                                            {st.assignees[0] && (
                                              <>
                                                <Avatar name={st.assignees[0].name} src={st.assignees[0].avatar_url} size={18} />
                                                <span className="text-[11px] text-slate-600">{st.assignees[0].name}</span>
                                              </>
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-2 px-2 text-slate-600 font-medium">
                                          {formatMinutesToHuman(st.allocated_minutes) || '-'}
                                        </td>
                                        <td className="py-2 px-2">
                                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${stStage.badge}`}>
                                            {stStage.label}
                                          </span>
                                        </td>
                                        <td className="py-2 px-2 text-right">
                                          <div className="flex items-center justify-end gap-1">
                                            <button
                                              type="button"
                                              onClick={() => onCardClick(st.task_id)}
                                              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                              title="View Details"
                                            >
                                              <Eye className="w-3.5 h-3.5" />
                                            </button>

                                            {/* Admin Actions for Sub-task */}
                                            {isAdmin && st.stage === 'requested' && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => handleMoveSubtask(task.task_id, st.task_id, 'completed')}
                                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer shadow-2xs"
                                                  title="Approve Sub-task"
                                                >
                                                  <Check className="w-3 h-3 text-emerald-600" /> Approve
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleRejectPrompt(st.task_id, task.task_id)}
                                                  className="p-1 rounded text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                                                  title="Reject / Request Changes"
                                                >
                                                  <X className="w-3.5 h-3.5" />
                                                </button>
                                              </>
                                            )}

                                            {isAdmin && st.stage === 'hold' && (
                                              <button
                                                type="button"
                                                onClick={() => handleMoveSubtask(task.task_id, st.task_id, 'in_progress')}
                                                className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-[#42526E] bg-[rgba(9,30,66,0.04)] hover:bg-[rgba(9,30,66,0.08)] cursor-pointer"
                                                title="Resume Sub-task"
                                              >
                                                <RotateCcw className="w-2.5 h-2.5" /> Resume
                                              </button>
                                            )}

                                            {/* Employee Actions (My Tasks) */}
                                            {!isAdmin && st.stage === 'assigned' && (
                                              <button
                                                type="button"
                                                onClick={() => handleMoveSubtask(task.task_id, st.task_id, 'in_progress')}
                                                className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-[#42526E] bg-[rgba(9,30,66,0.04)] hover:bg-[rgba(9,30,66,0.08)] cursor-pointer"
                                              >
                                                <Play className="w-2.5 h-2.5" /> Start
                                              </button>
                                            )}

                                            {!isAdmin && st.stage === 'in_progress' && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => handleHoldPrompt(st.task_id, st.title, task.task_id)}
                                                  className="p-1 rounded text-amber-600 hover:bg-amber-50 cursor-pointer"
                                                  title="Put Sub-task on Hold"
                                                >
                                                  <PauseCircle className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleMoveSubtask(task.task_id, st.task_id, 'requested')}
                                                  className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-white bg-[color:var(--ac-main,#0052CC)] hover:opacity-90 cursor-pointer"
                                                >
                                                  <Send className="w-2.5 h-2.5" /> Submit
                                                </button>
                                              </>
                                            )}

                                            {!isAdmin && st.stage === 'hold' && (
                                              <button
                                                type="button"
                                                onClick={() => handleMoveSubtask(task.task_id, st.task_id, 'in_progress')}
                                                className="inline-flex items-center gap-0.5 h-6 px-2 rounded-[3px] text-[12px] font-medium text-[#42526E] bg-[rgba(9,30,66,0.04)] hover:bg-[rgba(9,30,66,0.08)] cursor-pointer"
                                              >
                                                <RotateCcw className="w-2.5 h-2.5" /> Resume
                                              </button>
                                            )}

                                            {st.stage === 'completed' && (
                                              <span className="text-[11px] font-medium text-emerald-600 flex items-center gap-0.5">
                                                <Check className="w-3 h-3" /> Done
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            ) : (
                              <div className="py-2 text-center text-xs text-slate-400">
                                No sub-tasks recorded for this task.
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Reject / Revision Dialog */}
      <StageDecisionDialog
        isOpen={rejectDialogTarget !== null}
        title="Request Changes & Return to Progress"
        description="Provide feedback to the assignees explaining what needs improvement before this task can be approved."
        blockerWarning={
          rejectDialogTarget
            ? formatBlockerWarning(
                (
                  allTasks.find((t) => t.task_id === rejectDialogTarget.taskId) as
                    | { blocked_by_codes?: string[] }
                    | undefined
                )?.blocked_by_codes,
              )
            : null
        }
        confirmLabel="Return to Progress"
        confirmButtonClass="bg-rose-600 hover:bg-rose-700 text-white"
        requiresNote={true}
        onConfirm={(note) => {
          if (rejectDialogTarget !== null) {
            if (rejectDialogTarget.parentTaskId) {
              handleMoveSubtask(rejectDialogTarget.parentTaskId, rejectDialogTarget.taskId, 'in_progress', note);
            } else {
              onMoveStage(rejectDialogTarget.taskId, 'in_progress', note);
            }
            setRejectDialogTarget(null);
          }
        }}
        onClose={() => setRejectDialogTarget(null)}
      />

      {/* Mandatory Hold Reason Modal (BFD Section 3.3) */}
      <HoldReasonModal
        isOpen={holdModalTarget !== null}
        taskTitle={activeHoldTitle}
        blockerWarning={
          holdModalTarget
            ? formatBlockerWarning(
                (
                  allTasks.find((t) => t.task_id === holdModalTarget.taskId) as
                    | { blocked_by_codes?: string[] }
                    | undefined
                )?.blocked_by_codes,
              )
            : null
        }
        onConfirm={(reason) => {
          if (holdModalTarget !== null) {
            if (holdModalTarget.parentTaskId) {
              handleMoveSubtask(holdModalTarget.parentTaskId, holdModalTarget.taskId, 'hold', undefined, reason);
            } else {
              onMoveStage(holdModalTarget.taskId, 'hold', undefined, reason);
            }
            setHoldModalTarget(null);
          }
        }}
        onClose={() => setHoldModalTarget(null)}
      />

      <BulkActionBar
        selectedCount={visibleSelectedIds.length}
        canDelete={true}
        onEdit={() => {
          setBulkModalTaskIds(visibleSelectedIds);
          setBulkModalMode('update');
        }}
        onDelete={() => {
          setBulkModalTaskIds(visibleSelectedIds);
          setBulkModalMode('delete');
        }}
        onClear={() => {
          setSelectedIds(new Set());
          setLastAnchorId(null);
          setBulkNotice(null);
        }}
      />

      {bulkModalMode !== null && bulkModalTaskIds.length > 0 && (
        <BulkEditModal
          taskIds={bulkModalTaskIds}
          initialAction={bulkModalMode}
          canDelete={true}
          onClose={() => {
            setBulkModalMode(null);
            setBulkModalTaskIds([]);
          }}
          onCompleted={() => {
            setSelectedIds(new Set());
            setLastAnchorId(null);
            queryClient.invalidateQueries({ queryKey: ['tasks'] });
            onBulkCompleted?.();
          }}
        />
      )}
    </div>
  );
};
