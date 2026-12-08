import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
const request = require('supertest');
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';

import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { AUTH_TOKENS } from '../src/modules/auth/application/ports/tokens';
import { InMemoryMailAdapter } from '../src/modules/auth/infrastructure/mail/in-memory-mail.adapter';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

describe('Story Points API (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let pmToken: string;
  let otherPmToken: string;
  let memberToken: string;

  let adminEmpId: number;
  let pmEmpId: number;
  let otherPmEmpId: number;
  let memberEmpId: number;

  let taskTypeId: number;
  let projectId: number;
  let otherProjectId: number;
  let sprintId: number;

  let parentTaskId: number;
  let childTaskId: number;

  async function loginEmployee(email: string): Promise<string> {
    mailAdapter.clear();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    if (res.body.access_token) return res.body.access_token;
    const otp = mailAdapter.getLatestEmailFor(email)?.code || res.body.otp_code;
    const verify = await request(app.getHttpServer())
      .post('/api/v1/auth/login/verify')
      .send({ challenge_id: res.body.challenge_id, code: otp })
      .expect(200);
    return verify.body.access_token;
  }

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);

    mailAdapter = new InMemoryMailAdapter();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AUTH_TOKENS.MailPort)
      .useValue(mailAdapter)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['\\.well-known/(.*)'] });
    app.getHttpAdapter().getInstance().set('trust proxy', true);

    let ipCounter = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.94.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
      next();
    });

    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());

    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    const passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const ts = Date.now();
    let dep = await prisma.departments.findFirst({
      where: { name: 'Engineering_E2E', deleted_at: null },
    });
    if (!dep) {
      dep = await prisma.departments.create({
        data: { name: 'Engineering_E2E', is_active: true },
      });
    }

    let adminRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null },
    });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: `Admin_SP_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_SP_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9194${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep!.dep_id,
          role_id: roleId,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({
        data: { emp_id: emp.emp_id, password_hash: passwordHash },
      });
      return emp;
    };

    const adminEmail = `sp_admin_${ts}@vernoxy.com`;
    const pmEmail = `sp_pm_${ts}@vernoxy.com`;
    const otherPmEmail = `sp_other_pm_${ts}@vernoxy.com`;
    const memberEmail = `sp_member_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('SP Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('SP PM', pmEmail, staffRole.role_id)).emp_id;
    otherPmEmpId = (await createUser('SP Other PM', otherPmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('SP Member', memberEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    otherPmToken = await loginEmployee(otherPmEmail);
    memberToken = await loginEmployee(memberEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_sp_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-SP1-${ts}`,
        project_name: 'Story Points Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    projectId = p1.project_id;

    const p2 = await prisma.projects.create({
      data: {
        project_no: `PRJ-SP2-${ts}`,
        project_name: 'Other PM Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: otherPmEmpId,
        created_by: adminEmpId,
      },
    });
    otherProjectId = p2.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
        { project_id: otherProjectId, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
      ],
    });

    const sprintRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        sprint_name: `SP Sprint 1 ${ts}`,
        start_date: '2026-06-01',
        end_date: '2026-06-14',
        sprint_goal: 'Ship story points',
      })
      .expect(201);
    sprintId = sprintRes.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('defaults story_points to null and validates bounds/precision on create and update', async () => {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Task without points',
        priority: 'medium',
        allocated_minutes: 60,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
        sprint_id: sprintId,
      })
      .expect(201);
    parentTaskId = created.body.task_id;
    expect(created.body.story_points).toBeNull();

    // Invalid inputs return 400
    for (const invalid of [-1, 1000, 1.25]) {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          title: 'Invalid points task',
          priority: 'medium',
          allocated_minutes: 60,
          story_points: invalid,
          assignee_ids: [memberEmpId],
          task_type_id: taskTypeId,
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/v1/admin/tasks/${parentTaskId}`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ story_points: invalid })
        .expect(400);
    }

    // Allows 0 and 1-decimal sub-task points
    const parentWithSub = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Task with sub-task points',
        priority: 'high',
        allocated_minutes: 120,
        story_points: 5.5,
        assignee_ids: [memberEmpId],
        lead_employee_id: memberEmpId,
        has_sub_tasks: true,
        task_type_id: taskTypeId,
        sprint_id: sprintId,
        sub_tasks: [
          {
            title: 'Sub-task A',
            allocated_minutes: 120,
            story_points: 13,
            priority: 'medium',
            assignee_ids: [memberEmpId],
            task_type_id: taskTypeId,
          },
        ],
      })
      .expect(201);
    expect(parentWithSub.body.story_points).toBe(5.5);
    childTaskId = parentWithSub.body.sub_tasks[0].task_id;
    expect(parentWithSub.body.sub_tasks[0].story_points).toBe(13);
  });

  it('enforces existing task-edit permissions (403 for member and other PM, 200 for own PM & admin)', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ story_points: 5 })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${otherPmToken}`)
      .send({ story_points: 5 })
      .expect(403);

    const pmRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: 3 })
      .expect(200);
    expect(pmRes.body.story_points).toBe(3);

    const adminRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ story_points: 5 })
      .expect(200);
    expect(adminRes.body.story_points).toBe(5);
  });

  it('writes Story points history entries and creates zero notifications', async () => {
    const beforeNotifs = await prisma.notifications.count({
      where: { entity_id: parentTaskId },
    });

    // Clear back to null: 5 -> None
    const cleared = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: null })
      .expect(200);
    expect(cleared.body.story_points).toBeNull();

    // Update sub-task too: 13 -> 0
    const subUpdated = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${childTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: 0 })
      .expect(200);
    expect(subUpdated.body.story_points).toBe(0);

    // Restore parentTaskId to 3 so sprint summary picks it up as To Do = 3
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: 3 })
      .expect(200);

    const afterNotifs = await prisma.notifications.count({
      where: { entity_id: parentTaskId },
    });
    expect(afterNotifs).toBe(beforeNotifs);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const notes: string[] = (detail.body.history ?? []).map((h: any) => h.note);
    expect(notes).toContain('Story points: None → 3');
    expect(notes).toContain('Story points: 3 → 5');
    expect(notes).toContain('Story points: 5 → None');
  });

  it('computes sprint totals and backlog summary from parent tasks only', async () => {
    // Move parentWithSub (5.5 SP, wait - its child currently has 0 SP; add another 8 SP sub-task & move P2 to in_progress & complete P3)
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${childTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: 21 })
      .expect(200);

    // Move parentWithSub? Let's find parentTaskId (3 SP, assigned) and parentWithSub -> create in_progress parent (5.5 SP) & completed parent (2 SP)
    // Wait: update parentTaskId child doesn't exist; create a dedicated in_progress sprint parent and completed sprint parent cleanly
    const inProgRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Sprint In Progress Parent',
        priority: 'medium',
        allocated_minutes: 60,
        story_points: 5.5,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
        sprint_id: sprintId,
      })
      .expect(201);
    const inProgId = inProgRes.body.task_id;

    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${inProgId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);

    const doneRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Sprint Done Parent',
        priority: 'medium',
        allocated_minutes: 60,
        story_points: 2,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
        sprint_id: sprintId,
      })
      .expect(201);
    const doneId = doneRes.body.task_id;

    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${doneId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${doneId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${doneId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'completed' })
      .expect(200);

    // Backlog parent (8 SP, assigned) with sub-task (13 SP) + backlog in_progress (1 SP)
    const backlogParent1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Backlog ToDo Parent',
        priority: 'medium',
        allocated_minutes: 90,
        story_points: 8,
        assignee_ids: [memberEmpId],
        lead_employee_id: memberEmpId,
        has_sub_tasks: true,
        task_type_id: taskTypeId,
        sub_tasks: [
          {
            title: 'Backlog Subtask Ignored',
            allocated_minutes: 90,
            story_points: 13,
            priority: 'low',
            assignee_ids: [memberEmpId],
            task_type_id: taskTypeId,
          },
        ],
      })
      .expect(201);
    expect(backlogParent1.body.sprint_id ?? null).toBeNull();

    const backlogParent2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Backlog InProg Parent',
        priority: 'medium',
        allocated_minutes: 45,
        story_points: 1,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${backlogParent2.body.task_id}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);

    // In sprint1:
    // - parentTaskId: 3 (assigned -> todo)
    // - parentWithSub: 5.5 (assigned -> todo) + childTaskId: 21 (sub-task, ignored!)
    // - inProgId: 5.5 (in_progress)
    // - doneId: 2 (completed -> done)
    // => todo = 8.5, in_progress = 5.5, done = 2, total = 16
    const sprintsRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const spSprint = sprintsRes.body.find((s: any) => s.sprint_id === sprintId);
    expect(spSprint).toBeDefined();
    expect(spSprint.points_todo).toBe(8.5);
    expect(spSprint.points_in_progress).toBe(5.5);
    expect(spSprint.points_done).toBe(2);
    expect(spSprint.points_total).toBe(16);

    // Backlog summary: 8 (todo) + 1 (in_progress) + 0 (done) = 9 (13 SP sub-task ignored!)
    const backlogRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/backlog/summary`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(backlogRes.body).toMatchObject({
      total_tasks_count: 2,
      points_todo: 8,
      points_in_progress: 1,
      points_done: 0,
      points_total: 9,
    });
  });

  it('lets the team on the issue estimate via PATCH /tasks/:id/story-points (Jira-style)', async () => {
    // A fresh backlog task, so the sprint totals above stay untouched
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Team estimate task',
        priority: 'medium',
        allocated_minutes: 60,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
      })
      .expect(201);
    const taskId: number = created.body.task_id;

    // The assignee (a plain project member, not PM) can now estimate their own task
    const byAssignee = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/story-points`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ story_points: 8 })
      .expect(200);
    expect(byAssignee.body.story_points).toBe(8);

    // ...and clear it again
    const cleared = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/story-points`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ story_points: null })
      .expect(200);
    expect(cleared.body.story_points).toBeNull();

    // Someone who is not on the task (PM of another project) cannot
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/story-points`)
      .set('Authorization', `Bearer ${otherPmToken}`)
      .send({ story_points: 3 })
      .expect(403);

    // Validation still applies
    for (const invalid of [-1, 1000, 1.25, 'abc']) {
      await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${taskId}/story-points`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ story_points: invalid })
        .expect(400);
    }

    // History records the member's changes; the task-edit endpoint is still PM/Admin only
    const history = await prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: taskId },
      orderBy: { performed_at: 'asc' },
    });
    const notes = history.map((h) => h.summary);
    expect(notes).toEqual(expect.arrayContaining(['Story points: None → 8', 'Story points: 8 → None']));

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ story_points: 5 })
      .expect(403);
  });
});
