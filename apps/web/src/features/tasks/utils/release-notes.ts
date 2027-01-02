export type VersionStatus = 'unreleased' | 'released' | 'archived';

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

export interface ProjectVersionItem {
  version_id: number;
  project_id: number;
  name: string;
  description: string | null;
  start_date: string | null;
  release_date: string | null;
  status: VersionStatus;
  released_at: string | null;
  released_by: number | null;
  released_by_name: string | null;
  is_overdue: boolean;
  progress: VersionProgressStats;
  created_at: string;
  updated_at: string | null;
}

export interface ReleaseNoteIssue {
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

export interface ReleaseNotesData {
  version: ProjectVersionItem;
  groups: {
    story: ReleaseNoteIssue[];
    task: ReleaseNoteIssue[];
    bug: ReleaseNoteIssue[];
  };
  markdown: string;
}

export interface VersionProgressSegments {
  donePct: number;
  inProgressPct: number;
  todoPct: number;
  total: number;
}

export function computeProgressSegments(
  progress: VersionProgressStats,
  mode: 'issues' | 'points',
): VersionProgressSegments {
  const total = mode === 'points' ? progress.total_points : progress.total_issues;
  if (!total || total <= 0) {
    return { donePct: 0, inProgressPct: 0, todoPct: 0, total: 0 };
  }
  const done = mode === 'points' ? progress.done_points : progress.done_issues;
  const inProg = mode === 'points' ? progress.in_progress_points : progress.in_progress_issues;
  const todo = mode === 'points' ? progress.todo_points : progress.todo_issues;
  return {
    donePct: Math.round((done / total) * 1000) / 10,
    inProgressPct: Math.round((inProg / total) * 1000) / 10,
    todoPct: Math.round((todo / total) * 1000) / 10,
    total,
  };
}

/** Both dates are YYYY-MM-DD (a time part is ignored). */
export function isAfterDeadline(releaseDate?: string | null, deadline?: string | null): boolean {
  return Boolean(releaseDate && deadline && releaseDate.slice(0, 10) > deadline.slice(0, 10));
}

export const VERSION_STATUS_META: Record<
  VersionStatus,
  { label: string; badgeClass: string }
> = {
  unreleased: {
    label: 'UNRELEASED',
    badgeClass: 'bg-[#DEEBFF] text-[#0747A6]',
  },
  released: {
    label: 'RELEASED',
    badgeClass: 'bg-[#E3FCEF] text-[#006644]',
  },
  archived: {
    label: 'ARCHIVED',
    badgeClass: 'bg-[#EBECF0] text-[#42526E]',
  },
};

export function groupIssuesForReleaseNotes(
  items: ReleaseNoteIssue[],
): { story: ReleaseNoteIssue[]; task: ReleaseNoteIssue[]; bug: ReleaseNoteIssue[] } {
  const story: ReleaseNoteIssue[] = [];
  const task: ReleaseNoteIssue[] = [];
  const bug: ReleaseNoteIssue[] = [];
  for (const item of items) {
    const code = (item.issue_type_code || 'task').toLowerCase();
    if (code === 'story') story.push(item);
    else if (code === 'bug') bug.push(item);
    else task.push(item);
  }
  return { story, task, bug };
}
