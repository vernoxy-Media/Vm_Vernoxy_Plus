import { DefaultAssigneeRule } from '../entities/project-component.entity';
import { ProjectComponentValidationError } from '../errors/task.errors';

export const MAX_COMPONENT_NAME = 100;

export function validateComponentName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ProjectComponentValidationError('Component name is required.');
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (!trimmed) {
    throw new ProjectComponentValidationError('Component name cannot be empty.');
  }
  if (trimmed.length > MAX_COMPONENT_NAME) {
    throw new ProjectComponentValidationError(
      `Component name cannot exceed ${MAX_COMPONENT_NAME} characters.`,
    );
  }
  return trimmed;
}

export function validateDefaultAssigneeRule(raw: unknown): DefaultAssigneeRule {
  if (raw === undefined || raw === null || raw === '') {
    return 'none';
  }
  if (raw !== 'none' && raw !== 'component_lead' && raw !== 'project_lead') {
    throw new ProjectComponentValidationError(
      'Default assignee must be none, component_lead, or project_lead.',
    );
  }
  return raw;
}

/**
 * Resolves a default assignee when a task is created with components and no
 * manually selected assignee. Never overwrites a user-chosen assignee.
 * Returns null if no component rule resolves to an active project member.
 */
export function resolveDefaultComponentAssignee(input: {
  components: Array<{
    component_id: number;
    default_assignee: DefaultAssigneeRule;
    lead_emp_id: number | null;
  }>;
  projectManagerId: number | null;
  activeMemberIds: Set<number>;
}): number | null {
  for (const c of input.components) {
    if (c.default_assignee === 'component_lead') {
      if (c.lead_emp_id !== null && input.activeMemberIds.has(c.lead_emp_id)) {
        return c.lead_emp_id;
      }
    } else if (c.default_assignee === 'project_lead') {
      if (
        input.projectManagerId !== null &&
        input.activeMemberIds.has(input.projectManagerId)
      ) {
        return input.projectManagerId;
      }
    }
  }
  return null;
}
