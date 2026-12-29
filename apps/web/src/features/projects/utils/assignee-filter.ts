export interface AssigneeOption {
  emp_id: number;
  name: string;
  profile_picture?: string | null;
  /** Issues in the project assigned to this person. */
  count: number;
}

/**
 * Everyone who can be picked in the assignee filter: the project's members, and anyone who left the project but
 * still has issues in it. The people with the most issues come first.
 */
export function buildAssigneeOptions(
  tasks: Array<{ assignees?: Array<{ emp_id: number; name: string; profile_picture?: string | null }> }>,
  members: Array<{ employee_id: number; name: string; profile_picture?: string | null }>,
): AssigneeOption[] {
  const byId = new Map<number, AssigneeOption>();
  for (const m of members) {
    byId.set(m.employee_id, { emp_id: m.employee_id, name: m.name, profile_picture: m.profile_picture, count: 0 });
  }
  for (const t of tasks) {
    for (const a of t.assignees ?? []) {
      const known = byId.get(a.emp_id);
      byId.set(a.emp_id, {
        emp_id: a.emp_id,
        name: known?.name ?? a.name,
        profile_picture: known?.profile_picture ?? a.profile_picture,
        count: (known?.count ?? 0) + 1,
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
