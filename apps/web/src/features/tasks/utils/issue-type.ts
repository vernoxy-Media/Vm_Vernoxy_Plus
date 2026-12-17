export type IssueTypeCode = 'story' | 'task' | 'bug' | 'subtask' | (string & {});

export interface IssueTypeMeta {
  code: IssueTypeCode;
  label: string;
  color: string;
  bg: string;
  border: string;
  text: string;
}

export const ISSUE_TYPE_FILTER_OPTIONS: ReadonlyArray<{ value: IssueTypeCode; label: string }> = [
  { value: 'story', label: 'Story' },
  { value: 'task', label: 'Task' },
  { value: 'bug', label: 'Bug' },
  { value: 'subtask', label: 'Sub-task' },
];

export function getIssueTypeMeta(input?: {
  code?: string | null;
  label?: string | null;
  parentTaskId?: number | null;
}): IssueTypeMeta {
  if (input?.parentTaskId != null || input?.code?.toLowerCase() === 'subtask') {
    return {
      code: 'subtask',
      label: 'Sub-task',
      color: '#4BADE8',
      bg: '#E9F2FF',
      border: '#CCE0FF',
      text: '#0C66E4',
    };
  }

  const normalized = input?.code?.trim().toLowerCase() || 'task';
  if (normalized === 'story') {
    return {
      code: 'story',
      label: input?.label?.trim() || 'Story',
      color: '#36B37E',
      bg: '#DCFFF1',
      border: '#BAF3DB',
      text: '#216E4E',
    };
  }

  if (normalized === 'bug') {
    return {
      code: 'bug',
      label: input?.label?.trim() || 'Bug',
      color: '#E5493A',
      bg: '#FFECEB',
      border: '#FFD5D2',
      text: '#AE2E24',
    };
  }

  return {
    code: 'task',
    label: input?.label?.trim() || 'Task',
    color: '#4BADE8',
    bg: '#E9F2FF',
    border: '#CCE0FF',
    text: '#0055CC',
  };
}

export function findDefaultTaskIssueTypeId(
  options: ReadonlyArray<{ id: number; code: string }>,
): number | undefined {
  return options.find((opt) => opt.code.trim().toLowerCase() === 'task')?.id;
}
