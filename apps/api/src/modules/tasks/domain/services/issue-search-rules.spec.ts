import {
  canDeleteSavedFilter,
  canEditSavedFilter,
  canViewSavedFilter,
  DEFAULT_ISSUE_PAGE_SIZE,
  MAX_ISSUE_PAGE_SIZE,
  normalizeIssueSearchCriteria,
  normalizeIssueSearchQuery,
  validateSavedFilterName,
  validateSavedFilterScope,
} from './issue-search-rules';
import {
  IssueSearchValidationError,
  SavedFilterValidationError,
} from '../errors/task.errors';

describe('issue-search-rules', () => {
  describe('normalizeIssueSearchCriteria', () => {
    it('applies defaults and normalizes valid filters', () => {
      const result = normalizeIssueSearchCriteria({
        project_id: '12',
        issue_type: 'STORY',
        stage: 'in_progress',
        assignee_id: '5',
        reporter_id: 7,
        qa_assignee_id: '9',
        label: '  backend  ',
        epic_id: '3',
        sprint_id: '4',
        fix_version_id: '8',
        component_id: '2',
        priority: 'High',
        due_from: '2026-12-01',
        due_to: '2026-12-31',
        watching: 'true',
        q: '  auth bug  ',
        sort_by: 'priority',
        sort_dir: 'ASC',
      });

      expect(result).toEqual({
        project_id: 12,
        issue_type: 'story',
        stage: 'in_progress',
        assignee_id: 5,
        reporter_id: 7,
        qa_assignee_id: 9,
        label: 'backend',
        epic_id: 3,
        sprint_id: 4,
        fix_version_id: 8,
        component_id: 2,
        priority: 'high',
        due_from: '2026-12-01',
        due_to: '2026-12-31',
        watching: true,
        q: 'auth bug',
        sort_by: 'priority',
        sort_dir: 'asc',
      });
    });

    it('rejects inverted date ranges and invalid calendar dates', () => {
      expect(() =>
        normalizeIssueSearchCriteria({
          due_from: '2026-12-20',
          due_to: '2026-12-10',
        }),
      ).toThrow(IssueSearchValidationError);

      expect(() =>
        normalizeIssueSearchCriteria({
          created_from: '2026-02-30',
        }),
      ).toThrow(IssueSearchValidationError);
    });

    it('rejects invalid enums and negative IDs', () => {
      expect(() =>
        normalizeIssueSearchCriteria({ project_id: '-1' }),
      ).toThrow(IssueSearchValidationError);

      expect(() =>
        normalizeIssueSearchCriteria({ issue_type: 'epic_invalid' }),
      ).toThrow(IssueSearchValidationError);

      expect(() =>
        normalizeIssueSearchCriteria({ sort_by: 'unknown_col' }),
      ).toThrow(IssueSearchValidationError);
    });
  });

  describe('normalizeIssueSearchQuery', () => {
    it('uses default page=1 and page_size=50', () => {
      const q = normalizeIssueSearchQuery({});
      expect(q.page).toBe(1);
      expect(q.page_size).toBe(DEFAULT_ISSUE_PAGE_SIZE);
    });

    it('enforces page and page_size bounds', () => {
      expect(() => normalizeIssueSearchQuery({ page: 0 })).toThrow(
        IssueSearchValidationError,
      );
      expect(() =>
        normalizeIssueSearchQuery({ page_size: MAX_ISSUE_PAGE_SIZE + 1 }),
      ).toThrow(IssueSearchValidationError);
    });
  });

  describe('saved filter validation and permissions', () => {
    it('validates names and scopes', () => {
      expect(validateSavedFilterName('  My Open Bugs  ')).toBe('My Open Bugs');
      expect(() => validateSavedFilterName('   ')).toThrow(
        SavedFilterValidationError,
      );

      expect(validateSavedFilterScope('private', undefined)).toEqual({
        share_scope: 'private',
        project_id: null,
      });
      expect(validateSavedFilterScope('project', '42')).toEqual({
        share_scope: 'project',
        project_id: 42,
      });
      expect(() => validateSavedFilterScope('private', 1)).toThrow(
        SavedFilterValidationError,
      );
      expect(() => validateSavedFilterScope('project', null)).toThrow(
        SavedFilterValidationError,
      );
    });

    it('enforces private vs project visibility and owner/admin rules', () => {
      expect(
        canViewSavedFilter({
          ownerEmpId: 10,
          shareScope: 'private',
          projectId: null,
          actorEmpId: 10,
          isAdmin: false,
          accessibleProjectIds: new Set([1]),
        }),
      ).toBe(true);

      expect(
        canViewSavedFilter({
          ownerEmpId: 10,
          shareScope: 'private',
          projectId: null,
          actorEmpId: 11,
          isAdmin: true,
          accessibleProjectIds: new Set([1]),
        }),
      ).toBe(false);

      expect(
        canViewSavedFilter({
          ownerEmpId: 10,
          shareScope: 'project',
          projectId: 5,
          actorEmpId: 11,
          isAdmin: false,
          accessibleProjectIds: new Set([5]),
        }),
      ).toBe(true);

      expect(
        canViewSavedFilter({
          ownerEmpId: 10,
          shareScope: 'project',
          projectId: 5,
          actorEmpId: 12,
          isAdmin: false,
          accessibleProjectIds: new Set([6]),
        }),
      ).toBe(false);

      expect(canEditSavedFilter(10, 10)).toBe(true);
      expect(canEditSavedFilter(10, 99)).toBe(false);

      expect(canDeleteSavedFilter(10, 10, false)).toBe(true);
      expect(canDeleteSavedFilter(10, 99, false)).toBe(false);
      expect(canDeleteSavedFilter(10, 99, true)).toBe(true);
    });
  });
});
