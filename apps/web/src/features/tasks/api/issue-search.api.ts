import { customFetch } from '@vernoxy-pulse/api-client';
import { downloadSalesFile } from '@/features/sales/utils/download';
import { unwrap } from '../utils/my-timer';
import {
  serializeIssueSearchParams,
  type IssueSearchCriteria,
  type IssueSearchState,
} from '../utils/issue-search-params';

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
  assignees: Array<{ emp_id: number; name: string; profile_picture: string | null }>;
  reporter_id: number | null;
  reporter_name: string | null;
  qa_assignee_id: number | null;
  qa_assignee_name: string | null;
  labels: Array<{ label_id: number; name: string; color: string }>;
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

export interface SavedFilterItem {
  filter_id: number;
  name: string;
  owner_emp_id: number;
  owner_name: string | null;
  share_scope: 'private' | 'project';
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

function buildIssueQueryString(state: Partial<IssueSearchState>): string {
  const sp = serializeIssueSearchParams({ ...state, task: undefined });
  if (state.sort_by) sp.set('sort_by', state.sort_by);
  if (state.sort_dir) sp.set('sort_dir', state.sort_dir);
  if (state.page && state.page > 1) sp.set('page', String(state.page));
  if (state.page_size && state.page_size !== 50) sp.set('page_size', String(state.page_size));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function searchIssues(state: Partial<IssueSearchState>): Promise<IssueSearchPage> {
  const qs = buildIssueQueryString(state);
  return unwrap<IssueSearchPage>(await customFetch(`/api/v1/issues${qs}`));
}

export async function fetchIssueFilterOptions(): Promise<IssueFilterOptions> {
  return unwrap<IssueFilterOptions>(await customFetch('/api/v1/issues/filters/options'));
}

export async function exportIssuesFile(
  criteria: IssueSearchCriteria,
  format: 'xlsx' | 'csv',
): Promise<void> {
  const sp = serializeIssueSearchParams(criteria);
  if (criteria.sort_by) sp.set('sort_by', criteria.sort_by);
  if (criteria.sort_dir) sp.set('sort_dir', criteria.sort_dir);
  sp.set('format', format);
  const dateStr = new Date().toISOString().slice(0, 10);
  await downloadSalesFile(`/api/v1/issues/export?${sp.toString()}`, {
    fallbackFilename: `issues-${dateStr}.${format}`,
  });
}

export async function fetchSavedFilters(): Promise<SavedFilterItem[]> {
  return unwrap<SavedFilterItem[]>(await customFetch('/api/v1/saved-filters'));
}

export async function createSavedFilter(payload: {
  name: string;
  share_scope: 'private' | 'project';
  project_id?: number | null;
  criteria: IssueSearchCriteria;
}): Promise<SavedFilterItem> {
  return unwrap<SavedFilterItem>(
    await customFetch('/api/v1/saved-filters', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  );
}

export async function updateSavedFilter(
  filterId: number,
  payload: {
    name?: string;
    share_scope?: 'private' | 'project';
    project_id?: number | null;
    criteria?: IssueSearchCriteria;
  },
): Promise<SavedFilterItem> {
  return unwrap<SavedFilterItem>(
    await customFetch(`/api/v1/saved-filters/${filterId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  );
}

export async function deleteSavedFilter(filterId: number): Promise<void> {
  await customFetch(`/api/v1/saved-filters/${filterId}`, {
    method: 'DELETE',
  });
}

export async function setSavedFilterStar(
  filterId: number,
  starred: boolean,
): Promise<{ filter_id: number; is_starred: boolean }> {
  return unwrap<{ filter_id: number; is_starred: boolean }>(
    await customFetch(`/api/v1/saved-filters/${filterId}/star`, {
      method: 'POST',
      body: JSON.stringify({ starred }),
    }),
  );
}
