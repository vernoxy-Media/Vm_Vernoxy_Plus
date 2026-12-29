export interface TaskCommentAttachment {
  attachment_id: number;
  name: string;
  mime: string;
  size: number;
  url: string;
}

export interface TaskCommentReactionSummary {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  employee_ids: number[];
}

export interface TaskCommentMentionedEmployee {
  emp_id: number;
  name: string;
}

export interface TaskCommentEntity {
  comment_id: number;
  task_id: number;
  parent_comment_id: number | null;
  author_emp_id: number;
  author_name: string;
  author_avatar: string | null;
  author_type?: 'employee' | 'automation';
  automation_rule_id?: number | null;
  automation_rule_name?: string | null;
  body: string;
  mentioned_emp_ids: number[];
  mentioned_employees: TaskCommentMentionedEmployee[];
  attachments: TaskCommentAttachment[];
  reactions: TaskCommentReactionSummary[];
  is_edited: boolean;
  edited_at: Date | null;
  is_deleted?: boolean;
  created_at: Date;
  updated_at: Date | null;
  replies: TaskCommentEntity[];
}

export interface MentionableEmployee {
  emp_id: number;
  name: string;
  role_name: string | null;
  profile_picture: string | null;
}
