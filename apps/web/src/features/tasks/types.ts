import type {
  TaskBoardCardDtoStage,
  TaskBoardCardDtoPriority,
  TaskBoardCardDtoSource,
  TaskBoardResultDto as GeneratedTaskBoardResultDto,
  TaskBoardCardDto as GeneratedTaskBoardCardDto,
  TaskSummaryDto,
  TaskDetailDto as GeneratedTaskDetailDto,
  TasksControllerGetBoardParams,
  CreateTaskDto as GeneratedCreateTaskDto,
  CreateSubTaskDto,
} from '@vernoxy-pulse/api-client';

export type TaskStage = TaskBoardCardDtoStage;
/** "critical" (shown as Highest) can no longer be chosen, but older tasks still have it. */
export type TaskPriority = TaskBoardCardDtoPriority | 'critical';
export type TaskSource = TaskBoardCardDtoSource;

export interface TaskIssueTypeFields {
  issue_type_id?: number | null;
  issue_type_code?: string;
  issue_type_label?: string;
  epic_id?: number | null;
  epic_key?: string | null;
  epic_name?: string | null;
  epic_color?: string | null;
  rank?: string | null;
  remaining_estimate_minutes?: number | null;
  effective_remaining_minutes?: number;
  qa_estimate_minutes?: number | null;
  overrun_notified_at?: string | null;
  is_over_estimate?: boolean;
  own_actual_minutes?: number;
  category_totals?: {
    development_minutes: number;
    qa_minutes: number;
    bug_fix_minutes: number;
    total_minutes: number;
  };
  own_category_totals?: {
    development_minutes: number;
    qa_minutes: number;
    bug_fix_minutes: number;
    total_minutes: number;
  };
}

export type TaskBoardCardDto = GeneratedTaskBoardCardDto & TaskIssueTypeFields;
export type TaskBoardResultDto = Omit<GeneratedTaskBoardResultDto, 'columns'> & {
  columns: {
    assigned: TaskBoardCardDto[];
    in_progress: TaskBoardCardDto[];
    hold: TaskBoardCardDto[];
    requested: TaskBoardCardDto[];
    completed: TaskBoardCardDto[];
  };
};
export type TaskDetailDto = Omit<GeneratedTaskDetailDto, 'sub_tasks'> &
  TaskIssueTypeFields & {
    sub_tasks?: TaskDetailDto[] | null;
  };
export type CreateTaskDto = GeneratedCreateTaskDto & {
  issue_type_id?: number | null;
  epic_id?: number | null;
};

export type TaskBoardQueryDto = TasksControllerGetBoardParams & {
  label?: string;
  watching?: boolean;
  issue_type_id?: number;
  issue_type?: 'story' | 'task' | 'bug' | 'subtask';
  epic_id?: number;
};

export type {
  TaskSummaryDto,
  CreateSubTaskDto,
};

