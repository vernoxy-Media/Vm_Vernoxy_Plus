import { AccessPolicy } from '../../../auth/public-api';
import { TaskEntity, TaskPriority, TaskStage } from '../../domain/entities/task.entity';
import { AssigneeValidationError } from '../../domain/errors/task.errors';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { ProjectComponentRepositoryPort } from '../../domain/ports/project-component.repository.port';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import { canTransitionStage, validateAssigneeIds } from '../../domain/services/task-rules';
import { TaskAudienceService } from '../services/task-audience.service';
import { AttachTaskLabelUseCase, DetachTaskLabelUseCase } from './manage-task-labels.use-case';
import { MoveTaskStageUseCase } from './move-task-stage.use-case';
import { SetTaskComponentsUseCase } from './project-components.use-cases';
import { UpdateTaskEpicUseCase } from './update-task-epic.use-case';
import { UpdateTaskIssueTypeUseCase } from './update-task-issue-type.use-case';
import { UpdateTaskStoryPointsUseCase } from './update-task-story-points.use-case';
import { SetTaskFixVersionUseCase } from './project-versions.use-cases';
import { UpdateTaskUseCase } from './update-task.use-case';

export interface BulkTaskUpdatesInput {
  assignee_ids?: number[];
  stage?: TaskStage;
  hold_reason?: string;
  note?: string;
  sprint_id?: number | null;
  epic_id?: number | null;
  fix_version_id?: number | null;
  issue_type_id?: number | null;
  add_label_ids?: number[];
  remove_label_ids?: number[];
  add_component_ids?: number[];
  remove_component_ids?: number[];
  priority?: TaskPriority;
  story_points?: number | null;
}

export interface BulkTasksCommand {
  task_ids: number[];
  action?: 'update' | 'delete';
  updates?: BulkTaskUpdatesInput;
  actorEmpId: number;
  actorName: string;
}

export interface BulkTaskItemResult {
  task_id: number;
  task_code: string | null;
  title: string | null;
  status: 'updated' | 'will_update' | 'skipped' | 'will_skip';
  reason: string | null;
}

export interface BulkTasksSideEffectItem {
  task_id: number;
  project_id: number | null;
  viewer_emp_ids: number[];
}

export interface BulkTasksExecutionResult {
  total: number;
  updated_count: number;
  skipped_count: number;
  results: BulkTaskItemResult[];
  affected: BulkTasksSideEffectItem[];
}

