import { ProjectComponentValidationError } from '../errors/task.errors';
import {
  resolveDefaultComponentAssignee,
  validateComponentName,
  validateDefaultAssigneeRule,
} from './project-component-rules';

describe('project-component-rules', () => {
  describe('validateComponentName', () => {
    it('trims valid names', () => {
      expect(validateComponentName('  Backend API  ')).toBe('Backend API');
    });

    it('rejects empty or over-long names', () => {
      expect(() => validateComponentName('')).toThrow(ProjectComponentValidationError);
      expect(() => validateComponentName('   ')).toThrow(ProjectComponentValidationError);
      expect(() => validateComponentName('x'.repeat(101))).toThrow(
        ProjectComponentValidationError,
      );
    });
  });

  describe('validateDefaultAssigneeRule', () => {
    it('defaults blank/undefined to none', () => {
      expect(validateDefaultAssigneeRule(undefined)).toBe('none');
      expect(validateDefaultAssigneeRule(null)).toBe('none');
      expect(validateDefaultAssigneeRule('')).toBe('none');
    });

    it('accepts valid rules and rejects invalid values', () => {
      expect(validateDefaultAssigneeRule('component_lead')).toBe('component_lead');
      expect(validateDefaultAssigneeRule('project_lead')).toBe('project_lead');
      expect(() => validateDefaultAssigneeRule('reporter')).toThrow(
        ProjectComponentValidationError,
      );
    });
  });

  describe('resolveDefaultComponentAssignee', () => {
    const activeMembers = new Set([10, 20, 30]);

    it('picks component_lead when active project member', () => {
      expect(
        resolveDefaultComponentAssignee({
          components: [
            { component_id: 1, default_assignee: 'component_lead', lead_emp_id: 20 },
          ],
          projectManagerId: 10,
          activeMemberIds: activeMembers,
        }),
      ).toBe(20);
    });

    it('picks project_lead when rule is project_lead', () => {
      expect(
        resolveDefaultComponentAssignee({
          components: [
            { component_id: 1, default_assignee: 'project_lead', lead_emp_id: 20 },
          ],
          projectManagerId: 10,
          activeMemberIds: activeMembers,
        }),
      ).toBe(10);
    });

    it('skips component with none or missing lead and uses next component', () => {
      expect(
        resolveDefaultComponentAssignee({
          components: [
            { component_id: 1, default_assignee: 'none', lead_emp_id: 20 },
            { component_id: 2, default_assignee: 'component_lead', lead_emp_id: 99 },
            { component_id: 3, default_assignee: 'component_lead', lead_emp_id: 30 },
          ],
          projectManagerId: 10,
          activeMemberIds: activeMembers,
        }),
      ).toBe(30);
    });

    it('returns null when nothing resolves to an active member', () => {
      expect(
        resolveDefaultComponentAssignee({
          components: [
            { component_id: 1, default_assignee: 'none', lead_emp_id: 20 },
            { component_id: 2, default_assignee: 'component_lead', lead_emp_id: null },
          ],
          projectManagerId: 10,
          activeMemberIds: activeMembers,
        }),
      ).toBeNull();
    });
  });
});
