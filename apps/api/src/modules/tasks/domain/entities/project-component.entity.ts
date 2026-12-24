export type DefaultAssigneeRule = 'none' | 'component_lead' | 'project_lead';

export interface TaskComponentSummary {
  component_id: number;
  name: string;
}

export interface ProjectComponentEntity {
  component_id: number;
  project_id: number;
  name: string;
  description: string | null;
  lead_emp_id: number | null;
  lead_name: string | null;
  lead_avatar: string | null;
  default_assignee: DefaultAssigneeRule;
  issue_count: number;
  created_at: string;
  updated_at: string | null;
}
