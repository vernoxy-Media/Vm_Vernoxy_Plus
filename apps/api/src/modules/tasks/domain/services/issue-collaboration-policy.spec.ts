import { TaskLabelValidationError } from '../errors/task.errors';
import {
  canEditIssueCollaborationFields,
  validateLabelColor,
  validateLabelDescription,
  validateLabelName,
} from './issue-collaboration-policy';

describe('issue-collaboration-policy & label validation', () => {
  describe('canEditIssueCollaborationFields', () => {
    const base = {
      isAdmin: false,
      projectManagerId: 2,
      assigneeIds: [3, 4],
      leadEmployeeId: 5,
      qaAssigneeId: 6,
    };

    it('allows Admin, PM, assignees, lead, and qa_assignee', () => {
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 99, isAdmin: true })).toBe(true);
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 2 })).toBe(true);
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 3 })).toBe(true);
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 5 })).toBe(true);
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 6 })).toBe(true);
    });

    it('denies non-participant project members or unrelated users', () => {
      expect(canEditIssueCollaborationFields({ ...base, actorEmpId: 10 })).toBe(false);
    });
  });

  describe('label validators', () => {
    it('validates and normalizes label name, hex color, and description', () => {
      expect(validateLabelName('  Backend  ')).toBe('Backend');
      expect(validateLabelColor(' #0052cc ')).toBe('#0052CC');
      expect(validateLabelDescription('  API tasks ')).toBe('API tasks');
      expect(validateLabelDescription('   ')).toBeNull();
    });

    it('rejects empty/oversized names and non-hex colors', () => {
      expect(() => validateLabelName('')).toThrow(TaskLabelValidationError);
      expect(() => validateLabelName('a'.repeat(41))).toThrow(TaskLabelValidationError);
      expect(() => validateLabelColor('red')).toThrow(TaskLabelValidationError);
      expect(() => validateLabelColor('#12345')).toThrow(TaskLabelValidationError);
    });
  });
});
