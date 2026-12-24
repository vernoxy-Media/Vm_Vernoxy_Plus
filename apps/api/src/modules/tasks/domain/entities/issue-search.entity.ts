export type IssueSearchSortBy =
  | 'updated_at'
  | 'created_at'
  | 'due_date'
  | 'priority'
  | 'task_code'
  | 'title'
  | 'stage';

export type IssueSearchSortDir = 'asc' | 'desc';

export type SavedFilterShareScope = 'private' | 'project';

export interface CustomFieldFilterCriterion {
  field_id: number;
  text?: string;
  ids?: number[];
  from?: string | number;
  to?: string | number;
}

export interface IssueSearchCriteria {
  project_id?: number;
  issue_type?: string;
  stage?: string;
  assignee_id?: number;
  reporter_id?: number;
  qa_assignee_id?: number;
  label?: string;
  epic_id?: number;
  sprint_id?: number;
  fix_version_id?: number;
  component_id?: number;
  priority?: string;
  due_from?: string;
  due_to?: string;
  created_from?: string;
  created_to?: string;
  updated_from?: string;
  updated_to?: string;
  watching?: boolean;
  q?: string;
  cf?: CustomFieldFilterCriterion[];
  sort_by?: IssueSearchSortBy;
  sort_dir?: IssueSearchSortDir;
}

export interface IssueSearchQuery extends IssueSearchCriteria {
  page: number;
  page_size: number;
}

export interface IssueSearchAssignee {
  emp_id: number;
  name: string;
  profile_picture: string | null;
}

export interface IssueSearchLabel {
  label_id: number;
  name: string;
  color: string;
}

export interface IssueSearchItem {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  parent_task_id: number | null;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  sprint_id: number | null;
  sprint_name: string | null;
  fix_version_id: number | null;
  fix_version_name: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  story_points: number | null;
  assignees: IssueSearchAssignee[];
  reporter_id: number | null;
  reporter_name: string | null;
  qa_assignee_id: number | null;
  qa_assignee_name: string | null;
  labels: IssueSearchLabel[];
  components: Array<{ component_id: number; name: string }>;
}

export interface IssueSearchPage {
  items: IssueSearchItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface IssueFilterOptions {
  projects: Array<{ project_id: number; project_no: string; project_name: string }>;
  epics: Array<{ epic_id: number; project_id: number; epic_key: string; name: string; color: string }>;
  sprints: Array<{ sprint_id: number; project_id: number; sprint_name: string; status: string }>;
  labels: string[];
  people: Array<{ emp_id: number; name: string; profile_picture: string | null }>;
  fix_versions: Array<{ version_id: number; project_id: number; name: string; status: string }>;
  components: Array<{ component_id: number; project_id: number; name: string }>;
}

export interface SavedFilterEntity {
  filter_id: number;
  name: string;
  owner_emp_id: number;
  owner_name: string | null;
  share_scope: SavedFilterShareScope;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
  criteria: IssueSearchCriteria;
  is_starred: boolean;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at: string | null;
}
