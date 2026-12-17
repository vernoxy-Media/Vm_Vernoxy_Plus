import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Pencil, Plus, Trash2, X, Zap } from 'lucide-react';
import type { ProjectEpicItem } from '@/features/tasks/api/project-epics.api';
import { EPIC_STATUS_META, computeEpicProgressPct } from '@/features/tasks/utils/epic';

export interface EpicsPanelProps {
  epics: ProjectEpicItem[];
  selectedEpicFilter: string;
  onSelectEpicFilter: (filter: string) => void;
  canManage: boolean;
  onCreateEpic: () => void;
  onEditEpic: (epic: ProjectEpicItem) => void;
  onDeleteEpic: (epic: ProjectEpicItem) => void;
  onOpenEpicDetail: (epicId: number) => void;
  onCloseMobile?: () => void;
}

export const EpicsPanel: React.FC<EpicsPanelProps> = ({
  epics,
  selectedEpicFilter,
  onSelectEpicFilter,
  canManage,
  onCreateEpic,
  onEditEpic,
  onDeleteEpic,
  onOpenEpicDetail,
  onCloseMobile,
}) => {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<ProjectEpicItem | null>(null);

  const toggle = (id: number) => {
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside
      aria-label="Epics panel"
      className="flex h-full flex-col rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC]"
    >
      <div className="flex items-center justify-between border-b border-[#DFE1E6] px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <Zap className="h-4 w-4 text-[#6554C0]" />
          <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#42526E]">
            Epics
          </h3>
          <span className="rounded-full bg-[#DFE1E6] px-1.5 py-px text-[11px] font-semibold text-[#42526E]">
            {epics.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {canManage && (
            <button
              type="button"
              onClick={onCreateEpic}
              title="Create epic"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[12px] font-medium text-[#0052CC] hover:bg-[#DEEBFF]"
            >
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close epics panel"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)] md:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        <button
          type="button"
          onClick={() => onSelectEpicFilter('all')}
          className={`flex w-full cursor-pointer items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
            selectedEpicFilter === 'all'
              ? 'bg-[#DEEBFF] text-[#0052CC]'
              : 'text-[#172B4D] hover:bg-[#EBECF0]'
          }`}
        >
          <span>All issues</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectEpicFilter('none')}
          className={`flex w-full cursor-pointer items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
            selectedEpicFilter === 'none'
              ? 'bg-[#DEEBFF] text-[#0052CC]'
              : 'text-[#42526E] hover:bg-[#EBECF0]'
          }`}
        >
          <span>Issues without epic</span>
        </button>

        <div className="my-1.5 border-t border-[#DFE1E6]" />

        {epics.length === 0 ? (
          <div className="px-2 py-6 text-center text-[12px] text-[#7A869A]">
            No epics yet.
            {canManage && (
              <button
                type="button"
                onClick={onCreateEpic}
                className="mt-2 block w-full cursor-pointer text-[12px] font-medium text-[#0052CC] hover:underline"
              >
                + Create first epic
              </button>
            )}
          </div>
        ) : (
          epics.map((ep) => {
            const active = selectedEpicFilter === String(ep.epic_id);
            const open = expanded.has(ep.epic_id);
            const pct = computeEpicProgressPct(ep.done_issues, ep.total_issues);
            const st = EPIC_STATUS_META[ep.status_category] ?? EPIC_STATUS_META.todo;
            return (
              <div
                key={ep.epic_id}
                className={`rounded-[3px] border transition ${
                  active ? 'border-[#4C9AFF] bg-[#E9F2FF]' : 'border-transparent bg-white hover:border-[#DFE1E6]'
                }`}
              >
                <div className="flex items-center gap-1 px-1.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => toggle(ep.epic_id)}
                    aria-label={open ? `Collapse ${ep.name}` : `Expand ${ep.name}`}
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[rgba(9,30,66,0.08)]"
                  >
                    {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <span
                    style={{ backgroundColor: ep.color }}
                    className="h-3 w-1 shrink-0 rounded-full"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectEpicFilter(active ? 'all' : String(ep.epic_id))}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                    title={`${ep.epic_key} · ${ep.name}`}
                  >
                    <div className="truncate text-[13px] font-medium text-[#172B4D]">
                      {ep.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#5E6C84]">
                      <span>{ep.epic_key}</span>
                      <span>·</span>
                      <span>
                        {ep.done_issues}/{ep.total_issues}
                      </span>
                      {ep.points_total > 0 && (
                        <>
                          <span>·</span>
                          <span>{ep.points_total} SP</span>
                        </>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEpicDetail(ep.epic_id)}
                    title="View epic details"
                    aria-label={`View epic details for ${ep.name}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[rgba(9,30,66,0.08)] hover:text-[#172B4D]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Slim Jira progress strip */}
                <div className="mx-2 mb-1.5 h-1.5 overflow-hidden rounded-full bg-[#DFE1E6]">
                  <div
                    style={{ width: `${pct}%`, backgroundColor: ep.color }}
                    className="h-full transition-all"
                  />
                </div>

                {open && (
                  <div className="space-y-2 border-t border-[#DFE1E6] bg-[#FAFBFC] px-2.5 py-2 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`rounded-[3px] px-1.5 py-px text-[10.5px] font-bold uppercase ${st.badgeClass}`}>
                        {st.label}
                      </span>
                      {ep.due_date && (
                        <span className="text-[11px] text-[#5E6C84]">
                          Due {new Date(`${ep.due_date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                      )}
                    </div>
                    {ep.summary && (
                      <p className="line-clamp-2 text-[11.5px] text-[#5E6C84]">{ep.summary}</p>
                    )}
                    <div className="flex items-center justify-between pt-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenEpicDetail(ep.epic_id)}
                        className="cursor-pointer text-[12px] font-medium text-[#0052CC] hover:underline"
                      >
                        View details
                      </button>
                      {canManage && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditEpic(ep)}
                            title="Edit epic"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[rgba(9,30,66,0.08)] hover:text-[#172B4D]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(ep)}
                            title="Delete epic"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {confirmDelete && (
        <div className="border-t border-[#DFE1E6] bg-[#FFF0B3] p-2.5 text-[12px] text-[#172B4D]">
          <p className="font-semibold">Delete {confirmDelete.epic_key}?</p>
          <p className="mt-0.5 text-[11px] text-[#42526E]">
            Its issues will not be deleted — they will be unlinked from this epic.
          </p>
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="h-6 cursor-pointer rounded-[3px] px-2 text-[12px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const target = confirmDelete;
                setConfirmDelete(null);
                onDeleteEpic(target);
              }}
              className="h-6 cursor-pointer rounded-[3px] bg-[#DE350B] px-2 text-[12px] font-medium text-white hover:bg-[#BF2600]"
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