export class BulkTasksUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
    private readonly accessPolicy: AccessPolicy,
    private readonly updateTaskUseCase: UpdateTaskUseCase,
    private readonly moveTaskStageUseCase: MoveTaskStageUseCase,
    private readonly updateStoryPointsUseCase: UpdateTaskStoryPointsUseCase,
    private readonly updateIssueTypeUseCase: UpdateTaskIssueTypeUseCase,
    private readonly updateEpicUseCase: UpdateTaskEpicUseCase,
    private readonly attachLabelUseCase: AttachTaskLabelUseCase,
    private readonly detachLabelUseCase: DetachTaskLabelUseCase,
    private readonly epicRepo?: ProjectEpicRepositoryPort,
    private readonly versionRepo?: ProjectVersionRepositoryPort,
    private readonly setFixVersionUseCase?: SetTaskFixVersionUseCase,
    private readonly componentRepo?: ProjectComponentRepositoryPort,
    private readonly setComponentsUseCase?: SetTaskComponentsUseCase,
  ) {}

  async execute(
    command: BulkTasksCommand,
    mode: 'preview' | 'apply',
  ): Promise<BulkTasksExecutionResult> {
    const uniqueIds = Array.from(new Set(command.task_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
    if (uniqueIds.length === 0 || uniqueIds.length > 200) {
      throw new AssigneeValidationError('Select between 1 and 200 tasks for a bulk action.');
    }

    const action = command.action ?? 'update';
    const u = command.updates ?? {};

    if (action === 'update') {
      const hasAnyField =
        u.assignee_ids !== undefined ||
        u.stage !== undefined ||
        u.sprint_id !== undefined ||
        u.epic_id !== undefined ||
        u.fix_version_id !== undefined ||
        u.issue_type_id !== undefined ||
        (u.add_label_ids !== undefined && u.add_label_ids.length > 0) ||
        (u.remove_label_ids !== undefined && u.remove_label_ids.length > 0) ||
        (u.add_component_ids !== undefined && u.add_component_ids.length > 0) ||
        (u.remove_component_ids !== undefined && u.remove_component_ids.length > 0) ||
        u.priority !== undefined ||
        u.story_points !== undefined;
      if (!hasAnyField) {
        throw new AssigneeValidationError('Select at least one change to apply.');
      }
      if (u.stage === 'hold' && !(u.hold_reason?.trim() || u.note?.trim())) {
        throw new AssigneeValidationError('Hold reason is mandatory when moving tasks to Hold.');
      }
    }

    const isAdmin = await this.accessPolicy.canManageTasks(command.actorEmpId);
    const projectMemberCache = new Map<number, number[]>();
    const sprintCache = new Map<number, { sprint_id: number; project_id: number; sprint_name: string; status: string } | null>();

    const getMembers = async (projectId: number): Promise<number[]> => {
      if (!projectMemberCache.has(projectId)) {
        projectMemberCache.set(projectId, await this.taskRepo.getProjectActiveMemberIds(projectId));
      }
      return projectMemberCache.get(projectId)!;
    };

    const getSprint = async (sprintId: number) => {
      if (!sprintCache.has(sprintId)) {
        sprintCache.set(sprintId, await this.taskRepo.getSprintInfo(sprintId));
      }
      return sprintCache.get(sprintId)!;
    };

    // Pre-validate static lookup inputs
    let validatedIssueTypeCode: string | null = null;
    if (action === 'update' && u.issue_type_id !== undefined && u.issue_type_id !== null) {
      const opt = await this.taskRepo.getIssueTypeOption(u.issue_type_id);
      if (!opt) throw new AssigneeValidationError('Please select a valid Issue Type.');
      if (opt.code === 'subtask') throw new AssigneeValidationError('Sub-task issue type cannot be assigned to parent tasks.');
      validatedIssueTypeCode = opt.code;
    }

    let validatedEpicProjectId: number | null = null;
    if (action === 'update' && u.epic_id !== undefined && u.epic_id !== null && this.epicRepo) {
      const epic = await this.epicRepo.findById(u.epic_id);
      if (!epic) throw new AssigneeValidationError('Selected epic does not exist.');
      validatedEpicProjectId = epic.project_id;
    }

    let validatedVersionProjectId: number | null = null;
    if (action === 'update' && u.fix_version_id !== undefined && u.fix_version_id !== null && this.versionRepo) {
      const ver = await this.versionRepo.findById(u.fix_version_id);
      if (!ver) throw new AssigneeValidationError('Selected fix version does not exist.');
      validatedVersionProjectId = ver.project_id;
    }

    let validatedComponentProjectIds: Set<number> | null = null;
    if (
      action === 'update' &&
      ((u.add_component_ids?.length ?? 0) > 0 || (u.remove_component_ids?.length ?? 0) > 0) &&
      this.componentRepo
    ) {
      const allIds = Array.from(
        new Set([...(u.add_component_ids ?? []), ...(u.remove_component_ids ?? [])]),
      );
      const found = await this.componentRepo.findManyByIds(allIds);
      if (found.length !== allIds.length) {
        throw new AssigneeValidationError('One or more selected components do not exist.');
      }
      validatedComponentProjectIds = new Set(found.map((c) => c.project_id));
    }

    const results: BulkTaskItemResult[] = [];
    const affected: BulkTasksSideEffectItem[] = [];

    for (const taskId of uniqueIds) {
      const existing = await this.taskRepo.findById(taskId);
      const audience = existing
        ? await this.taskAudience.getTaskProjectAndViewers(taskId)
        : { project_id: null, viewer_emp_ids: [] };

      if (!existing || (!isAdmin && !audience.viewer_emp_ids.includes(command.actorEmpId))) {
        results.push({
          task_id: taskId,
          task_code: null,
          title: null,
          status: mode === 'preview' ? 'will_skip' : 'skipped',
          reason: 'Not found or no access',
        });
        continue;
      }

      const skip = (reason: string) => {
        results.push({
          task_id: taskId,
          task_code: existing.task_code,
          title: existing.title,
          status: mode === 'preview' ? 'will_skip' : 'skipped',
          reason,
        });
      };

      const pmId = existing.project_manager_id ?? (await this.taskRepo.getTaskProjectManagerId(taskId));
      const isManager = isAdmin || (pmId !== null && pmId === command.actorEmpId);
      const isReporter = existing.created_by === command.actorEmpId;

      if (action === 'delete') {
        if (existing.stage === 'completed') {
          skip('Completed tasks cannot be deleted');
          continue;
        }
        const canDelete = isManager || (existing.source === 'quick' && existing.project_id == null && isReporter);
        if (!canDelete) {
          skip('Only Admin or Project Manager can delete this task');
          continue;
        }
        if (mode === 'preview') {
          results.push({ task_id: taskId, task_code: existing.task_code, title: existing.title, status: 'will_update', reason: null });
          continue;
        }
        try {
          await this.taskRepo.softDeleteTask(taskId, command.actorEmpId);
          results.push({ task_id: taskId, task_code: existing.task_code, title: existing.title, status: 'updated', reason: null });
          affected.push({ task_id: taskId, project_id: existing.project_id ?? null, viewer_emp_ids: audience.viewer_emp_ids });
        } catch (err: any) {
          skip(err?.message || 'Could not delete task');
        }
        continue;
      }

      // ─── UPDATE ACTION ELIGIBILITY CHECKS ───
      if (existing.stage === 'completed') {
        skip('Completed tasks are locked and cannot be edited');
        continue;
      }

      const needsManager =
        u.assignee_ids !== undefined ||
        u.sprint_id !== undefined ||
        u.priority !== undefined;
      if (needsManager && !isManager) {
        skip('Only Admin or Project Manager can update assignees, sprint, or priority');
        continue;
      }

      const needsCollab =
        u.epic_id !== undefined ||
        u.fix_version_id !== undefined ||
        u.issue_type_id !== undefined ||
        u.story_points !== undefined ||
        (u.add_label_ids?.length ?? 0) > 0 ||
        (u.remove_label_ids?.length ?? 0) > 0 ||
        (u.add_component_ids?.length ?? 0) > 0 ||
        (u.remove_component_ids?.length ?? 0) > 0;
      if (needsCollab) {
        const canCollab = canEditIssueCollaborationFields({
          actorEmpId: command.actorEmpId,
          isAdmin,
          projectManagerId: pmId ?? null,
          assigneeIds: existing.assignees.map((a) => a.employee_id),
          leadEmployeeId: existing.lead_employee_id,
          qaAssigneeId: existing.qa_assignee_id ?? null,
        });
        if (!canCollab) {
          skip('Permission denied for collaboration fields');
          continue;
        }
      }

      if (u.assignee_ids !== undefined) {
        const assigneeCheck = validateAssigneeIds(u.assignee_ids);
        if (!assigneeCheck.valid) {
          skip(assigneeCheck.error || 'Invalid assignees');
          continue;
        }
        if (!existing.has_sub_tasks && new Set(u.assignee_ids).size > 1) {
          skip('Only one employee can be assigned unless "Has Sub Tasks" is enabled');
          continue;
        }
        if (existing.project_id != null) {
          const members = await getMembers(existing.project_id);
          if (u.assignee_ids.some((empId) => !members.includes(empId))) {
            skip('Assignees must be active members of the task project');
            continue;
          }
        }
      }

      if (u.sprint_id !== undefined) {
        if (existing.parent_task_id != null) {
          skip('Sub-tasks move together with their parent task');
          continue;
        }
        if (existing.project_id == null) {
          skip('Personal or quick tasks cannot be placed in a sprint');
          continue;
        }
        if (existing.sprint_id != null) {
          const srcSprint = await getSprint(existing.sprint_id);
          if (srcSprint && srcSprint.status === 'completed') {
            skip('Tasks cannot be moved out of a completed sprint');
            continue;
          }
        }
        if (u.sprint_id !== null) {
          const targetSprint = await getSprint(u.sprint_id);
          if (!targetSprint || targetSprint.project_id !== existing.project_id) {
            skip('Selected sprint belongs to a different project');
            continue;
          }
          if (targetSprint.status === 'completed') {
            skip('Tasks cannot be moved into a completed sprint');
            continue;
          }
        }
      }

      if (
        (u.epic_id !== undefined ||
          u.fix_version_id !== undefined ||
          (u.add_label_ids?.length ?? 0) > 0 ||
          (u.remove_label_ids?.length ?? 0) > 0 ||
          (u.add_component_ids?.length ?? 0) > 0 ||
          (u.remove_component_ids?.length ?? 0) > 0) &&
        existing.project_id == null
      ) {
        skip('Epics, fix versions, labels, and components require a project task');
        continue;
      }
      if (
        validatedComponentProjectIds !== null &&
        existing.project_id != null &&
        (validatedComponentProjectIds.size > 1 || !validatedComponentProjectIds.has(existing.project_id))
      ) {
        skip('Selected components belong to a different project');
        continue;
      }
      if (existing.parent_task_id != null && (u.epic_id !== undefined || u.fix_version_id !== undefined || u.issue_type_id !== undefined || u.story_points !== undefined)) {
        skip('Issue type, epic, fix version, and story points cannot be bulk-edited on sub-tasks');
        continue;
      }
      if (u.epic_id !== undefined && u.epic_id !== null && validatedEpicProjectId !== null && validatedEpicProjectId !== existing.project_id) {
        skip('Selected epic belongs to a different project');
        continue;
      }
      if (u.fix_version_id !== undefined && u.fix_version_id !== null && validatedVersionProjectId !== null && validatedVersionProjectId !== existing.project_id) {
        skip('Selected fix version belongs to a different project');
        continue;
      }
      if (validatedIssueTypeCode && existing.parent_task_id != null) {
        skip('Sub-tasks cannot change issue type');
        continue;
      }

      // Check stage transition eligibility if stage is requested
      if (u.stage !== undefined && u.stage !== existing.stage) {
        const isAssignee = existing.assignees.some((a) => a.employee_id === command.actorEmpId);
        const isLead = existing.lead_employee_id === command.actorEmpId;
        const isQaTester = existing.qa_assignee_id === command.actorEmpId;
        const isApprover =
          command.actorEmpId > 0 &&
          (isManager || (existing.project_id == null && existing.created_by === command.actorEmpId));

        let targetStage = u.stage;
        if (existing.stage === 'in_progress' && targetStage === 'requested' && existing.qa_assignee_id && (isAssignee || isLead)) {
          targetStage = 'in_qa';
        }
        if (targetStage === 'in_qa' && !existing.qa_assignee_id) {
          skip('Task has no QA assignee');
          continue;
        }
        if (existing.stage === 'in_qa') {
          if (!isQaTester && !isApprover) {
            skip('Only QA assignee or approver can transition out of QA');
            continue;
          }
        } else if (
          (existing.stage === 'requested' && (u.stage === 'completed' || u.stage === 'in_progress'))
        ) {
          if (!isApprover) {
            skip('Only Admin or Project Manager can approve or send back In Review tasks');
            continue;
          }
        } else if (!isAssignee && !isLead) {
          skip('Only assigned employees or task lead can move, pause, or submit this task');
          continue;
        }

        const trans = canTransitionStage(existing.stage, targetStage, isApprover);
        if (!trans.allowed) {
          skip(trans.reason || `Cannot move from ${existing.stage} to ${targetStage}`);
          continue;
        }

        if (targetStage === 'completed' && existing.has_sub_tasks) {
          const subs = await this.taskRepo.getSubTasks(taskId);
          if (subs.some((s) => s.stage !== 'completed')) {
            skip('Sub-tasks must be completed before approving parent');
            continue;
          }
        }
      }

      if (mode === 'preview') {
        results.push({
          task_id: taskId,
          task_code: existing.task_code,
          title: existing.title,
          status: 'will_update',
          reason: null,
        });
        continue;
      }

      // ─── APPLY UPDATES FOR THIS ITEM ───
      try {
        await this.applyUpdatesForItem(existing, u, command, isAdmin);
        results.push({
          task_id: taskId,
          task_code: existing.task_code,
          title: existing.title,
          status: 'updated',
          reason: null,
        });
        affected.push({
          task_id: taskId,
          project_id: existing.project_id ?? null,
          viewer_emp_ids: audience.viewer_emp_ids,
        });
      } catch (err: any) {
        skip(err?.message || 'Could not apply bulk update');
      }
    }

    const updatedCount = results.filter((r) => r.status === 'updated' || r.status === 'will_update').length;
    return {
      total: results.length,
      updated_count: updatedCount,
      skipped_count: results.length - updatedCount,
      results,
      affected,
    };
  }

  private async applyUpdatesForItem(
    existing: TaskEntity,
    u: BulkTaskUpdatesInput,
    command: BulkTasksCommand,
    isAdmin: boolean,
  ): Promise<void> {
    if (u.assignee_ids !== undefined || u.priority !== undefined) {
      await this.updateTaskUseCase.execute({
        taskId: existing.task_id,
        assignee_ids: u.assignee_ids,
        priority: u.priority,
        actor_emp_id: command.actorEmpId,
      });
    }

    if (u.sprint_id !== undefined) {
      await this.taskRepo.moveTaskSprint(existing.task_id, u.sprint_id, command.actorEmpId);
    }

    if (u.epic_id !== undefined) {
      await this.updateEpicUseCase.execute({
        taskId: existing.task_id,
        epicId: u.epic_id,
        actorEmpId: command.actorEmpId,
        isAdmin,
      });
    }

    if (u.fix_version_id !== undefined && this.setFixVersionUseCase) {
      await this.setFixVersionUseCase.execute({
        taskId: existing.task_id,
        fixVersionId: u.fix_version_id,
        actorEmpId: command.actorEmpId,
      });
    }

    if (u.issue_type_id !== undefined) {
      await this.updateIssueTypeUseCase.execute({
        taskId: existing.task_id,
        issueTypeId: u.issue_type_id,
        actorEmpId: command.actorEmpId,
        isAdmin,
      });
    }

    if (u.story_points !== undefined) {
      await this.updateStoryPointsUseCase.execute({
        taskId: existing.task_id,
        storyPoints: u.story_points,
        actorEmpId: command.actorEmpId,
        isAdmin,
      });
    }

    if (u.add_label_ids?.length) {
      const existingLabelIds = new Set((existing.labels ?? []).map((l) => l.label_id));
      for (const labelId of u.add_label_ids) {
        if (!existingLabelIds.has(labelId)) {
          await this.attachLabelUseCase.execute({
            taskId: existing.task_id,
            labelId,
            actorEmpId: command.actorEmpId,
            isAdmin,
          });
        }
      }
    }

    if (u.remove_label_ids?.length) {
      const existingLabelIds = new Set((existing.labels ?? []).map((l) => l.label_id));
      for (const labelId of u.remove_label_ids) {
        if (existingLabelIds.has(labelId)) {
          await this.detachLabelUseCase.execute({
            taskId: existing.task_id,
            labelId,
            actorEmpId: command.actorEmpId,
            isAdmin,
          });
        }
      }
    }

    if (
      ((u.add_component_ids?.length ?? 0) > 0 || (u.remove_component_ids?.length ?? 0) > 0) &&
      this.setComponentsUseCase
    ) {
      const nextSet = new Set((existing.components ?? []).map((c) => c.component_id));
      for (const cid of u.add_component_ids ?? []) nextSet.add(cid);
      for (const cid of u.remove_component_ids ?? []) nextSet.delete(cid);
      await this.setComponentsUseCase.execute({
        taskId: existing.task_id,
        componentIds: Array.from(nextSet),
        actorEmpId: command.actorEmpId,
      });
    }

    if (u.stage !== undefined && u.stage !== existing.stage) {
      await this.moveTaskStageUseCase.execute({
        taskId: existing.task_id,
        targetStage: u.stage,
        actorEmpId: command.actorEmpId,
        actorName: command.actorName,
        isAdmin,
        note: u.note,
        hold_reason: u.hold_reason,
      });
    }
  }
}
