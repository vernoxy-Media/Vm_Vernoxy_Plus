import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearIssueSearchCriteria,
  countActiveIssueFilters,
  DEFAULT_PAGE_SIZE,
  parseIssueSearchParams,
  serializeIssueSearchParams,
} from './issue-search-params';

describe('issue-search-params', () => {
  it('parses defaults and filters from query string', () => {
    const empty = parseIssueSearchParams('');
    assert.deepEqual(empty, {
      sort_by: 'updated_at',
      sort_dir: 'desc',
      page: 1,
      page_size: DEFAULT_PAGE_SIZE,
    });

    const parsed = parseIssueSearchParams(
      '?project_id=12&issue_type=bug&stage=in_qa&assignee_id=4&watching=true&q=timeout&sort_by=priority&sort_dir=asc&page=3',
    );
    assert.equal(parsed.project_id, 12);
    assert.equal(parsed.issue_type, 'bug');
    assert.equal(parsed.stage, 'in_qa');
    assert.equal(parsed.assignee_id, 4);
    assert.equal(parsed.watching, true);
    assert.equal(parsed.q, 'timeout');
    assert.equal(parsed.sort_by, 'priority');
    assert.equal(parsed.sort_dir, 'asc');
    assert.equal(parsed.page, 3);
  });

  it('roundtrips criteria through serializeIssueSearchParams and omits defaults', () => {
    const sp = serializeIssueSearchParams({
      project_id: 5,
      label: 'frontend',
      due_from: '2026-12-01',
      due_to: '2026-12-15',
      sort_by: 'updated_at',
      sort_dir: 'desc',
      page: 1,
      page_size: 50,
    });
    assert.equal(sp.get('project_id'), '5');
    assert.equal(sp.get('label'), 'frontend');
    assert.equal(sp.get('sort_by'), null);
    assert.equal(sp.get('page'), null);

    const parsedAgain = parseIssueSearchParams(sp);
    assert.equal(parsedAgain.project_id, 5);
    assert.equal(parsedAgain.due_from, '2026-12-01');
    assert.equal(parsedAgain.due_to, '2026-12-15');
  });

  it('counts active filters and clears while keeping sort & page_size', () => {
    const state = parseIssueSearchParams(
      '?q=bug&due_from=2026-12-01&due_to=2026-12-10&watching=true&sort_by=title&sort_dir=asc&page=4&task=42',
    );
    assert.equal(countActiveIssueFilters(state), 3);

    const cleared = clearIssueSearchCriteria(state);
    assert.equal(countActiveIssueFilters(cleared), 0);
    assert.equal(cleared.page, 1);
    assert.equal(cleared.sort_by, 'title');
    assert.equal(cleared.sort_dir, 'asc');
    assert.equal(cleared.task, '42');
  });
});
