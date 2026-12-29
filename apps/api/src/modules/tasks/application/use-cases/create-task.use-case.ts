import { ProjectComponentEntity } from '../../domain/entities/project-component.entity';
import type { CustomFieldRawValue, NormalizedCustomFieldWrite } from '../../domain/entities/custom-field.entity';
import { TaskEntity, TaskPriority, TaskSource } from '../../domain/entities/task.entity';
import { AssigneeValidationError } from '../../domain/errors/task.errors';
import { TaskClockPort } from '../../domain/ports/clock.port';
import type { CustomFieldRepositoryPort } from '../../domain/ports/custom-field.repository.port';
import { EmployeeDirectoryPort } from '../../domain/ports/employee-directory.port';
import { ProjectComponentRepositoryPort } from '../../domain/ports/project-component.repository.port';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import { DEFAULT_WORKING_HOURS, parseJiraDuration } from '../../domain/services/duration-format';
import { CreateSubTaskRepoInput, TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { validateCustomFieldsForUserCreate } from './custom-fields.use-cases';
import { resolveDefaultComponentAssignee } from '../../domain/services/project-component-rules';
import { parseDueDate, validateAssigneeIds, validateDateRange, validateSubTasks } from '../../domain/services/task-rules';
import { parseStoryPoints } from '../../domain/services/story-points';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import type { TaskEmailOutboxService } from '../services/task-email-outbox.service';

export interface CreateTaskCommand {
  title: string;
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
  assignee_ids?: number[];
  creator_emp_id: number;
  source?: TaskSource;
  lead_employee_id?: number | null;
  has_sub_tasks?: boolean;
  other_task_type?: string | null;
  sub_tasks?: CreateSubTaskRepoInput[];
  /** Project Task (Project Management BFD 2.7). */
  project_id?: number | null;
  sprint_id?: number | null;
  /** QA step for a project task: who tests it after the developer finishes. */
  qa_assignee_id?: number | null;
  story_points?: number | null;
  /** Quick create & inline "+ Create" leave allocated_minutes and task_type_id optional. */
  allow_optional_estimate?: boolean;
  /** Optional custom field values keyed by field_id. Required project fields are validated here. */
  custom_fields?: Record<string, CustomFieldRawValue>;
}

const PRIORITIES: TaskPriority[] = ['high', 'medium', 'low'];

/**
 * Task BFD 2.3 / 2.4 / 3.5. Used for Admin tasks, employee (quick) tasks and
 * Project Tasks, so all three follow the same rules.
 */
export class CreateTaskUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly employeeDirectory: EmployeeDirectoryPort,
    private readonly clock: TaskClockPort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly epicRepo?: ProjectEpicRepositoryPort,
    private readonly timeTrackingSettings?: TimeTrackingSettingsPort,
    private readonly versionRepo?: ProjectVersionRepositoryPort,
    private readonly componentRepo?: ProjectComponentRepositoryPort,
    private readonly projectScope?: ProjectScopePort,
    private readonly customFieldRepo?: CustomFieldRepositoryPort,
    private readonly emailOutbox?: TaskEmailOutboxService,
  ) {}

  async execute(command: CreateTaskCommand): Promise<TaskEntity> {
    const fail = (msg: string) => {
      throw new AssigneeValidationError(msg);
    };

    const title = command.title?.trim();
    if (!title) fail('Please enter the Task Name.');
    if (title!.length > 150) fail('Task Name cannot be longer than 150 characters.');

    const isQuick = command.source === 'quick';
    const optionalEstimate = isQuick || Boolean(command.allow_optional_estimate);

    let allocated: number | null = null;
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
        fail(parsed.error ?? 'Allocated Time is mandatory and must be greater than zero.');
      }
      allocated = parsed.minutes;
    } else if (command.allocated_minutes !== undefined && command.allocated_minutes !== null) {
      const parsedAlloc = Number(command.allocated_minutes);
      if (!Number.isInteger(parsedAlloc) || parsedAlloc <= 0 || parsedAlloc > 14400) {
        fail('Allocated Time is mandatory and must be greater than zero.');
      }
      allocated = parsedAlloc;
    } else if (!optionalEstimate) {
      fail('Allocated Time is mandatory and must be greater than zero.');
    }

    const priority = (command.priority || 'medium') as TaskPriority;
    if (!PRIORITIES.includes(priority)) fail('Please select the Priority: High, Medium or Low.');

    const dueDate = parseDueDate(command.due_date);
    if (dueDate === undefined) fail('Please enter a valid Due Date.');
    const startDate = parseDueDate(command.start_date);
    if (startDate === undefined) fail('Please enter a valid Start Date.');
    const rangeError = validateDateRange(startDate, dueDate);
    if (rangeError) fail(rangeError);

    let typeInfo: { code: string; other: string | null } = { code: '', other: null };
    if (command.task_type_id !== undefined && command.task_type_id !== null) {
      typeInfo = await this.checkTaskType(command.task_type_id, command.other_task_type, 'Task Type');
    } else if (!optionalEstimate) {
      typeInfo = await this.checkTaskType(command.task_type_id, command.other_task_type, 'Task Type');
    }

    let issueTypeId: number | null = null;
    if (command.issue_type_id !== undefined && command.issue_type_id !== null) {
      const opt = await this.taskRepo.getIssueTypeOption(Number(command.issue_type_id));
      if (!opt) fail('Please select a valid Issue Type.');
      issueTypeId = opt!.lookup_id;
    }

    let epicId: number | null = null;
    if (command.epic_id !== undefined && command.epic_id !== null) {
      if (!command.project_id) fail('Only project tasks can be assigned to an Epic.');
      if (!this.epicRepo) fail('Epic repository is unavailable.');
      const epic = await this.epicRepo!.findSummaryById(Number(command.epic_id));
      if (!epic || epic.project_id !== command.project_id) {
        fail('Please select a valid Epic belonging to this project.');
      }
      epicId = epic!.epic_id;
    }

    let fixVersionId: number | null = null;
    if (command.fix_version_id !== undefined && command.fix_version_id !== null) {
      if (!command.project_id) fail('Only project tasks can be assigned to a Fix Version.');
      if (!this.versionRepo) fail('Version repository is unavailable.');
      const ver = await this.versionRepo!.findById(Number(command.fix_version_id));
      if (!ver || ver.project_id !== command.project_id) {
        fail('Please select a valid Fix Version belonging to this project.');
      }
      fixVersionId = ver!.version_id;
    }

    let componentIds: number[] = [];
    let resolvedComponents: ProjectComponentEntity[] = [];
    if (command.component_ids !== undefined && command.component_ids !== null && command.component_ids.length > 0) {
      if (!command.project_id) fail('Only project tasks can be assigned to Components.');
      if (!this.componentRepo) fail('Component repository is unavailable.');
      componentIds = Array.from(
        new Set(command.component_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)),
      );
      resolvedComponents = await this.componentRepo!.findManyByIds(componentIds);
      if (
        resolvedComponents.length !== componentIds.length ||
        resolvedComponents.some((c) => c.project_id !== command.project_id)
      ) {
        fail('Please select valid Components belonging to this project.');
      }
    }

    let sprintId: number | null = null;
    if (command.sprint_id !== undefined && command.sprint_id !== null) {
      if (!command.project_id) fail('Only project tasks can be placed in a Sprint.');
      const sp = await this.taskRepo.getSprintInfo(Number(command.sprint_id));
      if (!sp || sp.project_id !== command.project_id) {
        fail('Please select a valid Sprint belonging to this project.');
      } else {
        sprintId = sp.sprint_id;
      }
    }

    const hasSubTasks = Boolean(command.has_sub_tasks);

    // Personal quick tasks assign to creator only; project-scoped quick tasks allow creator/chosen project member.
    let assignees = Array.from(new Set((command.assignee_ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0)));
    if (isQuick && !command.project_id) {
      assignees = [command.creator_emp_id];
    } else if (assignees.length === 0 && resolvedComponents.length > 0 && command.project_id) {
      if (this.projectScope) {
        const proj = await this.projectScope.getAccessibleProject(
          command.project_id,
          command.creator_emp_id,
          true,
        );
        if (proj) {
          const defaultId = resolveDefaultComponentAssignee({
            components: resolvedComponents,
            projectManagerId: proj.project_manager_id ?? null,
            activeMemberIds: new Set(proj.member_ids),
          });
          if (defaultId !== null) {
            assignees = [defaultId];
          }
        }
      }
      if (assignees.length === 0) {
        fail('Choose an assignee');
      }
    } else if (isQuick && command.project_id && assignees.length === 0) {
      assignees = [command.creator_emp_id];
    }

    const validation = validateAssigneeIds(assignees);
    if (!validation.valid) fail('Please select the employee in Assigned To.');

    // Without sub tasks only one employee can be selected (BFD 2.3).
    if (!hasSubTasks && assignees.length !== 1) {
      fail('Only one employee can be selected in Assigned To. Tick "Has Sub Tasks" to share the task.');
    }

    const allActive = await this.employeeDirectory.validateActiveEmployees(assignees);
    if (!allActive) fail('A task can be assigned only to an Active employee.');

    // Optional QA step (project tasks only): the tester must be an active employee other than the developer.
    let qaId: number | null = null;
    if (command.qa_assignee_id) {
      if (!command.project_id) fail('A QA assignee can be set only on a project task.');
      qaId = Number(command.qa_assignee_id);
      if (assignees.includes(qaId)) fail('The QA assignee must be a different person from the developer.');
      if (!(await this.employeeDirectory.validateActiveEmployees([qaId]))) fail('QA can be assigned only to an Active employee.');
    }

    let leadId: number | null = null;
    let subTasks: CreateSubTaskRepoInput[] | undefined;
    if (hasSubTasks) {
      leadId = isQuick ? command.creator_emp_id : Number(command.lead_employee_id || 0) || null;
      if (!leadId) fail('Please select the Lead.');
      if (!assignees.includes(leadId!)) fail('The Lead must be one of the employees in Assigned To.');
      if (!command.sub_tasks || command.sub_tasks.length === 0) fail('Please add at least one sub task, or untick "Has Sub Tasks".');

      subTasks = [];
      for (const [i, st] of command.sub_tasks!.entries()) {
        const stAssignees = isQuick ? [command.creator_emp_id] : Array.from(new Set((st.assignee_ids || []).map(Number)));
        if (!st.title?.trim()) fail(`Please enter the name of sub task ${i + 1}.`);
        if (st.title!.trim().length > 150) fail(`The name of sub task ${i + 1} cannot be longer than 150 characters.`);
        const stPriority = (st.priority || priority) as TaskPriority;
        if (!PRIORITIES.includes(stPriority)) fail(`Please select the Priority of sub task ${i + 1}.`);
        let stOther: string | null = null;
        if (st.task_type_id) {
          stOther = (await this.checkTaskType(st.task_type_id, st.other_task_type, `Task Type of sub task ${i + 1}`)).other;
        }
        const stDue = parseDueDate(st.due_date);
        if (stDue === undefined) fail(`Please enter a valid Due Date for sub task ${i + 1}.`);
        const stStart = parseDueDate(st.start_date);
        if (stStart === undefined) fail(`Please enter a valid Start Date for sub task ${i + 1}.`);
        const stRange = validateDateRange(stStart, stDue);
        if (stRange) fail(`Sub task ${i + 1}: ${stRange}`);
        const stPoints = parseStoryPoints((st as { story_points?: unknown }).story_points);
        subTasks.push({
          start_date: stStart,
          due_date: stDue,
          title: st.title!.trim(),
          description: st.description?.trim() || null,
          priority: stPriority,
          task_type_id: st.task_type_id || null,
          other_task_type: stOther,
          allocated_minutes: st.allocated_minutes || null,
          story_points: stPoints ?? null,
          assignee_ids: stAssignees,
        });
      }
      // Time rules (BFD 2.4) and sub task employees come from the main task.
      const subValidation = validateSubTasks(allocated, subTasks, assignees);
      if (!subValidation.valid) fail(subValidation.error!);
    }

    const parentPoints = parseStoryPoints(command.story_points);
    let customFieldWrites: Array<{ fieldId: number; normalized: NormalizedCustomFieldWrite | null }> = [];
    if (command.project_id && this.customFieldRepo) {
      const projectFields = await this.customFieldRepo.listByProject(command.project_id, false);
      const hasRequiredOrInput =
        projectFields.some((f) => f.is_required) ||
        (command.custom_fields != null && Object.keys(command.custom_fields).length > 0);
      if (hasRequiredOrInput) {
        const proj = this.projectScope
          ? await this.projectScope.getAccessibleProject(command.project_id, command.creator_emp_id, true)
          : null;
        const memberIds = new Set<number>(proj?.member_ids ?? assignees);
        customFieldWrites = validateCustomFieldsForUserCreate(
          projectFields,
          command.custom_fields,
          memberIds,
        );
      }
    }

    const now = this.clock.now();
    const taskCode = await this.taskRepo.getNextTaskCode(now.getFullYear(), command.project_id ?? null);

    const task = await this.taskRepo.createTask({
      task_code: taskCode,
      title: title!,
      description: command.description?.trim() || null,
      priority,
      task_type_id: command.task_type_id ?? null,
      issue_type_id: issueTypeId,
      epic_id: epicId,
      fix_version_id: fixVersionId,
      component_ids: componentIds,
      start_date: startDate ?? null,
      due_date: dueDate ?? null,
      allocated_minutes: allocated,
      story_points: parentPoints ?? null,
      assignee_ids: assignees,
      created_by: command.creator_emp_id,
      source: command.source || 'personal',
      lead_employee_id: leadId,
      has_sub_tasks: hasSubTasks,
      other_task_type: typeInfo.other,
      sub_tasks: subTasks,
      project_id: command.project_id ?? null,
      sprint_id: sprintId,
      qa_assignee_id: qaId,
    });

    if (customFieldWrites.length > 0 && command.project_id && this.customFieldRepo) {
      await this.customFieldRepo.setTaskValues({
        taskId: task.task_id,
        projectId: command.project_id,
        writes: customFieldWrites,
        actorEmpId: command.creator_emp_id,
        historyEntries: [],
      });
    }

    // In-app notification when a task is assigned (BFD 2.5). Sub task employees get their own sub task.
    const recipients = new Set<number>();
    if (hasSubTasks) {
      for (const st of subTasks || []) st.assignee_ids.forEach((id) => recipients.add(id));
      if (leadId) recipients.add(leadId);
    } else {
      assignees.forEach((id) => recipients.add(id));
    }
    recipients.delete(command.creator_emp_id);
    const inputs = Array.from(recipients).map((id) => ({
      recipient_id: id,
      kind: 'task_assigned',
      title: `Task assigned: ${task.task_code}`,
      body: `You have been assigned the task "${task.title}".`,
      entity_type: 'task',
      entity_id: task.task_id,
      created_by: command.creator_emp_id,
      event_key: 'issue_assigned' as const,
    }));
    if (qaId && qaId !== command.creator_emp_id) {
      inputs.push({
        recipient_id: qaId,
        kind: 'task_qa_assigned',
        title: `Assigned as QA: ${task.task_code}`,
        body: `You will test "${task.title}" once the developer finishes it.`,
        entity_type: 'task',
        entity_id: task.task_id,
        created_by: command.creator_emp_id,
        event_key: 'issue_assigned' as const,
      });
    }
    // An employee added their own task to a project: its Project Manager approves it later, so they hear about it now.
    if (isQuick && command.project_id && this.projectScope) {
      const proj = await this.projectScope
        .getAccessibleProject(command.project_id, command.creator_emp_id, true)
        .catch(() => null);
      const pmId = proj?.project_manager_id;
      if (proj && pmId && pmId !== command.creator_emp_id && !inputs.some((i) => i.recipient_id === pmId)) {
        const creator = proj.members.find((m) => m.emp_id === command.creator_emp_id)?.name ?? 'A team member';
        await this.createNotificationUseCase
          .executeMany([
            {
              recipient_id: pmId,
              kind: 'task_linked_to_project',
              title: `New task in ${proj.project_no}: ${task.task_code}`,
              body: `${creator} added "${task.title}" to your project. You will approve it once it is submitted.`,
              entity_type: 'task',
              entity_id: task.task_id,
              created_by: command.creator_emp_id,
            },
          ])
          .catch(() => {});
      }
    }
    if (inputs.length) {
      await this.createNotificationUseCase.executeMany(inputs).catch(() => {});
      if (this.emailOutbox) {
        const emailRecipients = inputs.map((i) => i.recipient_id);
        await this.emailOutbox
          .enqueue({
            recipientIds: emailRecipients,
            actorId: command.creator_emp_id,
            eventKey: 'issue_assigned',
            taskId: task.task_id,
            taskCode: task.task_code,
            taskTitle: task.title,
            summaryLine: `Assigned "${task.title}" to you`,
          })
          .catch(() => {});
      }
    }

    return task;
  }

  /** Task Type is mandatory; "Others" needs its own text (max 100), saved with this task only. */
  private async checkTaskType(typeId: number | null | undefined, other: string | null | undefined, label: string) {
    if (!typeId) throw new AssigneeValidationError(`Please select the ${label}.`);
    const code = await this.taskRepo.getTaskTypeCode(Number(typeId));
    if (!code) throw new AssigneeValidationError(`Please select a valid ${label}.`);
    if (code === 'other') {
      const text = (other || '').trim();
      if (!text) throw new AssigneeValidationError('Please enter the Other Task Type.');
      if (text.length > 100) throw new AssigneeValidationError('Other Task Type cannot be longer than 100 characters.');
      return { code, other: text };
    }
    return { code, other: null as string | null };
  }
}
