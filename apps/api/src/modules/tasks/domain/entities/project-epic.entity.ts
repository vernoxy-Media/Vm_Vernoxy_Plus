export type EpicStatusCategory = 'todo' | 'in_progress' | 'done';

export interface ProjectEpicSummary {
  epic_id: number;
  project_id: number;
  epic_key: string;
  name: string;
  color: string;
  status_category: EpicStatusCategory;
  start_date: string | null;
  due_date: string | null;
}

export interface ProjectEpicEntity extends ProjectEpicSummary {
  summary: string | null;
  owner_emp_id: number | null;
  owner_name: string | null;
  total_issues: number;
  done_issues: number;
  points_total: number;
  points_done: number;
  points_todo: number;
  points_in_progress: number;
  created_at: Date;
  updated_at: Date | null;
}

export interface EpicChildIssueSummary {
  task_id: number;
  task_code: string;
  title: string;
  priority: string;
  stage: string;
  story_points: number | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  sprint_id: number | null;
  sprint_name: string | null;
  start_date: string | null;
  due_date: string | null;
  assignees: Array<{
    employee_id: number;
    name: string;
    avatar_url: string | null;
  }>;
}

export interface ProjectEpicDetailEntity extends ProjectEpicEntity {
  children: EpicChildIssueSummary[];
}
