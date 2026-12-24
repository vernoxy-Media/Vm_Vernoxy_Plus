import {
  IssueSearchCriteria,
  IssueSearchQuery,
  IssueSearchSortBy,
  IssueSearchSortDir,
  SavedFilterShareScope,
} from '../entities/issue-search.entity';
import {
  IssueSearchValidationError,
  SavedFilterValidationError,
} from '../errors/task.errors';

export const DEFAULT_ISSUE_PAGE_SIZE = 50;
export const MAX_ISSUE_PAGE_SIZE = 100;
export const MAX_EXPORT_ROWS = 2000;
export const MAX_SAVED_FILTER_NAME = 100;

const VALID_SORT_BY = new Set<IssueSearchSortBy>([
  'updated_at',
  'created_at',
  'due_date',
  'priority',
  'task_code',
  'title',
  'stage',
]);

const VALID_STAGES = new Set([
  'assigned',
  'in_progress',
  'in_qa',
  'hold',
  'requested',
  'completed',
]);

const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const VALID_ISSUE_TYPES = new Set(['story', 'task', 'bug', 'subtask']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanPositiveInt(val: unknown, label: string): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    throw new IssueSearchValidationError(`${label} must be a positive integer.`);
  }
  return n;
}

function cleanDate(val: unknown, label: string): string | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val !== 'string' || !DATE_RE.test(val.trim())) {
    throw new IssueSearchValidationError(`${label} must be YYYY-MM-DD.`);
  }
  const s = val.trim();
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new IssueSearchValidationError(`${label} is not a valid calendar date.`);
  }
  return s;
}

function assertDateRange(from: string | undefined, to: string | undefined, label: string): void {
  if (from && to && from > to) {
    throw new IssueSearchValidationError(`${label} start date cannot be after end date.`);
  }
}

export function normalizeIssueSearchCriteria(raw: Record<string, unknown>): IssueSearchCriteria {
  const project_id = cleanPositiveInt(raw.project_id, 'project_id');
  const assignee_id = cleanPositiveInt(raw.assignee_id, 'assignee_id');
  const reporter_id = cleanPositiveInt(raw.reporter_id, 'reporter_id');
  const qa_assignee_id = cleanPositiveInt(raw.qa_assignee_id, 'qa_assignee_id');
  const epic_id = cleanPositiveInt(raw.epic_id, 'epic_id');
  const sprint_id = cleanPositiveInt(raw.sprint_id, 'sprint_id');
  const fix_version_id = cleanPositiveInt(raw.fix_version_id, 'fix_version_id');
  const component_id = cleanPositiveInt(raw.component_id, 'component_id');

  let issue_type: string | undefined;
  if (typeof raw.issue_type === 'string' && raw.issue_type.trim()) {
    const it = raw.issue_type.trim().toLowerCase();
    if (!VALID_ISSUE_TYPES.has(it)) {
      throw new IssueSearchValidationError('Invalid issue_type filter.');
    }
    issue_type = it;
  }

  let stage: string | undefined;
  if (typeof raw.stage === 'string' && raw.stage.trim()) {
    const st = raw.stage.trim().toLowerCase();
    if (!VALID_STAGES.has(st)) {
      throw new IssueSearchValidationError('Invalid stage filter.');
    }
    stage = st;
  }

  let priority: string | undefined;
  if (typeof raw.priority === 'string' && raw.priority.trim()) {
    const pr = raw.priority.trim().toLowerCase();
    if (!VALID_PRIORITIES.has(pr)) {
      throw new IssueSearchValidationError('Invalid priority filter.');
    }
    priority = pr;
  }

  const label =
    typeof raw.label === 'string' && raw.label.trim()
      ? raw.label.replace(/\0/g, '').trim().slice(0, 60)
      : undefined;

  const q =
    typeof raw.q === 'string' && raw.q.trim()
      ? raw.q.replace(/\0/g, '').trim().slice(0, 200)
      : undefined;

  const due_from = cleanDate(raw.due_from, 'due_from');
  const due_to = cleanDate(raw.due_to, 'due_to');
  assertDateRange(due_from, due_to, 'Due date');

  const created_from = cleanDate(raw.created_from, 'created_from');
  const created_to = cleanDate(raw.created_to, 'created_to');
  assertDateRange(created_from, created_to, 'Created date');

  const updated_from = cleanDate(raw.updated_from, 'updated_from');
  const updated_to = cleanDate(raw.updated_to, 'updated_to');
  assertDateRange(updated_from, updated_to, 'Updated date');

  const watching = raw.watching === true || raw.watching === 'true' || raw.watching === '1' ? true : undefined;

  let sort_by: IssueSearchSortBy = 'updated_at';
  if (typeof raw.sort_by === 'string' && raw.sort_by.trim()) {
    const sb = raw.sort_by.trim() as IssueSearchSortBy;
    if (!VALID_SORT_BY.has(sb)) {
      throw new IssueSearchValidationError('Invalid sort_by column.');
    }
    sort_by = sb;
  }

  let sort_dir: IssueSearchSortDir = 'desc';
  if (typeof raw.sort_dir === 'string' && raw.sort_dir.trim()) {
    const sd = raw.sort_dir.trim().toLowerCase();
    if (sd !== 'asc' && sd !== 'desc') {
      throw new IssueSearchValidationError('sort_dir must be asc or desc.');
    }
    sort_dir = sd;
  }

  const out: IssueSearchCriteria = { sort_by, sort_dir };
  if (project_id !== undefined) out.project_id = project_id;
  if (issue_type !== undefined) out.issue_type = issue_type;
  if (stage !== undefined) out.stage = stage;
  if (assignee_id !== undefined) out.assignee_id = assignee_id;
  if (reporter_id !== undefined) out.reporter_id = reporter_id;
  if (qa_assignee_id !== undefined) out.qa_assignee_id = qa_assignee_id;
  if (label !== undefined) out.label = label;
  if (epic_id !== undefined) out.epic_id = epic_id;
  if (sprint_id !== undefined) out.sprint_id = sprint_id;
  if (fix_version_id !== undefined) out.fix_version_id = fix_version_id;
  if (component_id !== undefined) out.component_id = component_id;
  if (priority !== undefined) out.priority = priority;
  if (due_from !== undefined) out.due_from = due_from;
  if (due_to !== undefined) out.due_to = due_to;
  if (created_from !== undefined) out.created_from = created_from;
  if (created_to !== undefined) out.created_to = created_to;
  if (updated_from !== undefined) out.updated_from = updated_from;
  if (updated_to !== undefined) out.updated_to = updated_to;
  if (watching) out.watching = true;
  if (q !== undefined) out.q = q;
  if (raw.cf !== undefined && raw.cf !== null && raw.cf !== '') {
    let parsedCf: unknown = raw.cf;
    if (typeof raw.cf === 'string') {
      try {
        parsedCf = JSON.parse(raw.cf);
      } catch {
        throw new IssueSearchValidationError('Invalid cf filter JSON.');
      }
    }
    const items = Array.isArray(parsedCf) ? parsedCf : [];
    const cfOut: NonNullable<IssueSearchCriteria['cf']> = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const fieldId = Number(rec.field_id);
      if (!Number.isInteger(fieldId) || fieldId <= 0) continue;
      const text = typeof rec.text === 'string' && rec.text.trim() ? rec.text.trim() : undefined;
      const ids = Array.isArray(rec.ids)
        ? rec.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : undefined;
      const from = rec.from !== undefined && rec.from !== '' && rec.from !== null ? (rec.from as string | number) : undefined;
      const to = rec.to !== undefined && rec.to !== '' && rec.to !== null ? (rec.to as string | number) : undefined;
      if (text !== undefined || (ids && ids.length > 0) || from !== undefined || to !== undefined) {
        cfOut.push({ field_id: fieldId, text, ids, from, to });
      }
    }
    if (cfOut.length > 0) out.cf = cfOut;
  }
  return out;
}

