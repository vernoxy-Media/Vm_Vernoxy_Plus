import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Check } from 'lucide-react';
import { TaskBoardCardDto } from '@vernoxy-pulse/api-client';
import type { TaskStage } from '../types';
import { IN_QA, isInQa } from '../utils/stage-labels';
import { TaskCard } from './TaskCard';

export interface TaskColumnProps {
  stage: TaskStage;
  title: string;
  count: number;
  tasks: TaskBoardCardDto[];
  /** Kept for callers; a Jira column has no coloured dot. */
  colorClass?: string;
  isAdmin: boolean;
  onCardClick: (taskId: number) => void;
  onApprove?: (taskId: number) => void;
  onReject?: (taskId: number) => void;
  onStart?: (taskId: number) => void;
  onRequestReview?: (taskId: number) => void;
  onHold?: (taskId: number) => void;
  onResume?: (taskId: number) => void;
  isDraggingAny?: boolean;
}

/** One column of the board: a lane with an uppercase heading and its count, like Jira. */
export const TaskColumn: React.FC<TaskColumnProps> = ({
  stage,
  title,
  count,
  tasks,
  isAdmin,
  onCardClick,
  onApprove,
  onReject,
  onStart,
  onRequestReview,
  onHold,
  onResume,
}) => {
  const isCompletedColumn = stage === 'completed';
  const { setNodeRef, isOver } = useDroppable({
    id: stage,
    data: { type: 'Column', stage },
    // Only an admin approves, so only an admin can drop into Done
    disabled: !isAdmin && isCompletedColumn,
  });

  const inQaCount = tasks.filter((t) => isInQa(t.stage)).length;
  const taskIds = tasks.map((t) => t.task_id.toString());

  return (
    <section
      ref={setNodeRef}
      aria-label={title}
      className={`flex max-h-[calc(100vh-17rem)] min-h-[320px] w-[78vw] shrink-0 snap-start flex-col rounded-[6px] transition-colors sm:w-[272px] xl:min-w-[210px] xl:w-auto xl:flex-1 xl:basis-0 ${isOver ? 'border-[color:var(--ac-400,#4C9AFF)] bg-[color:var(--ac-50,#DEEBFF)]' : 'bg-[#EBECF0]'}`}
    >
      <header className="flex shrink-0 items-center gap-2 px-3 py-3">
        <h2 className="min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.02em] text-[#5E6C84]">{title}</h2>
        {isCompletedColumn && <Check aria-hidden className="h-4 w-4 shrink-0 text-[#00875A]" strokeWidth={2.5} />}
        <span className="text-[12px] font-semibold text-[#5E6C84]">{count}</span>
        {inQaCount > 0 && (
          <span className={`ml-auto shrink-0 rounded-[3px] px-1.5 py-px text-[11px] font-semibold ${IN_QA.lozenge}`}>{inQaCount} in QA</span>
        )}
      </header>

      <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-2 pt-px">
          {tasks.length === 0 ? (
            <p className={`flex h-24 items-center justify-center rounded-lg border border-dashed px-3 text-center text-[12px] font-medium transition-colors ${isOver ? 'border-[color:var(--ac-400,#4C9AFF)] text-[color:var(--ac-main,#0052CC)]' : 'border-slate-300/80 text-slate-400'}`}>
              {isOver ? 'Drop here' : 'No tasks'}
            </p>
          ) : (
            tasks.map((task) => (
              <TaskCard
                key={task.task_id}
                task={task}
                isAdmin={isAdmin}
                onCardClick={onCardClick}
                onApprove={onApprove}
                onReject={onReject}
                onStart={onStart}
                onRequestReview={onRequestReview}
                onHold={onHold}
                onResume={onResume}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
};
