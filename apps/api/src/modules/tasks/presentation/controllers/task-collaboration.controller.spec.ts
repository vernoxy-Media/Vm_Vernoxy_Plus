import { TaskCollaborationController } from './task-collaboration.controller';

describe('TaskCollaborationController socket privacy', () => {
  function setup(projectId: number | null, viewerEmpIds: number[]) {
    const accessPolicy = {
      canManageOrganization: jest.fn().mockResolvedValue(false),
      canManageCompanies: jest.fn().mockResolvedValue(false),
      canManageTasks: jest.fn().mockResolvedValue(false),
    };
    const eventsService = {
      emitToProject: jest.fn(),
      emitToUsers: jest.fn(),
      emitToBoard: jest.fn(),
    } as any;

    const fakeComment = {
      comment_id: 77,
      task_id: 10,
      parent_comment_id: null,
      author_emp_id: 5,
      author_name: 'Alice',
      author_avatar: null,
      body: 'TOP SECRET SALARY OR CLIENT TEXT',
      mentioned_emp_ids: [],
      mentioned_employees: [],
      attachments: [{ attachment_id: 9, name: 'secret.pdf', mime: 'application/pdf', size: 100, url: '/api/v1/attachments/9/download' }],
      reactions: [],
      is_edited: false,
      edited_at: null,
      created_at: new Date(),
      updated_at: null,
      replies: [],
    };

    const createComment = {
      execute: jest.fn().mockResolvedValue({
        comment: fakeComment,
        project_id: projectId,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const attachTaskLabel = {
      execute: jest.fn().mockResolvedValue({
        labels: [{ label_id: 3, project_id: projectId ?? 15, name: 'bugfix', color: '#DE350B', description: null }],
        project_id: projectId ?? 15,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const detachTaskLabel = {
      execute: jest.fn().mockResolvedValue({
        labels: [],
        project_id: projectId ?? 15,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const watchSelf = {
      execute: jest.fn().mockResolvedValue({
        watchers: [],
        is_watching: true,
        can_manage: false,
        project_id: projectId,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const unwatchSelf = {
      execute: jest.fn().mockResolvedValue({
        watchers: [],
        is_watching: false,
        can_manage: false,
        project_id: projectId,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const addWatcher = {
      execute: jest.fn().mockResolvedValue({
        watchers: [],
        is_watching: false,
        can_manage: true,
        project_id: projectId,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const removeWatcher = {
      execute: jest.fn().mockResolvedValue({
        watchers: [],
        is_watching: false,
        can_manage: true,
        project_id: projectId,
        viewer_emp_ids: viewerEmpIds,
      }),
    } as any;

    const createLink = {
      execute: jest.fn().mockResolvedValue({
        task_link_id: 55,
        groups: [],
        can_manage: true,
        audiences: [
          { task_id: 10, project_id: projectId, viewer_emp_ids: viewerEmpIds },
          { task_id: 25, project_id: projectId === null ? null : 22, viewer_emp_ids: [8, 9] },
        ],
      }),
    } as any;

    const removeLink = {
      execute: jest.fn().mockResolvedValue({
        task_link_id: 55,
        groups: [],
        can_manage: true,
        audiences: [
          { task_id: 10, project_id: projectId, viewer_emp_ids: viewerEmpIds },
          { task_id: 25, project_id: projectId === null ? null : 22, viewer_emp_ids: [8, 9] },
        ],
      }),
    } as any;

    const controller = new TaskCollaborationController(
      accessPolicy,
      eventsService,
      {} as any,
      {} as any,
      createComment,
      {} as any,
      {} as any,
      {} as any,
      attachTaskLabel,
      detachTaskLabel,
      {} as any,
      {} as any,
      {} as any,
      watchSelf,
      unwatchSelf,
      addWatcher,
      removeWatcher,
      {} as any,
      {} as any,
      {} as any,
      createLink,
      removeLink,
    );

    return { controller, eventsService };
  }

  it('emits only { task_id, comment_id, project_id } to both the project room and viewer user:<id> rooms on project tasks and never to tasks:board', async () => {
    const { controller, eventsService } = setup(15, [1, 5]);

    await controller.createComment(10, { body: 'TOP SECRET SALARY OR CLIENT TEXT' } as any, {
      user: { emp_id: 5 },
    } as any);

    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:comment_added', {
      task_id: 10,
      comment_id: 77,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:comment_added', {
      task_id: 10,
      comment_id: 77,
      project_id: 15,
    });
  });

  it('emits only ids to viewable user:<id> rooms on personal/quick tasks and never to tasks:board', async () => {
    const { controller, eventsService } = setup(null, [1, 5]);

    await controller.createComment(10, { body: 'TOP SECRET SALARY OR CLIENT TEXT' } as any, {
      user: { emp_id: 5 },
    } as any);

    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).not.toHaveBeenCalled();
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:comment_added', {
      task_id: 10,
      comment_id: 77,
      project_id: null,
    });
  });

  it('emits only { task_id, project_id } on task:labels_updated to project and viewer user rooms and never to tasks:board', async () => {
    const { controller, eventsService } = setup(15, [1, 5]);

    await controller.attachLabel(10, { label_id: 3 }, { user: { emp_id: 5 } } as any);

    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:labels_updated', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:labels_updated', {
      task_id: 10,
      project_id: 15,
    });

    eventsService.emitToProject.mockClear();
    eventsService.emitToUsers.mockClear();

    await controller.detachLabel(10, 3, { user: { emp_id: 5 } } as any);

    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:labels_updated', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:labels_updated', {
      task_id: 10,
      project_id: 15,
    });
  });

  it('emits only { task_id, project_id } on task:watchers-changed to project and viewer user rooms and never to tasks:board', async () => {
    const { controller, eventsService } = setup(15, [1, 5]);

    await controller.watchSelf(10, { user: { emp_id: 5 } } as any);
    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });

    eventsService.emitToProject.mockClear();
    eventsService.emitToUsers.mockClear();

    await controller.unwatchSelf(10, { user: { emp_id: 5 } } as any);
    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });

    eventsService.emitToProject.mockClear();
    eventsService.emitToUsers.mockClear();

    await controller.addWatcher(10, { employee_id: 8 }, { user: { emp_id: 5 } } as any);
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });

    eventsService.emitToProject.mockClear();
    await controller.removeWatcher(10, 8, { user: { emp_id: 5 } } as any);
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:watchers-changed', {
      task_id: 10,
      project_id: 15,
    });
  });

  it('emits only { task_id, project_id } on task:links-changed to both tasks audiences and never to tasks:board', async () => {
    const { controller, eventsService } = setup(15, [1, 5]);

    await controller.createLink(
      10,
      { link_type_id: 1, target_task_id: 25, direction: 'outward' },
      { user: { emp_id: 5 } } as any,
    );

    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:links-changed', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToProject).toHaveBeenCalledWith(22, 'task:links-changed', {
      task_id: 25,
      project_id: 22,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([1, 5], 'task:links-changed', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToUsers).toHaveBeenCalledWith([8, 9], 'task:links-changed', {
      task_id: 25,
      project_id: 22,
    });

    eventsService.emitToProject.mockClear();
    eventsService.emitToUsers.mockClear();

    await controller.removeLink(10, 55, { user: { emp_id: 5 } } as any);
    expect(eventsService.emitToBoard).not.toHaveBeenCalled();
    expect(eventsService.emitToProject).toHaveBeenCalledWith(15, 'task:links-changed', {
      task_id: 10,
      project_id: 15,
    });
    expect(eventsService.emitToProject).toHaveBeenCalledWith(22, 'task:links-changed', {
      task_id: 25,
      project_id: 22,
    });
  });
});
