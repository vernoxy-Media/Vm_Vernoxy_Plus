import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  InvalidStageTransitionError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';

export interface ConvertQuickTaskCommand {
  taskId: number;
  project_id: number;
  issue_type_id?: number | null;
  epic_id?: number | null;
  sprint_id?: number | null;
  actorEmpId: number;
  actorName?: string;
  isAdmin: boolean;
}

export class ConvertQuickTaskUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly epicRepo?: ProjectEpicRepositoryPort,
  ) {}

  async execute(command: ConvertQuickTaskCommand): Promise<TaskEntity> {
    const existing = await this.taskRepo.findById(command.taskId);
    if (!existing) {
      throw new TaskNotFoundError(command.taskId);
    }

    if (existing.source !== 'quick' || existing.project_id !== null) {
      throw new AssigneeValidationError('Only personal quick tasks can be converted to a project task.');
    }

    if (existing.stage === 'completed') {
      throw new InvalidStageTransitionError(
        'Completed tasks cannot be converted. Reopen the task first.',
      );
    }

    const isReporter = existing.created_by !== null && existing.created_by === command.actorEmpId;
    if (!command.isAdmin && !isReporter) {
      throw new TaskPermissionDeniedError(
        'Only the Reporter or an Admin can convert this quick task to a project task.',
      );
    }

    const project = await this.projectScope.getAccessibleProject(
      command.project_id,
      command.actorEmpId,
      command.isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError('You do not have access to the selected project.');
    }

    const nonMembers = existing.assignees.filter((a) => !project.member_ids.includes(a.employee_id));
    if (nonMembers.length > 0) {
      throw new AssigneeValidationError(
        'Current task assignees must be active members of the selected project.',
      );
    }

    let issueTypeId: number | null | undefined = undefined;
    if (command.issue_type_id !== undefined) {
      if (command.issue_type_id === null) {
        issueTypeId = null;
      } else {
        const opt = await this.taskRepo.getIssueTypeOption(Number(command.issue_type_id));
        if (!opt) throw new AssigneeValidationError('Please select a valid Issue Type.');
        issueTypeId = opt.lookup_id;
      }
    }

    let epicId: number | null | undefined = undefined;
    if (command.epic_id !== undefined) {
      if (command.epic_id === null) {
        epicId = null;
      } else {
        if (!this.epicRepo) throw new AssigneeValidationError('Epic repository is unavailable.');
        const epic = await this.epicRepo.findSummaryById(Number(command.epic_id));
        if (!epic || epic.project_id !== command.project_id) {
          throw new AssigneeValidationError('Please select a valid Epic belonging to this project.');
        }
        epicId = epic.epic_id;
      }
    }

    let sprintId: number | null | undefined = undefined;
    if (command.sprint_id !== undefined) {
      if (command.sprint_id === null) {
        sprintId = null;
      } else {
        const sprint = await this.taskRepo.getSprintInfo(Number(command.sprint_id));
        if (!sprint || sprint.project_id !== command.project_id) {
          throw new AssigneeValidationError('Please select a valid Sprint belonging to this project.');
        }
        sprintId = sprint.sprint_id;
      }
    }

    const converted = await this.taskRepo.convertQuickTask(existing.task_id, {
      project_id: command.project_id,
      issue_type_id: issueTypeId,
      epic_id: epicId,
      sprint_id: sprintId,
      actor_emp_id: command.actorEmpId,
    });

    // From now on the Project Manager approves this work, so they are told, also when it is already waiting for approval.
    const pmId = project.project_manager_id;
    if (pmId && pmId !== command.actorEmpId) {
      const who = command.actorName ?? 'A team member';
      this.createNotificationUseCase
        .executeMany([
          converted.stage === 'requested'
            ? {
                recipient_id: pmId,
                kind: 'task_review_requested',
                title: `Submitted for Review: ${converted.task_code}`,
                body: `${who} linked "${converted.title}" to your project. It is waiting for your approval.`,
                entity_type: 'task',
                entity_id: converted.task_id,
                created_by: command.actorEmpId,
              }
            : {
                recipient_id: pmId,
                kind: 'task_linked_to_project',
                title: `Task linked to ${project.project_no}: ${converted.task_code}`,
                body: `${who} linked "${converted.title}" to your project. You will approve it once it is submitted.`,
                entity_type: 'task',
                entity_id: converted.task_id,
                created_by: command.actorEmpId,
              },
        ])
        .catch(() => {});
    }

    const assigneeRecipients = converted.assignees
      .map((a) => a.employee_id)
      .filter((id) => id !== command.actorEmpId && id !== pmId);
    if (assigneeRecipients.length > 0) {
      this.createNotificationUseCase
        .executeMany(
          assigneeRecipients.map((recipientId) => ({
            recipient_id: recipientId,
            kind: 'task_assigned',
            title: `Moved to ${project.project_no}: ${converted.task_code}`,
            body: `Quick task "${converted.title}" was moved into project ${project.project_name}.`,
            entity_type: 'task',
            entity_id: converted.task_id,
            created_by: command.actorEmpId,
          })),
        )
        .catch(() => {});
    }

    return converted;
  }
}
