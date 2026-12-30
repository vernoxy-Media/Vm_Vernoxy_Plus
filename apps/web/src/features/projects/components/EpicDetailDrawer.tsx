import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Pencil, Plus, Trash2, User, X, Zap } from 'lucide-react';
import {
  deleteProjectEpic,
  fetchProjectEpicDetail,
  updateProjectEpic,
  type EpicStatusCategory,
  type ProjectEpicItem,
} from '@/features/tasks/api/project-epics.api';
import { EPIC_STATUS_META, computeEpicProgressPct, epicBadgeColors } from '@/features/tasks/utils/epic';
import { IssueTypeIcon } from '@/features/tasks/components/IssueTypeIcon';
import { StoryPointsBadge } from '@/features/tasks/components/StoryPointsBadge';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { LoadingText } from '@/shared/ui/Loader';

const STAGE_LOZENGE: Record<string, { label: string; cls: string }> = {
  assigned: { label: 'To Do', cls: 'bg-[#DFE1E6] text-[#42526E]' },
  in_progress: { label: 'In Progress', cls: 'bg-[#DEEBFF] text-[#0747A6]' },
  in_qa: { label: 'In QA', cls: 'bg-[#FFE2BD] text-[#974F0C]' },
  hold: { label: 'On Hold', cls: 'bg-[#FFF0B3] text-[#172B4D]' },
  requested: { label: 'In Review', cls: 'bg-[#EAE6FF] text-[#403294]' },
  completed: { label: 'Done', cls: 'bg-[#E3FCEF] text-[#006644]' },
};

export interface EpicDetailDrawerProps {
  projectId: number;
  epicId: number | null;
  canManage: boolean;
  onClose: () => void;
  onOpenIssue: (taskId: number) => void;
  onAddIssueInEpic?: (epicId: number) => void;
  onEditEpic: (epic: ProjectEpicItem) => void;
  onDeleted?: () => void;
}

