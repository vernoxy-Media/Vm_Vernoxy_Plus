import React, { useState, useEffect } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  CollisionDetection,
  defaultDropAnimationSideEffects,
  DropAnimation,
  Over,
} from '@dnd-kit/core';
import { TaskBoardCardDto, TaskBoardResultDto } from '@vernoxy-pulse/api-client';
import { useAuth } from '@/features/auth/context/AuthContext';
import type { TaskStage } from '../types';
import { TaskColumn } from './TaskColumn';
import { TaskCard } from './TaskCard';
import { useTaskLabels } from '../hooks/use-task-labels';
import { StageDecisionDialog } from './StageDecisionDialog';
import { HoldReasonModal } from './HoldReasonModal';
import { formatBlockerWarning } from '../utils/task-links';
import { canReporterApprove } from '../utils/task-quick-reopen';

export interface TaskBoardProps {
  board: TaskBoardResultDto;
  isAdmin: boolean;
  onCardClick: (taskId: number) => void;
  onMoveStage: (taskId: number, targetStage: TaskStage, note?: string, holdReason?: string) => void;
  /** The Start button: starts the timer, which also moves the task to In Progress. */
  onStartWork?: (taskId: number) => void;
}

const STAGE_CONFIGS: { stage: TaskStage }[] = (['assigned', 'in_progress', 'hold', 'requested', 'completed'] as TaskStage[]).map((stage) => ({ stage }));

const dropAnimationConfig: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.4',
      },
    },
  }),
  duration: 220,
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
};

