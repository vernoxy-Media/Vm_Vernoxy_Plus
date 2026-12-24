import type { ProjectComponentItem } from '../api/components.api';

export function resolveComponentDefaultAssigneeFromList(
  selectedIds: number[],
  allComponents: Array<
    Pick<ProjectComponentItem, 'component_id' | 'default_assignee' | 'lead_emp_id'>
  >,
  projectManagerId?: number | null,
): number | null {
  const byId = new Map(allComponents.map((c) => [c.component_id, c]));
  for (const id of selectedIds) {
    const comp = byId.get(id);
    if (!comp) continue;
    if (comp.default_assignee === 'component_lead' && comp.lead_emp_id) {
      return comp.lead_emp_id;
    }
    if (comp.default_assignee === 'project_lead' && projectManagerId) {
      return projectManagerId;
    }
  }
  return null;
}
