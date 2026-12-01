import { AccessPolicy } from '../../../auth/public-api';
import { ApproverResolverPort } from '../../domain/ports/approver-resolver.port';
import { TaskCommentRepositoryPort } from '../../domain/ports/task-comment.repository.port';
import { TaskAudienceService } from './task-audience.service';

describe('TaskAudienceService', () => {
  function setup() {
    // Task #10 in project #5:
    // Participants who can open the task: assignee 21, sub-task assignee 22, lead 23, qa 24, PM 25
    // Non-viewer project member 30 (NOT in participant_ids)
    // Admin 1 (emp.is_admin / canManageTasks = true)
    // Stale approver candidate 2 (approverResolver returned 2, but accessPolicy.canManageTasks says false)
    const employees = [
      { emp_id: 1, name: 'Admin One', role_name: 'Admin', profile_picture: null },
      { emp_id: 2, name: 'Former Admin', role_name: 'Staff', profile_picture: null },
      { emp_id: 21, name: 'Assignee', role_name: 'Dev', profile_picture: null },
      { emp_id: 22, name: 'SubTask Assignee', role_name: 'Dev', profile_picture: null },
      { emp_id: 23, name: 'Lead', role_name: 'Lead', profile_picture: null },
      { emp_id: 24, name: 'QA Tester', role_name: 'QA', profile_picture: null },
      { emp_id: 25, name: 'Project Manager', role_name: 'PM', profile_picture: null },
      { emp_id: 30, name: 'Other Project Member', role_name: 'Dev', profile_picture: null },
    ];

    const commentRepo: jest.Mocked<TaskCommentRepositoryPort> = {
      listByTaskId: jest.fn(),
      findById: jest.fn(),
      createComment: jest.fn(),
      updateComment: jest.fn(),
      softDeleteComment: jest.fn(),
      toggleReaction: jest.fn(),
      getTaskViewerContext: jest.fn().mockResolvedValue({
        task_id: 10,
        project_id: 5,
        participant_ids: [21, 22, 23, 24, 25],
      }),
      getActiveEmployeesByIds: jest.fn().mockImplementation(async (ids: number[]) => {
        const set = new Set(ids);
        return employees.filter((e) => set.has(e.emp_id));
      }),
      getEmployeeName: jest.fn(),
    };

    const approverResolver: ApproverResolverPort = {
      getAdminApproverIds: jest.fn().mockResolvedValue([1, 2]),
    };

    const accessPolicy: AccessPolicy = {
      canManageOrganization: jest.fn().mockResolvedValue(false),
      canManageCompanies: jest.fn().mockResolvedValue(false),
      canManageTasks: jest.fn().mockImplementation(async (id: number) => id === 1),
    };

    const service = new TaskAudienceService(commentRepo, approverResolver, accessPolicy);
    return { service, employees };
  }

  it('every mentionable person passes the viewable check, using accessPolicy.canManageTasks for admins', async () => {
    const { service, employees } = setup();

    const mentionable = await service.getMentionableEmployees(10);
    const mentionableIds = mentionable.map((m) => m.emp_id).sort((a, b) => a - b);

    expect(mentionableIds).toEqual([1, 21, 22, 23, 24, 25]);
    // Non-viewer project member (30) and stale non-admin (2) must NOT appear
    expect(mentionableIds).not.toContain(30);
    expect(mentionableIds).not.toContain(2);

    // Every mentionable person passes filterViewableEmployeeIds
    const verifiedMentionable = await service.filterViewableEmployeeIds(10, mentionableIds);
    expect(verifiedMentionable.sort((a, b) => a - b)).toEqual(mentionableIds);

    // Passing all employees filters down to the exact same viewable set
    const allFiltered = await service.filterViewableEmployeeIds(
      10,
      employees.map((e) => e.emp_id),
    );
    expect(allFiltered.sort((a, b) => a - b)).toEqual(mentionableIds);
  });
});