export const TaskBoard: React.FC<TaskBoardProps> = ({
  board,
  isAdmin,
  onCardClick,
  onMoveStage,
  onStartWork,
}) => {
  const { user } = useAuth();
  const { stageLabel } = useTaskLabels();
  const [localBoard, setLocalBoard] = useState<TaskBoardResultDto>(board);
  const [activeTask, setActiveTask] = useState<TaskBoardCardDto | null>(null);
  const [rejectDialogTask, setRejectDialogTask] = useState<number | null>(null);
  const [holdModalTaskId, setHoldModalTaskId] = useState<number | null>(null);

  useEffect(() => {
    setLocalBoard(board);
  }, [board]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

  const findTaskById = (taskId: number): TaskBoardCardDto | undefined => {
    const stages: TaskStage[] = ['assigned', 'in_progress', 'hold', 'requested', 'completed'];
    for (const stage of stages) {
      const found = localBoard.columns[stage]?.find((t: TaskBoardCardDto) => t.task_id === taskId);
      if (found) return found;
    }
    return undefined;
  };

  const getStageFromDroppable = (over: Over | null): TaskStage | null => {
    if (!over) return null;
    const stages: TaskStage[] = ['assigned', 'in_progress', 'hold', 'requested', 'completed'];
    const overIdStr = over.id.toString();

    // 1. Direct column drop
    if (stages.includes(overIdStr as TaskStage)) {
      return overIdStr as TaskStage;
    }

    // 2. Column data payload
    const dataStage = over.data.current?.stage;
    if (dataStage && stages.includes(dataStage as TaskStage)) {
      return dataStage as TaskStage;
    }

    // 3. Card drop: resolve from card's stage
    const taskData = over.data.current?.task;
    if (taskData?.stage && stages.includes(taskData.stage as TaskStage)) {
      return taskData.stage as TaskStage;
    }

    // 4. Fallback search by over task ID in columns
    const overTaskId = parseInt(overIdStr, 10);
    if (!isNaN(overTaskId)) {
      for (const stage of stages) {
        if (localBoard.columns[stage]?.some((t) => t.task_id === overTaskId)) {
          return stage;
        }
      }
    }

    return null;
  };

  const collisionDetectionStrategy: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return closestCorners(args);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const taskId = parseInt(event.active.id.toString(), 10);
    const task = findTaskById(taskId);
    if (task) {
      setActiveTask(task);
    }
  };

  const handleDragCancel = () => {
    setActiveTask(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);

    if (!over) return;

    const taskId = parseInt(active.id.toString(), 10);
    const targetStage = getStageFromDroppable(over);
    if (!targetStage) return;

    const task = findTaskById(taskId);
    if (!task || task.stage === targetStage) return;

    // BFD Section 3.3: Approved tasks cannot be moved
    if (task.stage === 'completed') return;

    // Moving to Hold requires mandatory hold reason modal
    if (targetStage === 'hold') {
      setHoldModalTaskId(taskId);
      return;
    }

    const canApproveTask =
      isAdmin ||
      canReporterApprove({
        currentEmpId: user?.emp_id,
        createdBy: (task as { created_by?: number | null }).created_by,
        projectId: task.project_id,
        source: task.source,
        assigneeIds: task.assignees?.map((a) => a.employee_id),
        leadEmployeeId: task.lead_employee_id,
      });

    // Moving from requested (Submitted) to in_progress (Rejection), prompt for note
    if (task.stage === 'requested' && targetStage === 'in_progress' && canApproveTask) {
      setRejectDialogTask(taskId);
      return;
    }

    // Non-approver cannot drop directly to completed
    if (targetStage === 'completed' && !canApproveTask) {
      return;
    }

    // BFD Section 3.3: Execution transitions belong strictly to assigned employees
    const isAssignee = task.assignees?.some((a) => a.employee_id === user?.emp_id);
    const isApproverMove =
      canApproveTask &&
      ((task.stage === 'requested' && targetStage === 'completed') ||
        (task.stage === 'requested' && targetStage === 'in_progress'));

    if (!isApproverMove && !isAssignee) {
      return;
    }

    // Optimistically update local board immediately
    setLocalBoard((prev) => {
      const currentStage = task.stage as TaskStage;
      const sourceList = (prev.columns[currentStage] || []).filter((t) => t.task_id !== taskId);
      const updatedTask = { ...task, stage: targetStage };
      const targetList = [updatedTask, ...(prev.columns[targetStage] || [])];

      return {
        ...prev,
        columns: {
          ...prev.columns,
          [currentStage]: sourceList,
          [targetStage]: targetList,
        },
        counts: {
          ...prev.counts,
          [currentStage]: Math.max(0, (prev.counts[currentStage] ?? 1) - 1),
          [targetStage]: (prev.counts[targetStage] ?? 0) + 1,
        },
      };
    });

    onMoveStage(taskId, targetStage);
  };

  const handleApprove = (taskId: number) => {
    onMoveStage(taskId, 'completed');
  };

  const handleRejectPrompt = (taskId: number) => {
    setRejectDialogTask(taskId);
  };

  // Start also starts the timer (and moves the task to In Progress), so no working time is lost
  const handleStart = (taskId: number) => {
    if (onStartWork) onStartWork(taskId);
    else onMoveStage(taskId, 'in_progress');
  };

  const handleRequestReview = (taskId: number) => {
    onMoveStage(taskId, 'requested');
  };

  const handleHoldPrompt = (taskId: number) => {
    setHoldModalTaskId(taskId);
  };

  const handleResume = (taskId: number) => {
    onMoveStage(taskId, 'in_progress');
  };

  const taskForHoldModal = holdModalTaskId !== null ? findTaskById(holdModalTaskId) : null;

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="-mx-1 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto px-1 pb-4 [scrollbar-width:thin]">
          {STAGE_CONFIGS.map((col) => (
            <TaskColumn
              key={col.stage}
              stage={col.stage}
              title={stageLabel(col.stage)}
              count={localBoard.counts[col.stage] ?? 0}
              tasks={localBoard.columns[col.stage] ?? []}
              isAdmin={isAdmin}
              onCardClick={onCardClick}
              onApprove={handleApprove}
              onReject={handleRejectPrompt}
              onStart={handleStart}
              onRequestReview={handleRequestReview}
              onHold={handleHoldPrompt}
              onResume={handleResume}
              isDraggingAny={activeTask !== null}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={dropAnimationConfig}>
          {activeTask ? (
            <TaskCard
              task={activeTask}
              isAdmin={isAdmin}
              isOverlay={true}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Reject / Revision Dialog */}
      <StageDecisionDialog
        isOpen={rejectDialogTask !== null}
        title="Request Changes & Return to Progress"
        description="Provide feedback to the assignees explaining what needs improvement before this task can be approved."
        blockerWarning={
          rejectDialogTask !== null
            ? formatBlockerWarning(
                (findTaskById(rejectDialogTask) as { blocked_by_codes?: string[] } | undefined)
                  ?.blocked_by_codes,
              )
            : null
        }
        confirmLabel="Return to Progress"
        confirmButtonClass="bg-rose-600 hover:bg-rose-700 text-white"
        requiresNote={true}
        onConfirm={(note) => {
          if (rejectDialogTask !== null) {
            onMoveStage(rejectDialogTask, 'in_progress', note);
            setRejectDialogTask(null);
          }
        }}
        onClose={() => setRejectDialogTask(null)}
      />

      {/* Mandatory Hold Reason Modal (BFD Section 3.3) */}
      <HoldReasonModal
        isOpen={holdModalTaskId !== null}
        taskTitle={taskForHoldModal?.title || `Task #${holdModalTaskId}`}
        blockerWarning={formatBlockerWarning(
          (taskForHoldModal as { blocked_by_codes?: string[] } | null | undefined)?.blocked_by_codes,
        )}
        onConfirm={(reason) => {
          if (holdModalTaskId !== null) {
            onMoveStage(holdModalTaskId, 'hold', undefined, reason);
            setHoldModalTaskId(null);
          }
        }}
        onClose={() => setHoldModalTaskId(null)}
      />
    </>
  );
};
