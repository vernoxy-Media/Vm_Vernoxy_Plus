export type ProjectVersionStatus = 'unreleased' | 'released' | 'archived';

export interface VersionProgressStats {
  total_issues: number;
  done_issues: number;
  in_progress_issues: number;
  todo_issues: number;
  unresolved_issues: number;
  total_points: number;
  done_points: number;
  in_progress_points: number;
  todo_points: number;
}

export interface ProjectVersionEntity {
  version_id: number;
  project_id: number;
  name: string;
  description: string | null;
  start_date: string | null;
  release_date: string | null;
  status: ProjectVersionStatus;
  released_at: string | null;
  released_by: number | null;
  released_by_name: string | null;
  is_overdue: boolean;
  progress: VersionProgressStats;
  created_at: string;
  updated_at: string | null;
}

export interface ReleaseNoteIssueItem {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_code: string;
  issue_type_label: string;
  story_points: number | null;
  assignees: Array<{ emp_id: number; name: string }>;
  epic_key: string | null;
  epic_name: string | null;
}

export interface ReleaseNotesResult {
  version: ProjectVersionEntity;
  groups: {
    story: ReleaseNoteIssueItem[];
    task: ReleaseNoteIssueItem[];
    bug: ReleaseNoteIssueItem[];
  };
  markdown: string;
}
