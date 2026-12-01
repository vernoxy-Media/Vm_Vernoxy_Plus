import { TaskLabelEntity } from '../../domain/entities/task-label.entity';
import { TaskLabelNotFoundError } from '../../domain/errors/task.errors';
import { TaskLabelRepositoryPort } from '../../domain/ports/task-label.repository.port';
import {
  validateLabelColor,
  validateLabelDescription,
  validateLabelName,
} from '../../domain/services/issue-collaboration-policy';

export class ListProjectLabelsUseCase {
  constructor(private readonly labelRepo: TaskLabelRepositoryPort) {}

  async execute(projectId: number): Promise<TaskLabelEntity[]> {
    return this.labelRepo.listProjectLabels(projectId);
  }
}

export class CreateProjectLabelUseCase {
  constructor(private readonly labelRepo: TaskLabelRepositoryPort) {}

  async execute(command: {
    projectId: number;
    name: string;
    color: string;
    description?: string | null;
    actorEmpId: number;
  }): Promise<TaskLabelEntity> {
    const name = validateLabelName(command.name);
    const color = validateLabelColor(command.color);
    const description = validateLabelDescription(command.description);

    return this.labelRepo.createProjectLabel({
      project_id: command.projectId,
      name,
      color,
      description,
      actor_emp_id: command.actorEmpId,
    });
  }
}

export class UpdateProjectLabelUseCase {
  constructor(private readonly labelRepo: TaskLabelRepositoryPort) {}

  async execute(command: {
    projectId: number;
    labelId: number;
    name?: string;
    color?: string;
    description?: string | null;
    actorEmpId: number;
  }): Promise<TaskLabelEntity> {
    const existing = await this.labelRepo.findLabelById(command.labelId);
    if (!existing || existing.project_id !== command.projectId) {
      throw new TaskLabelNotFoundError(command.labelId);
    }

    const name = command.name !== undefined ? validateLabelName(command.name) : undefined;
    const color = command.color !== undefined ? validateLabelColor(command.color) : undefined;
    const description =
      command.description !== undefined
        ? validateLabelDescription(command.description)
        : undefined;

    return this.labelRepo.updateProjectLabel(command.labelId, {
      name,
      color,
      description,
      actor_emp_id: command.actorEmpId,
    });
  }
}

export class DeleteProjectLabelUseCase {
  constructor(private readonly labelRepo: TaskLabelRepositoryPort) {}

  async execute(command: {
    projectId: number;
    labelId: number;
    actorEmpId: number;
  }): Promise<void> {
    const existing = await this.labelRepo.findLabelById(command.labelId);
    if (!existing || existing.project_id !== command.projectId) {
      throw new TaskLabelNotFoundError(command.labelId);
    }

    await this.labelRepo.softDeleteProjectLabel(command.labelId, command.actorEmpId);
  }
}
