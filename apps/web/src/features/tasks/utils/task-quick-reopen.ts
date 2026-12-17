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