export function normalizeIssueSearchQuery(raw: Record<string, unknown>): IssueSearchQuery {
  const criteria = normalizeIssueSearchCriteria(raw);
  const rawPage = raw.page === undefined || raw.page === '' ? 1 : Number(raw.page);
  const rawPageSize =
    raw.page_size === undefined || raw.page_size === '' ? DEFAULT_ISSUE_PAGE_SIZE : Number(raw.page_size);

  if (!Number.isInteger(rawPage) || rawPage < 1) {
    throw new IssueSearchValidationError('page must be a positive integer.');
  }
  if (!Number.isInteger(rawPageSize) || rawPageSize < 1 || rawPageSize > MAX_ISSUE_PAGE_SIZE) {
    throw new IssueSearchValidationError(`page_size must be between 1 and ${MAX_ISSUE_PAGE_SIZE}.`);
  }

  return {
    ...criteria,
    page: rawPage,
    page_size: rawPageSize,
  };
}

export function validateSavedFilterName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new SavedFilterValidationError('Filter name is required.');
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (!trimmed) {
    throw new SavedFilterValidationError('Filter name cannot be empty.');
  }
  if (trimmed.length > MAX_SAVED_FILTER_NAME) {
    throw new SavedFilterValidationError(`Filter name cannot exceed ${MAX_SAVED_FILTER_NAME} characters.`);
  }
  return trimmed;
}

export function validateSavedFilterScope(
  shareScope: unknown,
  projectId: unknown,
): { share_scope: SavedFilterShareScope; project_id: number | null } {
  const scope = (typeof shareScope === 'string' ? shareScope.trim().toLowerCase() : 'private') as SavedFilterShareScope;
  if (scope !== 'private' && scope !== 'project') {
    throw new SavedFilterValidationError('share_scope must be private or project.');
  }
  if (scope === 'private') {
    if (projectId !== undefined && projectId !== null && projectId !== '') {
      throw new SavedFilterValidationError('Private filters cannot have a project_id.');
    }
    return { share_scope: 'private', project_id: null };
  }
  const pid = Number(projectId);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new SavedFilterValidationError('project_id is required when share_scope is project.');
  }
  return { share_scope: 'project', project_id: pid };
}

export function canViewSavedFilter(ctx: {
  ownerEmpId: number;
  shareScope: SavedFilterShareScope;
  projectId: number | null;
  actorEmpId: number;
  isAdmin: boolean;
  accessibleProjectIds: ReadonlySet<number>;
}): boolean {
  if (ctx.shareScope === 'private') {
    return ctx.ownerEmpId === ctx.actorEmpId;
  }
  if (ctx.isAdmin) return true;
  if (ctx.ownerEmpId === ctx.actorEmpId && ctx.projectId !== null && ctx.accessibleProjectIds.has(ctx.projectId)) {
    return true;
  }
  return ctx.projectId !== null && ctx.accessibleProjectIds.has(ctx.projectId);
}

export function canEditSavedFilter(ownerEmpId: number, actorEmpId: number): boolean {
  return ownerEmpId === actorEmpId;
}

export function canDeleteSavedFilter(
  ownerEmpId: number,
  actorEmpId: number,
  isAdmin: boolean,
): boolean {
  return isAdmin || ownerEmpId === actorEmpId;
}
