import {
  MentionableEmployee,
  TaskCommentEntity,
} from '../entities/task-comment.entity';

export interface CreateTaskCommentInput {
  task_id: number;
  parent_comment_id: number | null;
  author_emp_id: number;
  body: string;
  mentioned_emp_ids: number[];
  attachment_ids: number[];
  author_type?: 'employee' | 'automation';
  automation_rule_id?: number | null;
}

export interface UpdateTaskCommentInput {
  body: string;
  mentioned_emp_ids: number[];
  attachment_ids?: number[];
  actor_emp_id: number;
}

export interface ToggleCommentReactionResult {
  added: boolean;
  comments_reactions: TaskCommentEntity['reactions'];
}

export interface TaskViewerContext {
  task_id: number;
  project_id: number | null;
  participant_ids: number[];
}

export interface TaskCommentRepositoryPort {
  listByTaskId(taskId: number, currentEmpId: number): Promise<TaskCommentEntity[]>;

  findById(commentId: number, currentEmpId?: number): Promise<TaskCommentEntity | null>;

  createComment(input: CreateTaskCommentInput): Promise<TaskCommentEntity>;

  updateComment(
    commentId: number,
    input: UpdateTaskCommentInput,
  ): Promise<TaskCommentEntity>;

  softDeleteComment(commentId: number, actorEmpId: number, cascadeReplies: boolean): Promise<void>;

  toggleReaction(
    commentId: number,
    employeeId: number,
    emoji: string,
  ): Promise<ToggleCommentReactionResult>;

  getTaskViewerContext(taskId: number): Promise<TaskViewerContext | null>;

  getActiveEmployeesByIds(empIds: number[]): Promise<MentionableEmployee[]>;

  getEmployeeName(empId: number): Promise<string | null>;
}
