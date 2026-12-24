import {
  ProjectVersionEntity,
  ProjectVersionStatus,
  ReleaseNoteIssueItem,
  VersionProgressStats,
} from '../entities/project-version.entity';
import { ProjectVersionValidationError } from '../errors/task.errors';

export const MAX_VERSION_NAME = 100;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateVersionName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ProjectVersionValidationError('Version name is required.');
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (!trimmed) {
    throw new ProjectVersionValidationError('Version name cannot be empty.');
  }
  if (trimmed.length > MAX_VERSION_NAME) {
    throw new ProjectVersionValidationError(
      `Version name cannot exceed ${MAX_VERSION_NAME} characters.`,
    );
  }
  return trimmed;
}

export function normalizeVersionDate(raw: unknown, label: string): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !DATE_RE.test(raw.trim())) {
    throw new ProjectVersionValidationError(`${label} must be YYYY-MM-DD.`);
  }
  const s = raw.trim();
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new ProjectVersionValidationError(`${label} is not a valid calendar date.`);
  }
  return s;
}

export function validateVersionDates(
  startDate: string | null | undefined,
  releaseDate: string | null | undefined,
): void {
  if (startDate && releaseDate && startDate > releaseDate) {
    throw new ProjectVersionValidationError(
      'Start date cannot be after release date.',
    );
  }
}

export function validateVersionStatus(raw: unknown): ProjectVersionStatus {
  if (raw !== 'unreleased' && raw !== 'released' && raw !== 'archived') {
    throw new ProjectVersionValidationError(
      'Version status must be unreleased, released, or archived.',
    );
  }
  return raw;
}

export function computeIsVersionOverdue(
  status: ProjectVersionStatus,
  releaseDate: string | null,
  todayIso: string,
): boolean {
  return status === 'unreleased' && releaseDate !== null && releaseDate < todayIso;
}

export function computeVersionProgress(
  tasks: Array<{
    parent_task_id: number | null;
    stage: string;
    story_points: number | null;
  }>,
): VersionProgressStats {
  let total_issues = 0;
  let done_issues = 0;
  let in_progress_issues = 0;
  let todo_issues = 0;
  let total_points = 0;
  let done_points = 0;
  let in_progress_points = 0;
  let todo_points = 0;

  for (const t of tasks) {
    // Answer 3: fix version progress counts top-level (parent) issues only
    if (t.parent_task_id !== null) continue;
    const pts = Number.isFinite(Number(t.story_points)) && t.story_points !== null ? Number(t.story_points) : 0;
    total_issues += 1;
    total_points = Math.round((total_points + pts) * 10) / 10;

    if (t.stage === 'completed') {
      done_issues += 1;
      done_points = Math.round((done_points + pts) * 10) / 10;
    } else if (t.stage === 'assigned') {
      todo_issues += 1;
      todo_points = Math.round((todo_points + pts) * 10) / 10;
    } else {
      // in_progress, in_qa, hold, requested
      in_progress_issues += 1;
      in_progress_points = Math.round((in_progress_points + pts) * 10) / 10;
    }
  }

  return {
    total_issues,
    done_issues,
    in_progress_issues,
    todo_issues,
    unresolved_issues: total_issues - done_issues,
    total_points,
    done_points,
    in_progress_points,
    todo_points,
  };
}

export function groupReleaseNotesIssues(items: ReleaseNoteIssueItem[]): {
  story: ReleaseNoteIssueItem[];
  task: ReleaseNoteIssueItem[];
  bug: ReleaseNoteIssueItem[];
} {
  const story: ReleaseNoteIssueItem[] = [];
  const task: ReleaseNoteIssueItem[] = [];
  const bug: ReleaseNoteIssueItem[] = [];

  for (const item of items) {
    const code = (item.issue_type_code || 'task').toLowerCase();
    if (code === 'story') story.push(item);
    else if (code === 'bug') bug.push(item);
    else task.push(item);
  }

  return { story, task, bug };
}

export function formatReleaseNotesMarkdown(
  version: Pick<ProjectVersionEntity, 'name' | 'status' | 'release_date' | 'released_at' | 'description'>,
  groups: { story: ReleaseNoteIssueItem[]; task: ReleaseNoteIssueItem[]; bug: ReleaseNoteIssueItem[] },
): string {
  const dateLabel = version.released_at
    ? version.released_at.slice(0, 10)
    : version.release_date ?? 'Unscheduled';
  const lines: string[] = [
    `# Release Notes — ${version.name}`,
    `Status: **${version.status}** | Release date: **${dateLabel}**`,
  ];
  if (version.description) {
    lines.push('', version.description);
  }

  const sections: Array<[string, ReleaseNoteIssueItem[]]> = [
    ['Stories', groups.story],
    ['Tasks', groups.task],
    ['Bugs', groups.bug],
  ];

  for (const [heading, list] of sections) {
    if (list.length === 0) continue;
    lines.push('', `## ${heading} (${list.length})`);
    for (const item of list) {
      const sp = item.story_points !== null ? ` (${item.story_points} pts)` : '';
      lines.push(`- **${item.task_code}**: ${item.title} [${item.stage}]${sp}`);
    }
  }

  if (groups.story.length + groups.task.length + groups.bug.length === 0) {
    lines.push('', '_No issues assigned to this version._');
  }

  return lines.join('\n');
}
