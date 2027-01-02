import { TaskEntity, TaskPriority } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskNotFoundError,
} from '../../domain/errors/task.errors';
import { EmployeeDirectoryPort } from '../../domain/ports/employee-directory.port';
import { ProjectComponentRepositoryPort } from '../../domain/ports/project-component.repository.port';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import { DEFAULT_WORKING_HOURS, parseJiraDuration } from '../../domain/services/duration-format';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { parseDueDate, validateAssigneeIds, validateDateRange } from '../../domain/services/task-rules';
import { canSetExplicitEpic, formatEpicHistory } from '../../domain/services/epic-rules';
import { canSetExplicitIssueType, formatIssueTypeHistory } from '../../domain/services/issue-type-rules';
import { formatStoryPointsHistory, parseStoryPoints } from '../../domain/services/story-points';
import { resolveWatcherNotificationRecipients } from '../../domain/services/task-watcher-rules';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import type { TaskEmailOutboxService } from '../services/task-email-outbox.service';
import { TaskAudienceService } from '../services/task-audience.service';

export interface UpdateTaskCommand {
  taskId: number;
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  task_type_id?: number | null;
  issue_type_id?: number | null;
  epic_id?: number | null;
  fix_version_id?: number | null;
  component_ids?: number[];
  start_date?: string | null;
  due_date?: string | null;
  allocated_minutes?: number | null;
  allocated_duration?: string | null;
  story_points?: number | null;
  assignee_ids?: number[];
  lead_employee_id?: number | null;
  other_task_type?: string | null;
  /** undefined = unchanged, null = remove the QA step. */
  qa_assignee_id?: number | null;
  actor_emp_id: number;
  automationContext?: import('../../domain/ports/automation-event.port').TaskAutomationContext;
}

