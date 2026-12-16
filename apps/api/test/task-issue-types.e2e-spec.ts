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

describe('Issue Types API (e2e)', () => {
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
  let storyTypeId: number;
  let bugTypeId: number;
  let taskIssueTypeId: number;
  let projectId: number;
  let sprintId: number;

  let defaultTaskId: number;
  let storyTaskId: number;
  let subTaskId: number;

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
      req.headers['x-forwarded-for'] = `10.96.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_IT_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_IT_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const adminEmail = `it_admin_${ts}@vernoxy.com`;
    const pmEmail = `it_pm_${ts}@vernoxy.com`;
    const otherPmEmail = `it_other_pm_${ts}@vernoxy.com`;
    const memberEmail = `it_member_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('IT Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('IT PM', pmEmail, staffRole.role_id)).emp_id;
    otherPmEmpId = (await createUser('IT Other PM', otherPmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('IT Member', memberEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    otherPmToken = await loginEmployee(otherPmEmail);
    memberToken = await loginEmployee(memberEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_it_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-IT1-${ts}`,
        project_name: 'Issue Types Project',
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

    await prisma.project_members.create({
      data: { project_id: projectId, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
    });

    const sprintRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        sprint_name: `IT Sprint 1 ${ts}`,
        start_date: '2026-06-01',
        end_date: '2026-06-14',
        sprint_goal: 'Issue types',
      })
      .expect(201);
    sprintId = sprintRes.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists active issue_type lookup options (Story, Task, Bug)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/lookups/options?type=issue_type')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    const codes = (res.body as any[]).map((o) => o.code);
    expect(codes).toEqual(expect.arrayContaining(['story', 'task', 'bug']));
    storyTypeId = res.body.find((o: any) => o.code === 'story').id;
    taskIssueTypeId = res.body.find((o: any) => o.code === 'task').id;
    bugTypeId = res.body.find((o: any) => o.code === 'bug').id;
  });

  it('derives Task when issue_type_id is omitted and Sub-task for child tasks', async () => {
    const createdDefault = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Default task type issue',
        priority: 'medium',
        allocated_minutes: 60,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
        sprint_id: sprintId,
      })
      .expect(201);

    defaultTaskId = createdDefault.body.task_id;
    expect(createdDefault.body.issue_type_id).toBeNull();
    expect(createdDefault.body.issue_type_code).toBe('task');
    expect(createdDefault.body.issue_type_label).toBe('Task');

    const createdStory = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'User login story',
        priority: 'high',
        allocated_minutes: 60,
        issue_type_id: storyTypeId,
        has_sub_tasks: true,
        assignee_ids: [pmEmpId, memberEmpId],
        lead_employee_id: pmEmpId,
        task_type_id: taskTypeId,
        sprint_id: sprintId,
        sub_tasks: [
          {
            title: 'Implement auth endpoint',
            allocated_minutes: 60,
            assignee_ids: [memberEmpId],
            task_type_id: taskTypeId,
          },
        ],
      })
      .expect(201);

    storyTaskId = createdStory.body.task_id;
    expect(createdStory.body.issue_type_id).toBe(storyTypeId);
    expect(createdStory.body.issue_type_code).toBe('story');
    expect(createdStory.body.issue_type_label).toBe('Story');

    expect(createdStory.body.sub_tasks).toHaveLength(1);
    subTaskId = createdStory.body.sub_tasks[0].task_id;
    expect(createdStory.body.sub_tasks[0].issue_type_id).toBeNull();
    expect(createdStory.body.sub_tasks[0].issue_type_code).toBe('subtask');
    expect(createdStory.body.sub_tasks[0].issue_type_label).toBe('Sub-task');
  });

  it('rejects invalid issue_type_id (including non-issue_type lookup IDs) and sub-task mutations', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Bad issue type lookup',
        priority: 'medium',
        allocated_minutes: 30,
        issue_type_id: taskTypeId,
        assignee_ids: [memberEmpId],
        task_type_id: taskTypeId,
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${subTaskId}/issue-type`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ issue_type_id: bugTypeId })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${subTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ issue_type_id: bugTypeId })
      .expect(400);
  });

  it('updates issue type inline with permission checks and logs history', async () => {
    // Non-member outsider (otherPm) cannot change issue type
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${storyTaskId}/issue-type`)
      .set('Authorization', `Bearer ${otherPmToken}`)
      .send({ issue_type_id: bugTypeId })
      .expect(403);

    // PM / Lead updates Story -> Bug
    const patched = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${storyTaskId}/issue-type`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ issue_type_id: bugTypeId })
      .expect(200);

    expect(patched.body.issue_type_id).toBe(bugTypeId);
    expect(patched.body.issue_type_code).toBe('bug');
    expect(patched.body.issue_type_label).toBe('Bug');

    // Member assignee (on defaultTaskId) can update default Task -> Story -> null (Task)
    const memberPatched = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${defaultTaskId}/issue-type`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ issue_type_id: storyTypeId })
      .expect(200);
    expect(memberPatched.body.issue_type_code).toBe('story');

    const cleared = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${defaultTaskId}/issue-type`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ issue_type_id: null })
      .expect(200);
    expect(cleared.body.issue_type_id).toBeNull();
    expect(cleared.body.issue_type_code).toBe('task');

    // Check history on storyTaskId
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${storyTaskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const notes = (detail.body.history as any[]).map((h) => h.note);
    expect(notes).toContain('Issue type: Story → Bug');
  });

  it('exposes issue_type fields and filtering on board and project sprint endpoints', async () => {
    // Project tasks list
    const projTasks = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const byId = new Map<number, any>((projTasks.body as any[]).map((t) => [t.task_id, t]));
    expect(byId.get(defaultTaskId)?.issue_type_code).toBe('task');
    expect(byId.get(storyTaskId)?.issue_type_code).toBe('bug');
    expect(byId.get(subTaskId)?.issue_type_code).toBe('subtask');

    // Filter board by issue_type=bug
    const bugBoard = await request(app.getHttpServer())
      .get('/api/v1/admin/tasks/board?issue_type=bug')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const bugIds = Object.values(bugBoard.body.columns)
      .flat()
      .map((c: any) => c.task_id);
    expect(bugIds).toContain(storyTaskId);
    expect(bugIds).not.toContain(defaultTaskId);

    // Filter board by issue_type_id=taskIssueTypeId matches tasks with NULL issue_type_id
    const taskBoard = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/board?issue_type_id=${taskIssueTypeId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const taskIds = Object.values(taskBoard.body.columns)
      .flat()
      .map((c: any) => c.task_id);
    expect(taskIds).toContain(defaultTaskId);
    expect(taskIds).not.toContain(storyTaskId);
  });

  it('locks issue type changes once the task is completed', async () => {
    // Move defaultTaskId assigned -> in_progress -> requested -> completed
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${defaultTaskId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${defaultTaskId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${defaultTaskId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'completed', note: 'Approved' })
      .expect(200);

    const lockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${defaultTaskId}/issue-type`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ issue_type_id: bugTypeId });
    expect([400, 409, 423]).toContain(lockedRes.status);
  });
});
