import {
  canSetExplicitIssueType,
  formatIssueTypeHistory,
  resolveDerivedIssueType,
} from './issue-type-rules';

describe('issue-type-rules', () => {
  it('derives Sub-task when parentTaskId is present even if lookup info is passed', () => {
    expect(
      resolveDerivedIssueType({
        parentTaskId: 42,
        issueTypeId: 10,
        lookupCode: 'story',
        lookupLabel: 'Story',
      }),
    ).toEqual({
      issue_type_id: null,
      issue_type_code: 'subtask',
      issue_type_label: 'Sub-task',
    });
  });

  it('defaults parent tasks with NULL issue_type_id to Task', () => {
    expect(
      resolveDerivedIssueType({
        parentTaskId: null,
        issueTypeId: null,
        lookupCode: null,
        lookupLabel: null,
      }),
    ).toEqual({
      issue_type_id: null,
      issue_type_code: 'task',
      issue_type_label: 'Task',
    });
  });

  it('resolves explicit Story / Bug lookup rows for parent tasks', () => {
    expect(
      resolveDerivedIssueType({
        parentTaskId: null,
        issueTypeId: 101,
        lookupCode: 'story',
        lookupLabel: 'Story',
      }),
    ).toEqual({
      issue_type_id: 101,
      issue_type_code: 'story',
      issue_type_label: 'Story',
    });
  });

  it('formats issue type history only when effective label changes', () => {
    expect(formatIssueTypeHistory('Task', 'Story')).toBe('Issue type: Task → Story');
    expect(formatIssueTypeHistory(null, 'Bug')).toBe('Issue type: Task → Bug');
    expect(formatIssueTypeHistory(null, 'Task')).toBeNull();
    expect(formatIssueTypeHistory('Story', 'Story')).toBeNull();
  });

  it('disallows explicit issue type on sub-tasks', () => {
    expect(canSetExplicitIssueType(null)).toBe(true);
    expect(canSetExplicitIssueType(undefined)).toBe(true);
    expect(canSetExplicitIssueType(99)).toBe(false);
  });
});