export const EpicDetailDrawer: React.FC<EpicDetailDrawerProps> = ({
  projectId,
  epicId,
  canManage,
  onClose,
  onOpenIssue,
  onAddIssueInEpic,
  onEditEpic,
  onDeleted,
}) => {
  const queryClient = useQueryClient();
  const [busyDelete, setBusyDelete] = useState(false);

  const { data: detail, isLoading } = useQuery({
    queryKey: ['project-epic-detail', projectId, epicId],
    queryFn: () => fetchProjectEpicDetail(projectId, epicId!),
    enabled: epicId != null,
  });

  if (epicId == null) return null;

  const pct = detail ? computeEpicProgressPct(detail.done_issues, detail.total_issues) : 0;
  const badge = epicBadgeColors(detail?.color);

  const handleStatusChange = async (next: string) => {
    if (!detail || next === detail.status_category) return;
    await updateProjectEpic(projectId, detail.epic_id, {
      status_category: next as EpicStatusCategory,
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['project-epic-detail', projectId, detail.epic_id] }),
      queryClient.invalidateQueries({ queryKey: ['project-epics', projectId] }),
    ]);
  };

  const handleDelete = async () => {
    if (!detail) return;
    setBusyDelete(true);
    try {
      await deleteProjectEpic(projectId, detail.epic_id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project-epics', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['project', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      ]);
      onDeleted?.();
      onClose();
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[rgba(9,30,66,0.54)]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={detail ? `${detail.epic_key} ${detail.name}` : 'Epic detail'}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DFE1E6] bg-[#FAFBFC] px-6 py-4">
          <div className="flex items-center gap-2">
            <span
              style={{ backgroundColor: badge.dot }}
              className="flex h-5 w-5 items-center justify-center rounded-[3px] text-white"
            >
              <Zap className="h-3.5 w-3.5 fill-white" />
            </span>
            <span className="font-mono text-[13px] font-semibold text-[#5E6C84]">
              {detail?.epic_key ?? 'EPIC'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {canManage && detail && (
              <>
                <button
                  type="button"
                  onClick={() => onEditEpic(detail)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  disabled={busyDelete}
                  onClick={handleDelete}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] px-2.5 text-[13px] font-medium text-[#BF2600] hover:bg-[#FFEBE6] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close epic detail"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isLoading || !detail ? (
            <div className="py-12 text-center text-[13px] text-[#5E6C84]"><LoadingText>Loading epic…</LoadingText></div>
          ) : (
            <>
              <div>
                <h2 className="text-[22px] font-medium leading-7 text-[#172B4D]">{detail.name}</h2>
                {detail.summary ? (
                  <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-[#42526E]">
                    {detail.summary}
                  </p>
                ) : (
                  <p className="mt-2 text-[13px] italic text-[#7A869A]">No epic summary added.</p>
                )}
              </div>

              {/* Status, owner, dates */}
              <div className="grid grid-cols-1 gap-4 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-4 sm:grid-cols-3">
                <div>
                  <span className="mb-1 block text-[11px] font-bold uppercase text-[#5E6C84]">Status</span>
                  {canManage ? (
                    <SearchSelect
                      aria-label="Epic status"
                      value={detail.status_category}
                      onChange={handleStatusChange}
                      options={(Object.keys(EPIC_STATUS_META) as EpicStatusCategory[]).map((k) => ({
                        value: k,
                        label: EPIC_STATUS_META[k].label,
                      }))}
                      buttonClassName="h-8 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[13px] text-[#172B4D]"
                    />
                  ) : (
                    <span
                      className={`inline-block rounded-[3px] px-2 py-0.5 text-[11px] font-bold uppercase ${
                        EPIC_STATUS_META[detail.status_category]?.badgeClass ?? EPIC_STATUS_META.todo.badgeClass
                      }`}
                    >
                      {EPIC_STATUS_META[detail.status_category]?.label ?? detail.status_category}
                    </span>
                  )}
                </div>

                <div>
                  <span className="mb-1 block text-[11px] font-bold uppercase text-[#5E6C84]">Owner</span>
                  <div className="flex items-center gap-1.5 text-[13px] text-[#172B4D]">
                    <User className="h-3.5 w-3.5 text-[#5E6C84]" />
                    <span>{detail.owner_name || 'Unassigned'}</span>
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-[11px] font-bold uppercase text-[#5E6C84]">Dates</span>
                  <div className="flex items-center gap-1.5 text-[13px] text-[#172B4D]">
                    <Calendar className="h-3.5 w-3.5 text-[#5E6C84]" />
                    <span>
                      {detail.start_date || '—'} → {detail.due_date || '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Progress bar + SP breakdown */}
              <div className="space-y-2 rounded-[3px] border border-[#DFE1E6] p-4">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[#172B4D]">
                    Progress ({detail.done_issues} of {detail.total_issues} issues done · {pct}%)
                  </span>
                  <span className="text-[12px] text-[#5E6C84]">
                    {detail.points_done} / {detail.points_total} SP completed
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#DFE1E6]">
                  <div
                    style={{ width: `${pct}%`, backgroundColor: badge.dot }}
                    className="h-full transition-all"
                  />
                </div>
              </div>

              {/* Child issues */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-[14px] font-semibold text-[#172B4D]">
                    Child issues ({detail.children.length})
                  </h3>
                  {canManage && onAddIssueInEpic && (
                    <button
                      type="button"
                      onClick={() => onAddIssueInEpic(detail.epic_id)}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add issue in epic
                    </button>
                  )}
                </div>

                {detail.children.length === 0 ? (
                  <p className="rounded-[3px] border border-dashed border-[#DFE1E6] py-6 text-center text-[13px] text-[#7A869A]">
                    No issues linked to this epic yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DFE1E6] rounded-[3px] border border-[#DFE1E6]">
                    {detail.children.map((ch) => {
                      const st = STAGE_LOZENGE[ch.stage] ?? STAGE_LOZENGE.assigned;
                      const isDone = ch.stage === 'completed';
                      return (
                        <li
                          key={ch.task_id}
                          className="flex flex-wrap items-center gap-2.5 px-3 py-2 hover:bg-[#FAFBFC]"
                        >
                          <IssueTypeIcon
                            code={ch.issue_type_code}
                            label={ch.issue_type_label}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenIssue(ch.task_id);
                            }}
                            className={`shrink-0 cursor-pointer text-[12.5px] font-medium hover:underline ${
                              isDone ? 'text-[#7A869A] line-through' : 'text-[#0052CC]'
                            }`}
                          >
                            {ch.task_code}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenIssue(ch.task_id);
                            }}
                            className="min-w-0 flex-1 cursor-pointer truncate text-left text-[13.5px] text-[#172B4D] hover:text-[#0052CC] hover:underline"
                          >
                            {ch.title}
                          </button>
                          {ch.sprint_name && (
                            <span className="hidden rounded-[3px] bg-[#F4F5F7] px-1.5 py-0.5 text-[11px] text-[#5E6C84] sm:inline">
                              {ch.sprint_name}
                            </span>
                          )}
                          <StoryPointsBadge points={ch.story_points} />
                          <span className={`rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${st.cls}`}>
                            {st.label}
                          </span>
                          <div className="flex -space-x-1">
                            {ch.assignees.slice(0, 2).map((a) => (
                              <JiraAvatar key={a.employee_id} name={a.name} id={a.employee_id} src={a.avatar_url} size={20} ring />
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
