import {
  EpicStatusCategory,
  ProjectEpicDetailEntity,
  ProjectEpicEntity,
} from '../../domain/entities/project-epic.entity';
import {
  ProjectEpicNotFoundError,
  ProjectEpicValidationError,
} from '../../domain/errors/task.errors';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import {
  VALID_EPIC_STATUS_CATEGORIES,
  normalizeEpicColor,
  normalizeEpicName,
  validateEpicDates,
} from '../../domain/services/epic-rules';

function runValidation<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err: any) {
    throw new ProjectEpicValidationError(err?.message || 'Invalid epic data');
  }
}

export class ListProjectEpicsUseCase {
  constructor(private readonly epicRepo: ProjectEpicRepositoryPort) {}

  async execute(projectId: number): Promise<ProjectEpicEntity[]> {
    return this.epicRepo.listByProject(projectId);
  }
}

export class GetProjectEpicDetailUseCase {
  constructor(private readonly epicRepo: ProjectEpicRepositoryPort) {}

  async execute(command: {
    projectId: number;
    epicId: number;
    viewerEmpId: number;
    seesEverything: boolean;
  }): Promise<ProjectEpicDetailEntity> {
    const detail = await this.epicRepo.getDetail(
      command.projectId,
      command.epicId,
      command.viewerEmpId,
      command.seesEverything,
    );
    if (!detail) {
      throw new ProjectEpicNotFoundError(command.epicId);
    }
    return detail;
  }
}

export class CreateProjectEpicUseCase {
  constructor(private readonly epicRepo: ProjectEpicRepositoryPort) {}

  async execute(command: {
    projectId: number;
    name: string;
    summary?: string | null;
    color?: string | null;
    start_date?: string | null;
    due_date?: string | null;
    status_category?: EpicStatusCategory;
    owner_emp_id?: number | null;
    actorEmpId: number;
  }): Promise<ProjectEpicEntity> {
    const name = runValidation(() => normalizeEpicName(command.name));
    const color = runValidation(() => normalizeEpicColor(command.color));
    const dates = runValidation(() =>
      validateEpicDates(command.start_date, command.due_date),
    );
    const statusCategory = command.status_category ?? 'todo';
    if (!VALID_EPIC_STATUS_CATEGORIES.includes(statusCategory)) {
      throw new ProjectEpicValidationError('Invalid epic status category.');
    }
    if (command.owner_emp_id !== undefined && command.owner_emp_id !== null) {
      const ok = await this.epicRepo.isProjectMemberOrPm(
        command.projectId,
        command.owner_emp_id,
      );
      if (!ok) {
        throw new ProjectEpicValidationError(
          'Epic owner must be an active member or manager of this project.',
        );
      }
    }

    return this.epicRepo.createEpic({
      project_id: command.projectId,
      name,
      summary: command.summary?.trim() || null,
      color,
      start_date: dates.start_date,
      due_date: dates.due_date,
      status_category: statusCategory,
      owner_emp_id: command.owner_emp_id ?? null,
      actor_emp_id: command.actorEmpId,
    });
  }
}

export class UpdateProjectEpicUseCase {
  constructor(private readonly epicRepo: ProjectEpicRepositoryPort) {}

  async execute(command: {
    projectId: number;
    epicId: number;
    name?: string;
    summary?: string | null;
    color?: string | null;
    start_date?: string | null;
    due_date?: string | null;
    status_category?: EpicStatusCategory;
    owner_emp_id?: number | null;
    actorEmpId: number;
  }): Promise<ProjectEpicEntity> {
    const existing = await this.epicRepo.findById(command.epicId);
    if (!existing || existing.project_id !== command.projectId) {
      throw new ProjectEpicNotFoundError(command.epicId);
    }

    const name =
      command.name !== undefined
        ? runValidation(() => normalizeEpicName(command.name!))
        : undefined;
    const color =
      command.color !== undefined
        ? runValidation(() => normalizeEpicColor(command.color))
        : undefined;

    const nextStart =
      command.start_date !== undefined ? command.start_date : existing.start_date;
    const nextDue =
      command.due_date !== undefined ? command.due_date : existing.due_date;
    const dates = runValidation(() => validateEpicDates(nextStart, nextDue));

    if (
      command.status_category !== undefined &&
      !VALID_EPIC_STATUS_CATEGORIES.includes(command.status_category)
    ) {
      throw new ProjectEpicValidationError('Invalid epic status category.');
    }

    if (command.owner_emp_id !== undefined && command.owner_emp_id !== null) {
      const ok = await this.epicRepo.isProjectMemberOrPm(
        command.projectId,
        command.owner_emp_id,
      );
      if (!ok) {
        throw new ProjectEpicValidationError(
          'Epic owner must be an active member or manager of this project.',
        );
      }
    }

    return this.epicRepo.updateEpic(command.epicId, {
      ...(name !== undefined ? { name } : {}),
      ...(command.summary !== undefined
        ? { summary: command.summary?.trim() || null }
        : {}),
      ...(color !== undefined ? { color } : {}),
      ...(command.start_date !== undefined ? { start_date: dates.start_date } : {}),
      ...(command.due_date !== undefined ? { due_date: dates.due_date } : {}),
      ...(command.status_category !== undefined
        ? { status_category: command.status_category }
        : {}),
      ...(command.owner_emp_id !== undefined
        ? { owner_emp_id: command.owner_emp_id }
        : {}),
      actor_emp_id: command.actorEmpId,
    });
  }
}

export class DeleteProjectEpicUseCase {
  constructor(private readonly epicRepo: ProjectEpicRepositoryPort) {}

  async execute(command: {
    projectId: number;
    epicId: number;
    actorEmpId: number;
  }): Promise<{ deleted: true; epic_id: number; epic_key: string; unlinked_task_ids: number[] }> {
    const existing = await this.epicRepo.findById(command.epicId);
    if (!existing || existing.project_id !== command.projectId) {
      throw new ProjectEpicNotFoundError(command.epicId);
    }

    const res = await this.epicRepo.deleteEpic(
      command.projectId,
      command.epicId,
      command.actorEmpId,
    );
    return {
      deleted: true,
      epic_id: command.epicId,
      epic_key: res.epic_key,
      unlinked_task_ids: res.unlinked_task_ids,
    };
  }
}
