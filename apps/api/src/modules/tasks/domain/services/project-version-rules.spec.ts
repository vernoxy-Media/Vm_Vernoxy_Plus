import {
  computeIsVersionOverdue,
  computeVersionProgress,
  formatReleaseNotesMarkdown,
  groupReleaseNotesIssues,
  validateVersionDates,
  validateVersionName,
} from './project-version-rules';
import { ProjectVersionValidationError } from '../errors/task.errors';

describe('project-version-rules', () => {
  it('validates version names and date ordering', () => {
    expect(validateVersionName('  v1.4.0  ')).toBe('v1.4.0');
    expect(() => validateVersionName('   ')).toThrow(ProjectVersionValidationError);
    expect(() => validateVersionDates('2026-12-20', '2026-12-10')).toThrow(
      ProjectVersionValidationError,
    );
  });

  it('computes progress counting parent issues only (counts & story points)', () => {
    const stats = computeVersionProgress([
      { parent_task_id: null, stage: 'completed', story_points: 5 },
      { parent_task_id: null, stage: 'in_progress', story_points: 3 },
      { parent_task_id: null, stage: 'in_qa', story_points: 2.5 },
      { parent_task_id: null, stage: 'assigned', story_points: 1 },
      { parent_task_id: 99, stage: 'completed', story_points: 8 },
    ]);

    expect(stats).toEqual({
      total_issues: 4,
      done_issues: 1,
      in_progress_issues: 2,
      todo_issues: 1,
      unresolved_issues: 3,
      total_points: 11.5,
      done_points: 5,
      in_progress_points: 5.5,
      todo_points: 1,
    });
  });

  it('flags overdue only when unreleased and past release_date', () => {
    expect(computeIsVersionOverdue('unreleased', '2026-12-10', '2026-12-17')).toBe(true);
    expect(computeIsVersionOverdue('unreleased', '2026-12-17', '2026-12-17')).toBe(false);
    expect(computeIsVersionOverdue('released', '2026-12-10', '2026-12-17')).toBe(false);
    expect(computeIsVersionOverdue('archived', '2026-12-10', '2026-12-17')).toBe(false);
  });

  it('groups release notes into Story / Task / Bug and formats Markdown', () => {
    const groups = groupReleaseNotesIssues([
      {
        task_id: 1,
        task_code: 'PRJ-1',
        title: 'User signup story',
        stage: 'completed',
        priority: 'high',
        issue_type_code: 'story',
        issue_type_label: 'Story',
        story_points: 5,
        assignees: [{ emp_id: 1, name: 'Alice' }],
        epic_key: null,
        epic_name: null,
      },
      {
        task_id: 2,
        task_code: 'PRJ-2',
        title: 'Fix login crash',
        stage: 'completed',
        priority: 'critical',
        issue_type_code: 'bug',
        issue_type_label: 'Bug',
        story_points: null,
        assignees: [],
        epic_key: null,
        epic_name: null,
      },
      {
        task_id: 3,
        task_code: 'PRJ-3',
        title: 'Add index',
        stage: 'in_progress',
        priority: 'medium',
        issue_type_code: 'task',
        issue_type_label: 'Task',
        story_points: 2,
        assignees: [],
        epic_key: null,
        epic_name: null,
      },
    ]);

    expect(groups.story).toHaveLength(1);
    expect(groups.task).toHaveLength(1);
    expect(groups.bug).toHaveLength(1);

    const md = formatReleaseNotesMarkdown(
      {
        name: 'v2.0',
        status: 'released',
        release_date: '2026-12-17',
        released_at: '2026-12-17T12:00:00Z',
        description: 'Major release',
      },
      groups,
    );
    expect(md).toContain('# Release Notes — v2.0');
    expect(md).toContain('## Stories (1)');
    expect(md).toContain('## Tasks (1)');
    expect(md).toContain('## Bugs (1)');
    expect(md).toContain('PRJ-1');
    expect(md).toContain('PRJ-2');
    expect(md).toContain('PRJ-3');
  });
});
