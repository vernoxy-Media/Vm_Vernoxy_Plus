export type TaskLinkDirection = 'outward' | 'inward';

export interface TaskLinkTypeEntity {
  link_type_id: number;
  code: string;
  label: string;
  label_inward: string | null;
  is_symmetric: boolean;
}

export interface TaskLinkCounterpartAssignee {
  employee_id: number;
  name: string;
  avatar_url: string | null;
}

export interface TaskLinkCounterpartSummary {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id?: number | null;
  issue_type_code?: string | null;
  issue_type_label?: string | null;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
  assignees: TaskLinkCounterpartAssignee[];
}

export interface TaskLinkItemEntity {
  task_link_id: number;
  link_type_id: number;
  link_type_code: string;
  direction: TaskLinkDirection;
  label: string;
  linked_task: TaskLinkCounterpartSummary;
  created_at: Date;
  created_by: number | null;
}

export interface TaskLinkGroupEntity {
  label: string;
  link_type_id: number;
  link_type_code: string;
  direction: TaskLinkDirection;
  links: TaskLinkItemEntity[];
}

export interface TaskLinkListResult {
  groups: TaskLinkGroupEntity[];
  can_manage: boolean;
}

export interface TaskSearchResultEntity {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id?: number | null;
  issue_type_code?: string | null;
  issue_type_label?: string | null;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
}
