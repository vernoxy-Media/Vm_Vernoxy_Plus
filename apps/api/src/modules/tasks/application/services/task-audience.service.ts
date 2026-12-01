import { AccessPolicy } from '../../../auth/public-api';
import { MentionableEmployee } from '../../domain/entities/task-comment.entity';
import { ApproverResolverPort } from '../../domain/ports/approver-resolver.port';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';

/**
 * Single source of truth for who can open/view a task (for @mentions, notifications, and private task sockets).
 * Mirrors GetTaskDetailUseCase visibility and derives admin status from AccessPolicy.canManageTasks (emp.is_admin).
 */
export class TaskAudienceService {
  constructor(
    private readonly commentRepo: TaskCommentRepositoryPort,
    private readonly approverResolver: ApproverResolverPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async getTaskProjectAndViewers(taskId: number): Promise<{
    project_id: number | null;
    viewer_emp_ids: number[];
  }> {
    const ctx = await this.commentRepo.getTaskViewerContext(taskId);
    if (!ctx) {
      return { project_id: null, viewer_emp_ids: [] };
    }

    const adminCandidates = await this.approverResolver.getAdminApproverIds();
    const uniqueAdmins = Array.from(
      new Set(adminCandidates.filter((id) => Number.isInteger(id) && id > 0)),
    );
    const adminChecks = await Promise.all(
      uniqueAdmins.map(async (id) => ({
        id,
        allowed: await this.accessPolicy.canManageTasks(id),
      })),
    );

    const viewerSet = new Set<number>(ctx.participant_ids);
    for (const check of adminChecks) {
      if (check.allowed) viewerSet.add(check.id);
    }

    return {
      project_id: ctx.project_id,
      viewer_emp_ids: Array.from(viewerSet),
    };
  }

  async getMentionableEmployees(taskId: number): Promise<MentionableEmployee[]> {
    const { viewer_emp_ids } = await this.getTaskProjectAndViewers(taskId);
    if (viewer_emp_ids.length === 0) return [];
    return this.commentRepo.getActiveEmployeesByIds(viewer_emp_ids);
  }

  async filterViewableEmployeeIds(
    taskId: number,
    candidateEmpIds: number[],
  ): Promise<number[]> {
    const uniqueCandidates = Array.from(
      new Set(candidateEmpIds.filter((id) => Number.isInteger(id) && id > 0)),
    );
    if (uniqueCandidates.length === 0) return [];

    const { viewer_emp_ids } = await this.getTaskProjectAndViewers(taskId);
    const viewerSet = new Set(viewer_emp_ids);

    // Also allow any candidate granted admin rights by AccessPolicy (even if not in approverCandidates)
    const missing = uniqueCandidates.filter((id) => !viewerSet.has(id));
    if (missing.length > 0) {
      const checks = await Promise.all(
        missing.map(async (id) => ({
          id,
          allowed: await this.accessPolicy.canManageTasks(id),
        })),
      );
      const extraAdminIds = checks.filter((c) => c.allowed).map((c) => c.id);
      if (extraAdminIds.length > 0) {
        const activeAdmins = await this.commentRepo.getActiveEmployeesByIds(extraAdminIds);
        for (const emp of activeAdmins) {
          viewerSet.add(emp.emp_id);
        }
      }
    }

    return uniqueCandidates.filter((id) => viewerSet.has(id));
  }
}
