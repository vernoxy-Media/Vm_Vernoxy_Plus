export type DerivedIssueTypeCode = 'story' | 'task' | 'bug' | 'subtask' | (string & {});

export interface ResolvedIssueType {
  issue_type_id: number | null;
  issue_type_code: DerivedIssueTypeCode;
  issue_type_label: string;
}

export interface IssueTypeInput {
  parentTaskId?: number | null;
  issueTypeId?: number | null;
  lookupCode?: string | null;
  lookupLabel?: string | null;
}

/**
 * Resolves the Jira issue type for any task or sub-task.
 * - Rows with `parentTaskId` are always derived as `subtask` (`Sub-task`).
 * - Parent rows without `issueTypeId` default to `task` (`Task`).
 */
export function resolveDerivedIssueType(input: IssueTypeInput): ResolvedIssueType {
  if (input.parentTaskId != null) {
    return {
      issue_type_id: null,
      issue_type_code: 'subtask',
      issue_type_label: 'Sub-task',
    };
  }
  if (input.issueTypeId != null && input.lookupCode) {
    return {
      issue_type_id: input.issueTypeId,
      issue_type_code: input.lookupCode,
      issue_type_label: input.lookupLabel?.trim() || capitalizeCode(input.lookupCode),
    };
  }
  return {
    issue_type_id: null,
    issue_type_code: 'task',
    issue_type_label: 'Task',
  };
}

function capitalizeCode(code: string): string {
  const clean = code.trim();
  if (!clean) return 'Task';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Formats an `activity_logs` summary note when a task's issue type changes.
 * Returns null when the effective display label did not change.
 */
export function formatIssueTypeHistory(
  prevLabel: string | null | undefined,
  nextLabel: string | null | undefined,
): string | null {
  const prev = prevLabel?.trim() || 'Task';
  const next = nextLabel?.trim() || 'Task';
  if (prev === next) return null;
  return `Issue type: ${prev} → ${next}`;
}

export function canSetExplicitIssueType(parentTaskId: number | null | undefined): boolean {
  return parentTaskId == null;
}