export class UpdateTaskUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly employeeDirectory: EmployeeDirectoryPort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
    private readonly taskAudience?: TaskAudienceService,
    private readonly epicRepo?: ProjectEpicRepositoryPort,
    private readonly timeTrackingSettings?: TimeTrackingSettingsPort,
    private readonly versionRepo?: ProjectVersionRepositoryPort,
    private readonly componentRepo?: ProjectComponentRepositoryPort,
    private readonly emailOutbox?: TaskEmailOutboxService,
  ) {}

  async execute(command: UpdateTaskCommand): Promise<TaskEntity> {
    const existing = await this.taskRepo.findById(command.taskId);
    if (!existing) {
      throw new TaskNotFoundError(command.taskId);
    }

    if (existing.stage === 'completed') {
      throw new TaskCompletedLockedError(command.taskId);
    }

    // Same mandatory rules as Create Task (BFD 2.3).
    if (command.title !== undefined) {
      const t = command.title?.trim();
      if (!t) throw new AssigneeValidationError('Please enter the Task Name.');
      if (t.length > 150) throw new AssigneeValidationError('Task Name cannot be longer than 150 characters.');
    }
    let nextAllocatedMinutes = command.allocated_minutes;
    if (command.allocated_duration !== undefined && command.allocated_duration !== null && String(command.allocated_duration).trim() !== '') {
      const cfg = this.timeTrackingSettings
        ? await this.timeTrackingSettings.getSettings()
        : DEFAULT_WORKING_HOURS;
      const parsed = parseJiraDuration(command.allocated_duration, {
        allowZero: false,
        maxMinutes: 14400,
        config: cfg,
      });
      if (!parsed.valid || !parsed.minutes) {
        throw new AssigneeValidationError(
          parsed.error ?? 'Allocated Time is mandatory and must be greater than zero.',
        );
      }
      nextAllocatedMinutes = parsed.minutes;
    } else if (nextAllocatedMinutes !== undefined) {
      const m = Number(nextAllocatedMinutes || 0);
      if (!Number.isInteger(m) || m <= 0) throw new AssigneeValidationError('Allocated Time is mandatory and must be greater than zero.');
    }
    // The hours of a parent task are always the sum of its sub tasks, whatever the form sent
    if (existing.has_sub_tasks && existing.sub_tasks?.length) {
      const total = existing.sub_tasks.reduce((sum, sub) => sum + (sub.allocated_minutes ?? 0), 0);
      nextAllocatedMinutes = total > 0 && total !== existing.allocated_minutes ? total : undefined;
    }
    if (command.due_date !== undefined && parseDueDate(command.due_date) === undefined) {
      throw new AssigneeValidationError('Please enter a valid Due Date.');
    }
    if (command.start_date !== undefined && parseDueDate(command.start_date) === undefined) {
      throw new AssigneeValidationError('Please enter a valid Start Date.');
    }
    // A change to one date is checked against the other date the task already has
    const nextStart = command.start_date !== undefined ? parseDueDate(command.start_date) : existing.start_date;
    const nextDue = command.due_date !== undefined ? parseDueDate(command.due_date) : existing.due_date;
    const rangeError = validateDateRange(nextStart, nextDue);
    if (rangeError) throw new AssigneeValidationError(rangeError);
    if (command.priority !== undefined && !['high', 'medium', 'low'].includes(command.priority)) {
      throw new AssigneeValidationError('Please select the Priority: High, Medium or Low.');
    }
    let otherText: string | null | undefined;
    if (command.task_type_id !== undefined) {
      if (!command.task_type_id) throw new AssigneeValidationError('Please select the Task Type.');
      const code = await this.taskRepo.getTaskTypeCode(Number(command.task_type_id));
      if (!code) throw new AssigneeValidationError('Please select a valid Task Type.');
      if (code === 'other') {
        otherText = (command.other_task_type || '').trim();
        if (!otherText) throw new AssigneeValidationError('Please enter the Other Task Type.');
        if (otherText.length > 100) throw new AssigneeValidationError('Other Task Type cannot be longer than 100 characters.');
      } else {
        otherText = null;
      }
    }
    if (command.assignee_ids !== undefined && !existing.has_sub_tasks && new Set(command.assignee_ids).size !== 1) {
      throw new AssigneeValidationError('Only one employee can be selected in Assigned To for a task without sub tasks.');
    }

    let cleanAssigneeIds: number[] | undefined;
    if (command.assignee_ids !== undefined) {
      const validation = validateAssigneeIds(command.assignee_ids);
      if (!validation.valid) {
        throw new AssigneeValidationError(validation.error!);
      }
      const allActive = await this.employeeDirectory.validateActiveEmployees(command.assignee_ids);
      if (!allActive) {
        throw new AssigneeValidationError('One or more assignees are inactive or deleted');
      }
      cleanAssigneeIds = Array.from(new Set(command.assignee_ids));
    }

    let qaId: number | null | undefined;
    if (command.qa_assignee_id !== undefined) {
      qaId = command.qa_assignee_id ? Number(command.qa_assignee_id) : null;
      if (qaId) {
        if (!existing.project_id) throw new AssigneeValidationError('A QA assignee can be set only on a project task.');
        const devs = cleanAssigneeIds ?? existing.assignees.map((a) => a.employee_id);
        if (devs.includes(qaId)) throw new AssigneeValidationError('The QA assignee must be a different person from the developer.');
        if (!(await this.employeeDirectory.validateActiveEmployees([qaId]))) throw new AssigneeValidationError('QA can be assigned only to an Active employee.');
      } else if (existing.stage === 'in_qa') {
        throw new AssigneeValidationError('This task is waiting for QA. Pass it or send it back before removing the QA assignee.');
      }
    }

    let leadId: number | null | undefined;
    if (command.lead_employee_id !== undefined) {
      leadId = command.lead_employee_id ? Number(command.lead_employee_id) : null;
      if (leadId !== null) {
        const nextAssignees = cleanAssigneeIds ?? existing.assignees.map((a) => a.employee_id);
        if (!nextAssignees.includes(leadId)) {
          throw new AssigneeValidationError('The Lead must be one of the employees in Assigned To.');
        }
        if (!(await this.employeeDirectory.validateActiveEmployees([leadId]))) {
          throw new AssigneeValidationError('Lead must be an Active employee.');
        }
      }
    }

    const nextStoryPoints = parseStoryPoints(command.story_points);
    const storyPointsHistoryNote =
      nextStoryPoints !== undefined
        ? formatStoryPointsHistory(existing.story_points, nextStoryPoints)
        : null;

    let nextIssueTypeId: number | null | undefined;
    let issueTypeHistoryNote: string | null = null;
    if (command.issue_type_id !== undefined) {
      if (command.issue_type_id !== null && !canSetExplicitIssueType(existing.parent_task_id)) {
        throw new AssigneeValidationError('Sub-tasks have a derived issue type and cannot be changed.');
      }
      if (command.issue_type_id === null) {
        nextIssueTypeId = null;
        if ((existing.issue_type_id ?? null) !== null) {
          issueTypeHistoryNote = formatIssueTypeHistory(existing.issue_type_label, 'Task');
        }
      } else {
        const opt = await this.taskRepo.getIssueTypeOption(Number(command.issue_type_id));
        if (!opt) throw new AssigneeValidationError('Please select a valid Issue Type.');
        nextIssueTypeId = opt.lookup_id;
        if ((existing.issue_type_id ?? null) !== opt.lookup_id) {
          issueTypeHistoryNote = formatIssueTypeHistory(existing.issue_type_label, opt.label);
        }
      }
    }

    let nextEpicId: number | null | undefined;
    let epicHistoryNote: string | null = null;
    if (command.epic_id !== undefined) {
      if (command.epic_id !== null && !canSetExplicitEpic(existing.parent_task_id)) {
        throw new AssigneeValidationError('Sub-tasks inherit their epic from the parent task and cannot set one directly.');
      }
      const prevLabel = existing.epic_key && existing.epic_name ? { epic_key: existing.epic_key, name: existing.epic_name } : null;
      if (command.epic_id === null) {
        nextEpicId = null;
        if ((existing.epic_id ?? null) !== null) {
          epicHistoryNote = formatEpicHistory(prevLabel, null);
        }
      } else {
        if (!existing.project_id) {
          throw new AssigneeValidationError('Only project tasks can be linked to an Epic.');
        }
        const found = this.epicRepo ? await this.epicRepo.findSummaryById(Number(command.epic_id)) : null;
        if (!found || found.project_id !== existing.project_id) {
          throw new AssigneeValidationError('Please select a valid Epic belonging to this project.');
        }
        nextEpicId = found.epic_id;
        if ((existing.epic_id ?? null) !== found.epic_id) {
          epicHistoryNote = formatEpicHistory(prevLabel, { epic_key: found.epic_key, name: found.name });
        }
      }
    }

    let nextFixVersionId: number | null | undefined;
    let fixVersionHistoryNote: string | null = null;
    if (command.fix_version_id !== undefined) {
      if (command.fix_version_id !== null && existing.parent_task_id !== null) {
        throw new AssigneeValidationError('Fix version can only be set on top-level issues; sub-tasks inherit from their parent.');
      }
      const prevVer = existing.fix_version_name ?? null;
      if (command.fix_version_id === null) {
        nextFixVersionId = null;
        if ((existing.fix_version_id ?? null) !== null) {
          fixVersionHistoryNote = `Fix version "${prevVer ?? existing.fix_version_id}" cleared`;
        }
      } else {
        if (!existing.project_id) {
          throw new AssigneeValidationError('Only project tasks can be linked to a Fix Version.');
        }
        const ver = this.versionRepo ? await this.versionRepo.findById(Number(command.fix_version_id)) : null;
        if (!ver || ver.project_id !== existing.project_id) {
          throw new AssigneeValidationError('Please select a valid Fix Version belonging to this project.');
        }
        nextFixVersionId = ver.version_id;
        if ((existing.fix_version_id ?? null) !== ver.version_id) {
          fixVersionHistoryNote = prevVer
            ? `Fix version changed from "${prevVer}" to "${ver.name}"`
            : `Fix version set to "${ver.name}"`;
        }
      }
    }

    let nextComponentIds: number[] | undefined;
    if (command.component_ids !== undefined) {
      nextComponentIds = Array.from(
        new Set((command.component_ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0)),
      );
      if (nextComponentIds.length > 0) {
        if (!existing.project_id) {
          throw new AssigneeValidationError('Only project tasks can be linked to Components.');
        }
        const comps = this.componentRepo
          ? await this.componentRepo.findManyByIds(nextComponentIds)
          : [];
        if (
          comps.length !== nextComponentIds.length ||
          comps.some((c) => c.project_id !== existing.project_id)
        ) {
          throw new AssigneeValidationError('Please select valid Components belonging to this project.');
        }
      }
    }

    const updated = await this.taskRepo.updateTask(command.taskId, {
      title: command.title?.trim(),
      description: command.description !== undefined ? command.description?.trim() || null : undefined,
      priority: command.priority,
      task_type_id: command.task_type_id,
      ...(nextIssueTypeId !== undefined ? { issue_type_id: nextIssueTypeId } : {}),
      ...(issueTypeHistoryNote ? { issue_type_history_note: issueTypeHistoryNote } : {}),
      ...(nextEpicId !== undefined ? { epic_id: nextEpicId } : {}),
      ...(epicHistoryNote ? { epic_history_note: epicHistoryNote } : {}),
      ...(nextFixVersionId !== undefined ? { fix_version_id: nextFixVersionId } : {}),
      ...(fixVersionHistoryNote ? { fix_version_history_note: fixVersionHistoryNote } : {}),
      ...(nextComponentIds !== undefined ? { component_ids: nextComponentIds } : {}),
      start_date: command.start_date === undefined ? undefined : parseDueDate(command.start_date),
      due_date: command.due_date === undefined ? undefined : parseDueDate(command.due_date),
      allocated_minutes: nextAllocatedMinutes,
      ...(nextStoryPoints !== undefined ? { story_points: nextStoryPoints } : {}),
      ...(storyPointsHistoryNote ? { story_points_history_note: storyPointsHistoryNote } : {}),
      assignee_ids: cleanAssigneeIds,
      ...(leadId !== undefined ? { lead_employee_id: leadId } : {}),
      ...(otherText !== undefined ? { other_task_type: otherText } : {}),
      ...(qaId !== undefined ? { qa_assignee_id: qaId } : {}),
      updated_by: command.actor_emp_id,
      automation_context: command.automationContext,
    });

    const notifiedIds = new Set<number>([command.actor_emp_id]);

    // Notify newly added assignees
    if (cleanAssigneeIds) {
      const existingAssigneeIds = new Set(existing.assignees.map((a) => a.employee_id));
      const newlyAdded = cleanAssigneeIds.filter(
        (id) => !existingAssigneeIds.has(id) && id !== command.actor_emp_id,
      );
      if (newlyAdded.length > 0) {
        newlyAdded.forEach((id) => notifiedIds.add(id));
        const notifications = newlyAdded.map((id) => ({
          recipient_id: id,
          kind: 'task_assigned',
          title: `Assigned: ${updated.task_code}`,
          body: `You have been assigned to task: "${updated.title}"`,
          entity_type: 'task',
          entity_id: updated.task_id,
          created_by: command.actor_emp_id,
          event_key: 'issue_assigned' as const,
        }));
        await this.createNotificationUseCase.executeMany(notifications).catch(() => {});
        if (this.emailOutbox) {
          await this.emailOutbox
            .enqueue({
              recipientIds: newlyAdded,
              actorId: command.actor_emp_id,
              eventKey: 'issue_assigned',
              taskId: updated.task_id,
              taskCode: updated.task_code,
              taskTitle: updated.title,
              summaryLine: `Assigned "${updated.title}" to you`,
            })
            .catch(() => {});
        }
      }
    }

    if (qaId && qaId !== existing.qa_assignee_id && !notifiedIds.has(qaId)) {
      notifiedIds.add(qaId);
      await this.createNotificationUseCase
        .execute({
          recipient_id: qaId,
          kind: 'task_qa_assigned',
          title: `Assigned as QA: ${updated.task_code}`,
          body: `You will test "${updated.title}" once the developer finishes it.`,
          entity_type: 'task',
          entity_id: updated.task_id,
          created_by: command.actor_emp_id,
        })
        .catch(() => {});
    }

    // Notify watchers on assignee / QA / lead / due-date changes (deduplicated, actor excluded)
    const changedParts: string[] = [];
    if (cleanAssigneeIds) {
      const prevSet = new Set(existing.assignees.map((a) => a.employee_id));
      const nextSet = new Set(cleanAssigneeIds);
      const changed =
        prevSet.size !== nextSet.size || cleanAssigneeIds.some((id) => !prevSet.has(id));
      if (changed) changedParts.push('assignees');
    }
    if (qaId !== undefined && qaId !== (existing.qa_assignee_id ?? null)) {
      changedParts.push('QA assignee');
    }
    if (leadId !== undefined && leadId !== (existing.lead_employee_id ?? null)) {
      changedParts.push('lead');
    }
    if (command.due_date !== undefined && parseDueDate(command.due_date) !== existing.due_date) {
      changedParts.push('due date');
    }

    if (changedParts.length > 0 && this.watcherRepo) {
      const watcherIds = await this.watcherRepo.listWatcherIds(command.taskId);
      const candidates = resolveWatcherNotificationRecipients({
        actorEmpId: command.actor_emp_id,
        watcherIds,
        alreadyNotifiedIds: notifiedIds,
      });
      const viewable =
        candidates.length > 0 && this.taskAudience
          ? await this.taskAudience.filterViewableEmployeeIds(command.taskId, candidates)
          : candidates;
      if (viewable.length > 0) {
        const actorName = (await this.watcherRepo.getEmployeeName(command.actor_emp_id)) || 'Someone';
        await this.createNotificationUseCase
          .executeMany(
            viewable.map((recipientId) => ({
              recipient_id: recipientId,
              kind: 'task_updated',
              title: `Task updated: ${updated.task_code}`,
              body: `${actorName} updated ${changedParts.join(', ')} on "${updated.title}"`,
              entity_type: 'task',
              entity_id: updated.task_id,
              created_by: command.actor_emp_id,
            })),
          )
          .catch(() => {});
      }
    }

    return updated;
  }
}
