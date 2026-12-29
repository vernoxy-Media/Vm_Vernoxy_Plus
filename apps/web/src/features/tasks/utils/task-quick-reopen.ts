export function canReporterApprove(params: {
  currentEmpId?: number | null;
  createdBy?: number | null;
  projectId?: number | null;
  source?: string | null;
  assigneeIds?: number[];
  leadEmployeeId?: number | null;
}): boolean {
  const { currentEmpId, createdBy, projectId, source, assigneeIds = [], leadEmployeeId } = params;
  if (!currentEmpId || !createdBy || currentEmpId !== createdBy) return false;
  if (projectId == null) {
    return source === 'quick';
  }
  const isAssigneeOrLead = assigneeIds.includes(currentEmpId) || leadEmployeeId === currentEmpId;
  return !isAssigneeOrLead;
}

/** Who approves a task of this project, in words. The API enforces the rule: a member cannot approve their own work. */
export function projectApproverNote(project: {
  is_pm: boolean;
  project_manager_id?: number;
  members: Array<{ emp_id: number; name: string }>;
}): string {
  if (project.is_pm) return 'You manage this project, so submitted work comes to you for approval.';
  const pm = project.members.find((m) => m.emp_id === project.project_manager_id)?.name;
  return pm
    ? `${pm} (Project Manager) or an Admin approves this task after it is submitted.`
    : 'The Project Manager or an Admin approves this task after it is submitted.';
}

export function canReopenTask(params: {
  stage?: string | null;
  isAdmin?: boolean;
  isManagerOrApprover?: boolean;
  currentEmpId?: number | null;
  createdBy?: number | null;
}): boolean {
  if (params.stage !== 'completed') return false;
  if (params.isAdmin || params.isManagerOrApprover) return true;
  return Boolean(params.currentEmpId && params.createdBy && params.currentEmpId === params.createdBy);
}

export function canConvertQuickTask(params: {
  stage?: string | null;
  source?: string | null;
  projectId?: number | null;
  isAdmin?: boolean;
  currentEmpId?: number | null;
  createdBy?: number | null;
}): boolean {
  if (params.source !== 'quick' || params.projectId != null) return false;
  if (params.stage === 'completed') return false;
  if (params.isAdmin) return true;
  return Boolean(params.currentEmpId && params.createdBy && params.currentEmpId === params.createdBy);
}
