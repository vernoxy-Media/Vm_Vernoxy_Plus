export type IssueSearchSortBy =
  | 'updated_at'
  | 'created_at'
  | 'due_date'
  | 'priority'
  | 'task_code'
  | 'title'
  | 'stage';

export type IssueSearchSortDir = 'asc' | 'desc';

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
  cf?: string;
  sort_by?: IssueSearchSortBy;
  sort_dir?: IssueSearchSortDir;
}

export interface IssueSearchState extends IssueSearchCriteria {
  page: number;
  page_size: number;
  task?: string;
}

export const DEFAULT_PAGE_SIZE = 50;

const VALID_SORT_BY = new Set<IssueSearchSortBy>([
  'updated_at',
  'created_at',
  'due_date',
  'priority',
  'task_code',
  'title',
  'stage',
]);

function readPositiveInt(sp: URLSearchParams, key: string): number | undefined {
  const raw = sp.get(key);
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function readStr(sp: URLSearchParams, key: string): string | undefined {
  const raw = sp.get(key);
  if (!raw || !raw.trim()) return undefined;
  return raw.trim();
}

export function parseIssueSearchParams(search: string | URLSearchParams): IssueSearchState {
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search;

  const sortByRaw = readStr(sp, 'sort_by') as IssueSearchSortBy | undefined;
  const sort_by: IssueSearchSortBy =
    sortByRaw && VALID_SORT_BY.has(sortByRaw) ? sortByRaw : 'updated_at';
  const sortDirRaw = readStr(sp, 'sort_dir')?.toLowerCase();
  const sort_dir: IssueSearchSortDir = sortDirRaw === 'asc' ? 'asc' : 'desc';

  const pageRaw = readPositiveInt(sp, 'page') ?? 1;
  const pageSizeRaw = readPositiveInt(sp, 'page_size') ?? DEFAULT_PAGE_SIZE;

  const out: IssueSearchState = {
    sort_by,
    sort_dir,
    page: pageRaw,
    page_size: Math.min(pageSizeRaw, 100),
  };

  const intFields = [
    'project_id',
    'assignee_id',
    'reporter_id',
    'qa_assignee_id',
    'epic_id',
    'sprint_id',
    'fix_version_id',
    'component_id',
  ] as const;
  for (const key of intFields) {
    const val = readPositiveInt(sp, key);
    if (val !== undefined) out[key] = val;
  }

  const strFields = [
    'issue_type',
    'stage',
    'label',
    'priority',
    'due_from',
    'due_to',
    'created_from',
    'created_to',
    'updated_from',
    'updated_to',
    'q',
    'cf',
    'task',
  ] as const;
  for (const key of strFields) {
    const val = readStr(sp, key);
    if (val !== undefined) out[key] = val;
  }

  const watch = sp.get('watching');
  if (watch === 'true' || watch === '1') {
    out.watching = true;
  }

  return out;
}

export function serializeIssueSearchParams(state: Partial<IssueSearchState>): URLSearchParams {
  const sp = new URLSearchParams();

  const orderedKeys: Array<keyof IssueSearchState> = [
    'q',
    'project_id',
    'issue_type',
    'stage',
    'assignee_id',
    'reporter_id',
    'qa_assignee_id',
    'label',
    'epic_id',
    'sprint_id',
    'fix_version_id',
    'component_id',
    'priority',
    'due_from',
    'due_to',
    'created_from',
    'created_to',
    'updated_from',
    'updated_to',
    'watching',
    'cf',
    'sort_by',
    'sort_dir',
    'page',
    'page_size',
    'task',
  ];

  for (const key of orderedKeys) {
    const val = state[key];
    if (val === undefined || val === null || val === '') continue;
    if (key === 'watching' && val !== true) continue;
    if (key === 'sort_by' && val === 'updated_at') continue;
    if (key === 'sort_dir' && val === 'desc') continue;
    if (key === 'page' && val === 1) continue;
    if (key === 'page_size' && val === DEFAULT_PAGE_SIZE) continue;
    sp.set(key, String(val));
  }

  return sp;
}

export function countActiveIssueFilters(criteria: IssueSearchCriteria): number {
  let count = 0;
  if (criteria.project_id !== undefined) count++;
  if (criteria.issue_type) count++;
  if (criteria.stage) count++;
  if (criteria.assignee_id !== undefined) count++;
  if (criteria.reporter_id !== undefined) count++;
  if (criteria.qa_assignee_id !== undefined) count++;
  if (criteria.label) count++;
  if (criteria.epic_id !== undefined) count++;
  if (criteria.sprint_id !== undefined) count++;
  if (criteria.fix_version_id !== undefined) count++;
  if (criteria.component_id !== undefined) count++;
  if (criteria.priority) count++;
  if (criteria.due_from || criteria.due_to) count++;
  if (criteria.created_from || criteria.created_to) count++;
  if (criteria.updated_from || criteria.updated_to) count++;
  if (criteria.watching) count++;
  if (criteria.q) count++;
  if (criteria.cf) count++;
  return count;
}

export function clearIssueSearchCriteria(state: IssueSearchState): IssueSearchState {
  return {
    sort_by: state.sort_by ?? 'updated_at',
    sort_dir: state.sort_dir ?? 'desc',
    page: 1,
    page_size: state.page_size ?? DEFAULT_PAGE_SIZE,
    ...(state.task ? { task: state.task } : {}),
  };
}
