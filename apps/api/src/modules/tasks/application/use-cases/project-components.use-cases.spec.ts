import {
  ProjectComponentValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import {
  CreateProjectComponentUseCase,
  DeleteProjectComponentUseCase,
  SetTaskComponentsUseCase,
  UpdateProjectComponentUseCase,
} from './project-components.use-cases';

describe('project-components use cases', () => {
  const makeRepo = () => ({
    listByProject: jest.fn(),
    findById: jest.fn(),
    findManyByIds: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    setTaskComponents: jest.fn(),
  });

  const makeScope = (isPm: boolean) => ({
    listManagedProjects: jest.fn(),
    listAccessibleProjects: jest.fn(),
    getAccessibleProject: jest.fn().mockResolvedValue({
      project_id: 10,
      project_no: 'PRJ-1',
      project_name: 'Pulse',
      is_pm: isPm,
      project_manager_id: 1,
      member_ids: [1, 2, 3],
      members: [],
    }),
  });

  const makePolicy = (isAdmin: boolean) =>
    ({ canManageTasks: jest.fn().mockResolvedValue(isAdmin) }) as any;

  it('allows PM to create component with valid lead', async () => {
    const repo = makeRepo();
    repo.create.mockResolvedValue({ component_id: 5, name: 'API' });
    const uc = new CreateProjectComponentUseCase(
      repo as any,
      makeScope(true) as any,
      makePolicy(false),
    );
    await uc.execute({
      projectId: 10,
      name: 'API',
      lead_emp_id: 2,
      default_assignee: 'component_lead',
      actorEmpId: 1,
    });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 10,
        name: 'API',
        leadEmpId: 2,
        defaultAssignee: 'component_lead',
      }),
    );
  });

  it('rejects non-PM member when creating/updating/deleting components', async () => {
    const repo = makeRepo();
    repo.findById.mockResolvedValue({ component_id: 5, project_id: 10 });
    const createUc = new CreateProjectComponentUseCase(
      repo as any,
      makeScope(false) as any,
      makePolicy(false),
    );
    await expect(
      createUc.execute({ projectId: 10, name: 'API', actorEmpId: 2 }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    const updateUc = new UpdateProjectComponentUseCase(
      repo as any,
      makeScope(false) as any,
      makePolicy(false),
    );
    await expect(
      updateUc.execute({ projectId: 10, componentId: 5, name: 'Web', actorEmpId: 2 }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    const delUc = new DeleteProjectComponentUseCase(
      repo as any,
      makeScope(false) as any,
      makePolicy(false),
    );
    await expect(
      delUc.execute({ projectId: 10, componentId: 5, actorEmpId: 2 }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('rejects lead outside project members', async () => {
    const repo = makeRepo();
    const uc = new CreateProjectComponentUseCase(
      repo as any,
      makeScope(true) as any,
      makePolicy(false),
    );
    await expect(
      uc.execute({
        projectId: 10,
        name: 'API',
        lead_emp_id: 99,
        actorEmpId: 1,
      }),
    ).rejects.toThrow(ProjectComponentValidationError);
  });

  it('allows setting components on a sub-task if user can edit collaboration fields', async () => {
    const repo = makeRepo();
    repo.findManyByIds.mockResolvedValue([
      { component_id: 7, project_id: 10, name: 'Auth' },
    ]);
    repo.setTaskComponents.mockResolvedValue({
      previous_components: [],
      next_components: [{ component_id: 7, name: 'Auth' }],
    });

    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({
        task: {
          task_id: 42,
          parent_task_id: 40,
          project_id: 10,
          project_manager_id: 1,
          stage: 'in_progress',
          assignees: [{ employee_id: 2 }],
          lead_employee_id: null,
          qa_assignee_id: null,
        },
      }),
    };

    const uc = new SetTaskComponentsUseCase(
      getTaskDetail as any,
      repo as any,
      makePolicy(false),
    );
    const res = await uc.execute({
      taskId: 42,
      componentIds: [7],
      actorEmpId: 2,
    });
    expect(res.next_components).toEqual([{ component_id: 7, name: 'Auth' }]);
  });

  it('rejects components from another project when setting on a task', async () => {
    const repo = makeRepo();
    repo.findManyByIds.mockResolvedValue([
      { component_id: 8, project_id: 99, name: 'Other' },
    ]);
    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({
        task: {
          task_id: 42,
          parent_task_id: null,
          project_id: 10,
          project_manager_id: 1,
          stage: 'assigned',
          assignees: [{ employee_id: 2 }],
          lead_employee_id: null,
          qa_assignee_id: null,
        },
      }),
    };

    const uc = new SetTaskComponentsUseCase(
      getTaskDetail as any,
      repo as any,
      makePolicy(false),
    );
    await expect(
      uc.execute({ taskId: 42, componentIds: [8], actorEmpId: 1 }),
    ).rejects.toThrow(ProjectComponentValidationError);
  });
});
