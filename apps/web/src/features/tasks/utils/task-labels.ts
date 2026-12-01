/** Whether labels may appear on a task (project tasks only). */
export function canShowTaskLabels(projectId: number | null | undefined): boolean {
  return projectId != null;
}

/** Whether a user may create/edit/delete project labels (Admin or project PM). */
export function canManageProjectLabelsRole(opts: {
  isAdmin?: boolean;
  isProjectManager?: boolean;
}): boolean {
  return Boolean(opts.isAdmin || opts.isProjectManager);
}

/** Whether a user may attach/detach labels on a task (Admin, PM, assignees, lead, or QA assignee). */
export function canEditTaskLabelsRole(opts: {
  projectId?: number | null;
  isAdmin?: boolean;
  isProjectManager?: boolean;
  currentEmpId?: number;
  assigneeIds?: number[];
  leadEmployeeId?: number | null;
  qaAssigneeId?: number | null;
}): boolean {
  if (!canShowTaskLabels(opts.projectId)) return false;
  if (canManageProjectLabelsRole(opts)) return true;
  if (opts.currentEmpId == null) return false;
  return Boolean(
    opts.leadEmployeeId === opts.currentEmpId ||
      opts.qaAssigneeId === opts.currentEmpId ||
      opts.assigneeIds?.includes(opts.currentEmpId),
  );
}

/** Filter tasks by a selected project label ID ('all' returns all). */
export function filterTasksByLabelId<T extends { labels?: Array<{ label_id: number }> }>(
  tasks: T[],
  labelFilter: string,
): T[] {
  if (!labelFilter || labelFilter === 'all') return tasks;
  return tasks.filter((t) => t.labels?.some((l) => String(l.label_id) === labelFilter));
}
