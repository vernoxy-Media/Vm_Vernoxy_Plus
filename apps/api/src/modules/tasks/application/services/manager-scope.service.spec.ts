import { ManagerScopeService } from './manager-scope.service';
import { AssigneeValidationError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';

const MANAGER = 7;

function build(task: Record<string, unknown> = {}, taskManagerId: number | null = MANAGER) {
  const repo: any = {
    getTaskProjectManagerId: jest.fn().mockResolvedValue(taskManagerId),
    findById: jest.fn().mockResolvedValue({
      task_id: 100,
      project_id: 1,
      lead_employee_id: null,
      qa_assignee_id: null,
      assignees: [{ employee_id: 8 }],
      ...task,
    }),
  };
  const scope: any = {
    listManagedProjects: jest.fn().mockResolvedValue([
      { project_id: 1, project_no: 'P-1', project_name: 'Website', member_ids: [7, 8, 9] },
      { project_id: 2, project_no: 'P-2', project_name: 'CRM', member_ids: [7, 10] },
    ]),
  };
  return { repo, scope, service: new ManagerScopeService(repo, scope) };
}

describe('ManagerScopeService', () => {
  describe('assertTask', () => {
    it('does not limit an Admin', async () => {
      const { service, repo } = build({}, null);
      await expect(service.assertTask(null, 100)).resolves.toBeUndefined();
      expect(repo.getTaskProjectManagerId).not.toHaveBeenCalled();
    });

    it('allows a task of a project the manager manages', async () => {
      await expect(build().service.assertTask(MANAGER, 100)).resolves.toBeUndefined();
    });

    it("blocks another manager's task", async () => {
      await expect(build({}, 55).service.assertTask(MANAGER, 100)).rejects.toThrow(TaskPermissionDeniedError);
    });

    it('blocks a task that has no project', async () => {
      await expect(build({}, null).service.assertTask(MANAGER, 100)).rejects.toThrow(TaskPermissionDeniedError);
    });
  });

  describe('assertCreate', () => {
    it('requires a project', async () => {
      await expect(build().service.assertCreate(MANAGER, { assignee_ids: [8] })).rejects.toThrow('Please select the Project.');
    });

    it('blocks a project the manager does not manage', async () => {
      await expect(build().service.assertCreate(MANAGER, { project_id: 99, assignee_ids: [8] })).rejects.toThrow(TaskPermissionDeniedError);
    });

    it('returns the project when everyone chosen is on its team', async () => {
      await expect(
        build().service.assertCreate(MANAGER, { project_id: 1, assignee_ids: [8], qa_assignee_id: 9, sub_tasks: [{ assignee_ids: [7] }] }),
      ).resolves.toBe(1);
    });

    it.each([
      ['assignee', { assignee_ids: [10] }],
      ['lead', { assignee_ids: [8], lead_employee_id: 10 }],
      ['QA', { assignee_ids: [8], qa_assignee_id: 10 }],
      ['sub-task assignee', { assignee_ids: [8], sub_tasks: [{ assignee_ids: [10] }] }],
    ])("blocks an %s who is only on another project's team", async (_label, people) => {
      await expect(build().service.assertCreate(MANAGER, { project_id: 1, ...people })).rejects.toThrow(AssigneeValidationError);
    });
  });

  describe('assertUpdate', () => {
    it('does not limit an Admin', async () => {
      const { service, scope } = build();
      await expect(service.assertUpdate(null, 100, { assignee_ids: [500] })).resolves.toBeUndefined();
      expect(scope.listManagedProjects).not.toHaveBeenCalled();
    });

    it("blocks editing another manager's task", async () => {
      await expect(build({}, 55).service.assertUpdate(MANAGER, 100, {})).rejects.toThrow(TaskPermissionDeniedError);
    });

    it('blocks reassigning to someone outside the project team', async () => {
      await expect(build().service.assertUpdate(MANAGER, 100, { assignee_ids: [10] })).rejects.toThrow(AssigneeValidationError);
    });

    it('allows reassigning inside the project team', async () => {
      await expect(build().service.assertUpdate(MANAGER, 100, { assignee_ids: [9] })).resolves.toBeUndefined();
    });

    it('lets someone already on the task stay after leaving the team', async () => {
      const { service } = build({ assignees: [{ employee_id: 42 }] });
      await expect(service.assertUpdate(MANAGER, 100, { assignee_ids: [42] })).resolves.toBeUndefined();
    });
  });
});
