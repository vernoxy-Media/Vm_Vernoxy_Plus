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
export type TaskPriority = TaskBoardCardDtoPriority;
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

