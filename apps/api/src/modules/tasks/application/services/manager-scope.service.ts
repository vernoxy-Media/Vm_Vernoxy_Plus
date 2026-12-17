import { AssigneeValidationError, TaskNotFoundError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { AccessibleProject, ManagedProject, ProjectScopePort } from '../../domain/ports/project-scope.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';

export interface ScopedPeople {
  assignee_ids?: number[];
  lead_employee_id?: number | null;
  qa_assignee_id?: number | null;
  sub_tasks?: { assignee_ids?: number[] }[];
}

const peopleOf = (input: ScopedPeople): number[] =>
  [
    ...(input.assignee_ids ?? []),
    ...(input.sub_tasks ?? []).flatMap((s) => s.assignee_ids ?? []),
    input.lead_employee_id,
    input.qa_assignee_id,
  ]
    .filter((id): id is number => Boolean(id))
    .map(Number);

/**
 * Limits Task Management for a Project Manager to the projects they manage.
 * `managerId` is null for an Admin, who is not limited.
 */
export class ManagerScopeService {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly projectScope: ProjectScopePort,
  ) {}

  listManagedProjects(empId: number): Promise<ManagedProject[]> {
    return this.projectScope.listManagedProjects(empId);
  }

  listAccessibleProjects(empId: number, isAdmin: boolean): Promise<AccessibleProject[]> {
    return this.projectScope.listAccessibleProjects(empId, isAdmin);
  }

  getAccessibleProject(projectId: number, empId: number, isAdmin: boolean): Promise<AccessibleProject | null> {
    return this.projectScope.getAccessibleProject(projectId, empId, isAdmin);
  }

  /** A subtask belongs to its parent's project. A task without a project is outside every manager's scope. */
  async assertTask(managerId: number | null, taskId: number): Promise<void> {
    if (managerId === null) return;
    if ((await this.taskRepo.getTaskProjectManagerId(taskId)) !== managerId) {
      throw new TaskPermissionDeniedError('You can manage only the tasks of projects you manage.');
    }
  }

  /** Returns the project a Project Manager's new task is created in. */
  async assertCreate(managerId: number, input: ScopedPeople & { project_id?: number | null }): Promise<number> {
    if (!input.project_id) throw new AssigneeValidationError('Please select the Project.');
    const project = await this.managedProject(managerId, Number(input.project_id));
    this.assertMembers(project, peopleOf(input));
    return project.project_id;
  }

  async assertUpdate(managerId: number | null, taskId: number, changes: ScopedPeople): Promise<void> {
    if (managerId === null) return;
    await this.assertTask(managerId, taskId);
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new TaskNotFoundError(taskId);
    const project = await this.managedProject(managerId, Number(task.project_id));
    // Someone already on the task may stay on it even after leaving the project team; only new people are checked.
    const current = new Set<number | null | undefined>([
      ...task.assignees.map((a) => a.employee_id),
      task.lead_employee_id,
      task.qa_assignee_id,
    ]);
    this.assertMembers(project, peopleOf(changes).filter((id) => !current.has(id)));
  }

  private async managedProject(managerId: number, projectId: number): Promise<ManagedProject> {
    const projects = await this.projectScope.listManagedProjects(managerId);
    const project = projects.find((p) => p.project_id === projectId);
    if (!project) throw new TaskPermissionDeniedError('You can manage only the tasks of projects you manage.');
    return project;
  }

  private assertMembers(project: ManagedProject, ids: number[]): void {
    if (ids.some((id) => !project.member_ids.includes(id))) {
      throw new AssigneeValidationError('Tasks can be assigned only to employees of this project.');
    }
  }
}
