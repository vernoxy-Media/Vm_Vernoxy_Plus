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

describe('Project Epics API (e2e)', () => {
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
  let projectNo: string;
  let otherProjectId: number;
  let sprintId: number;

  let epic1Id: number;
  let epic2Id: number;
  let otherEpicId: number;
  let task1Id: number;
  let task2Id: number;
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
      req.headers['x-forwarded-for'] = `10.97.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_EP_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_EP_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const adminEmail = `ep_admin_${ts}@vernoxy.com`;
    const pmEmail = `ep_pm_${ts}@vernoxy.com`;
    const otherPmEmail = `ep_other_pm_${ts}@vernoxy.com`;
    const memberEmail = `ep_member_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('EP Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('EP PM', pmEmail, staffRole.role_id)).emp_id;
    otherPmEmpId = (await createUser('EP Other PM', otherPmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('EP Member', memberEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    otherPmToken = await loginEmployee(otherPmEmail);
    memberToken = await loginEmployee(memberEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_ep_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    projectNo = `PRJ-EP-${ts.toString().slice(-6)}`;
    const p1 = await prisma.projects.create({
      data: {
        project_no: projectNo,
        project_name: 'Epics Project',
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
        project_no: `PRJ-EP2-${ts.toString().slice(-6)}`,
        project_name: 'Other Project',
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

    await prisma.project_members.create({
      data: { project_id: projectId, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
    });

    const sprintRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        sprint_name: `EP Sprint 1 ${ts}`,
        start_date: '2026-06-01',
        end_date: '2026-06-14',
        sprint_goal: 'Ship epics',
      })
      .expect(201);
    sprintId = sprintRes.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces PM/Admin create/update/delete permissions and generates <project_no>-E1 keys', async () => {
    // Outsider cannot read or create
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${otherPmToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Member attempt' })
      .expect(403);

    // Invalid date range returns 400
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'Bad Dates', start_date: '2026-06-20', due_date: '2026-06-10' })
      .expect(400);

    const e1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Authentication & SSO',
        summary: 'All login and session work',
        color: '#6554C0',
        start_date: '2026-06-01',
        due_date: '2026-06-30',
        owner_emp_id: pmEmpId,
      })
      .expect(201);
    epic1Id = e1.body.epic_id;
    expect(e1.body.epic_key).toBe(`${projectNo}-E1`);
    expect(e1.body.total_issues).toBe(0);

    const e2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Billing Engine',
        color: '#0052CC',
        status_category: 'in_progress',
      })
      .expect(201);
    epic2Id = e2.body.epic_id;
    expect(e2.body.epic_key).toBe(`${projectNo}-E2`);

    const oe = await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProjectId}/epics`)
      .set('Authorization', `Bearer ${otherPmToken}`)
      .send({ name: 'Foreign Epic' })
      .expect(201);
    otherEpicId = oe.body.epic_id;

    // Member can list epics
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect((listRes.body as any[]).map((e) => e.epic_key)).toEqual([`${projectNo}-E1`, `${projectNo}-E2`]);
  });

  it('links tasks to epics, derives parent epic onto sub-tasks, computes rollups, and filters boards', async () => {
    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Member SSO Task',
        priority: 'high',
        allocated_minutes: 60,
        story_points: 5,
        epic_id: epic1Id,
        has_sub_tasks: true,
        assignee_ids: [pmEmpId, memberEmpId],
        lead_employee_id: pmEmpId,
        task_type_id: taskTypeId,
        sprint_id: sprintId,
        sub_tasks: [
          {
            title: 'OAuth callback',
            allocated_minutes: 60,
            story_points: 3,
            assignee_ids: [memberEmpId],
            task_type_id: taskTypeId,
          },
        ],
      })
      .expect(201);
    task1Id = t1.body.task_id;
    subTaskId = t1.body.sub_tasks[0].task_id;
    expect(t1.body.epic_id).toBe(epic1Id);
    expect(t1.body.epic_key).toBe(`${projectNo}-E1`);
    // Sub-task inherits parent epic display metadata
    expect(t1.body.sub_tasks[0].epic_key).toBe(`${projectNo}-E1`);

    // PM-only task (member is NOT assigned to task2)
    const t2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'PM Review Task',
        priority: 'medium',
        allocated_minutes: 30,
        story_points: 3,
        assignee_ids: [pmEmpId],
        task_type_id: taskTypeId,
        sprint_id: sprintId,
      })
      .expect(201);
    task2Id = t2.body.task_id;

    // Cross-project epic rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task2Id}/epic`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ epic_id: otherEpicId })
      .expect(400);

    // Sub-task explicit epic rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${subTaskId}/epic`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ epic_id: epic2Id })
      .expect(400);

    // PM assigns task2 to epic1
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${task2Id}/epic`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ epic_id: epic1Id })
      .expect(200);

    // Rollup counts parent tasks only: task1 (5 SP) + task2 (3 SP) = 8 SP, 2 issues
    const detailPm = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/epics/${epic1Id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(detailPm.body.total_issues).toBe(2);
    expect(detailPm.body.points_total).toBe(8);
    expect(detailPm.body.children.map((c: any) => c.task_id)).toEqual(
      expect.arrayContaining([task1Id, task2Id]),
    );

    // Member only sees task1 in children
    const detailMember = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/epics/${epic1Id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(detailMember.body.children.map((c: any) => c.task_id)).toEqual([task1Id]);

    // Filter board by epic_id
    const board = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/board?epic_id=${epic1Id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const ids = Object.values(board.body.columns).flat().map((c: any) => c.task_id);
    expect(ids).toEqual(expect.arrayContaining([task1Id, task2Id]));
  });

  it('soft-deletes an epic and safely unlinks even completed tasks without deleting them', async () => {
    // Complete task2 first (PM moves task2: assigned -> in_progress -> requested -> completed via adminToken)
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${task2Id}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${task2Id}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${task2Id}/move`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ target_stage: 'completed', note: 'Approved' })
      .expect(200);

    // Deleting epic1 unlinks task1 AND completed task2 without tripping completed-task lock!
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/epics/${epic1Id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);
    expect(delRes.body.unlinked_task_ids).toEqual(expect.arrayContaining([task1Id, task2Id]));

    // Both tasks still exist with epic_id = null and history entry
    const t2Detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${task2Id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(t2Detail.body.epic_id).toBeNull();
    const notes = (t2Detail.body.history as any[]).map((h) => h.note);
    expect(notes).toContain(`Epic removed: ${projectNo}-E1 (epic deleted)`);
  });
});
