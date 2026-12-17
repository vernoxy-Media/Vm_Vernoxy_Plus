import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { IssueTypeIcon } from '@/features/tasks/components/IssueTypeIcon';
import { EpicChip } from '@/features/tasks/components/EpicChip';
import { StoryPointsBadge } from '@/features/tasks/components/StoryPointsBadge';
import type { SprintReportIssueItem, SprintReportResult } from '../types';

const STAGE_STYLE: Record<string, { label: string; cls: string }> = {
  assigned: { label: 'To Do', cls: 'bg-[#DFE1E6] text-[#42526E]' },
  hold: { label: 'On Hold', cls: 'bg-[#FFF0B3] text-[#172B4D]' },
  in_progress: { label: 'In Progress', cls: 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]' },
  in_qa: { label: 'In QA', cls: 'bg-[#FFE2BD] text-[#974F0C]' },
  requested: { label: 'In Review', cls: 'bg-[#EAE6FF] text-[#403294]' },
  completed: { label: 'Done', cls: 'bg-[#E3FCEF] text-[#006644]' },
};

interface SprintReportTableProps {
  buckets: SprintReportResult['buckets'];
  onOpenTask: (taskId: number) => void;
}

const BucketSection: React.FC<{
  title: string;
  accentCls: string;
  items: SprintReportIssueItem[];
  defaultOpen?: boolean;
  onOpenTask: (taskId: number) => void;
}> = ({ title, accentCls, items, defaultOpen = true, onOpenTask }) => {
  const [open, setOpen] = useState(defaultOpen);
  const points = Math.round(items.reduce((s, i) => s + (i.story_points ?? 0), 0) * 10) / 10;

  return (
    <div className="overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between bg-[#FAFBFC] px-3 py-2 text-left hover:bg-[#F4F5F7]"
      >
        <span className="flex items-center gap-2 text-[13px] font-semibold text-[#172B4D]">
          {open ? <ChevronDown className="h-4 w-4 text-[#42526E]" /> : <ChevronRight className="h-4 w-4 text-[#42526E]" />}
          <span className={`inline-block h-2 w-2 rounded-full ${accentCls}`} />
          {title}
          <span className="font-normal text-[#5E6C84]">({items.length})</span>
        </span>
        <span className="text-[12px] font-semibold text-[#42526E]">
          {Number.isInteger(points) ? points : points.toFixed(1)} SP
        </span>
      </button>

      {open && (
        items.length === 0 ? (
          <p className="border-t border-[#DFE1E6] px-4 py-4 text-[13px] text-[#5E6C84]">
            No issues in this group.
          </p>
        ) : (
          <div className="divide-y divide-[#DFE1E6] border-t border-[#DFE1E6]">
            {items.map((item) => {
              const st = STAGE_STYLE[item.stage] ?? STAGE_STYLE.assigned;
              return (
                <div
                  key={item.task_id}
                  className="flex min-h-10 items-center gap-2.5 px-3 py-1.5 text-[14px] hover:bg-[#F4F5F7]"
                >
                  <IssueTypeIcon code={item.issue_type_code} label={item.issue_type_label} parentTaskId={null} />
                  <span className="hidden w-[112px] shrink-0 truncate text-[13px] text-[#5E6C84] sm:block">
                    {item.task_code}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenTask(item.task_id)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left text-[#172B4D] hover:text-[color:var(--ac-main,#0052CC)] hover:underline"
                  >
                    {item.title}
                  </button>
                  {item.added_after_start && (
                    <span
                      title="Issue added to sprint after sprint start"
                      className="inline-flex shrink-0 items-center rounded-[3px] bg-[#FFFAE6] px-1.5 py-px text-[11px] font-bold text-[#974F0C]"
                    >
                      * Added mid-sprint
                    </span>
                  )}
                  {item.epic_name && (
                    <EpicChip
                      epicKey={item.epic_key}
                      name={item.epic_name}
                      color={item.epic_color}
                      compact
                    />
                  )}
                  <StoryPointsBadge points={item.story_points} />
                  <span className={`hidden shrink-0 rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase sm:inline-block ${st.cls}`}>
                    {st.label}
                  </span>
                  <div className="flex shrink-0 -space-x-1">
                    {item.assignees.slice(0, 2).map((a) => (
                      <JiraAvatar
                        key={a.emp_id}
                        id={a.emp_id}
                        name={a.name}
                        src={a.profile_picture ?? undefined}
                        size={20}
                        ring
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
};

export const SprintReportTable: React.FC<SprintReportTableProps> = ({ buckets, onOpenTask }) => {
  return (
    <div className="space-y-3">
      <BucketSection
        title="Completed Issues"
        accentCls="bg-[#36B37E]"
        items={buckets.completed}
        onOpenTask={onOpenTask}
      />
      <BucketSection
        title="Issues Not Completed"
        accentCls="bg-[#0052CC]"
        items={buckets.not_completed}
        onOpenTask={onOpenTask}
      />
      <BucketSection
        title="Issues Removed From Sprint"
        accentCls="bg-[#FF991F]"
        items={buckets.removed}
        defaultOpen={buckets.removed.length > 0}
        onOpenTask={onOpenTask}
      />
    </div>
  );
};
