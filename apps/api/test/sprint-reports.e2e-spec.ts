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

describe('Sprint Reports & Velocity API (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let pmToken: string;
  let memberToken: string;
  let outsiderToken: string;

  let adminEmpId: number;
  let pmEmpId: number;
  let memberEmpId: number;
  let outsiderEmpId: number;

  let taskTypeId: number;
  let projectId: number;
  let sprint1Id: number;
  let sprint2Id: number;

  let t1Id: number;
  let t1SubId: number;
  let t2Id: number;
  let tRemoveId: number;
  let tMidId: number;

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
      req.headers['x-forwarded-for'] = `10.99.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
    let dep = await prisma.departments.findFirst({ where: { name: 'Engineering_E2E', deleted_at: null } });
    if (!dep) dep = await prisma.departments.create({ data: { name: 'Engineering_E2E', is_active: true } });

    let adminRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null } });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: `Admin_SR_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null } });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_SR_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9199${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const adminEmail = `sr_admin_${ts}@vernoxy.com`;
    const pmEmail = `sr_pm_${ts}@vernoxy.com`;
    const memberEmail = `sr_member_${ts}@vernoxy.com`;
    const outsiderEmail = `sr_outsider_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('SR Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('SR PM', pmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('SR Member', memberEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('SR Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_sr_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-SR-${ts.toString().slice(-6)}`,
        project_name: 'Sprint Reports Project',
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

    // Ensure a test holiday exists inside 2026-08-03 .. 2026-08-07 (Wed 2026-08-05)
    let holiday = await prisma.company_holidays.findFirst({
      where: { holiday_date: new Date('2026-08-05'), deleted_at: null },
    });
    if (!holiday) {
      holiday = await prisma.company_holidays.create({
        data: {
          holiday_date: new Date('2026-08-05'),
          name: `Sprint Test Holiday ${ts}`,
          type: 'Public Holiday',
          year: 2026,
          is_optional: false,
          created_by: adminEmpId,
        },
      });
    }

    const sp1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `SR Sprint 1 ${ts}`, start_date: '2026-08-03', end_date: '2026-08-09' })
      .expect(201);
    sprint1Id = sp1.body.sprint_id;

    const sp2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `SR Sprint 2 ${ts}`, start_date: '2026-08-10', end_date: '2026-08-16' })
      .expect(201);
    sprint2Id = sp2.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  const createSprintTask = async (title: string, sp: number, sprintId: number | null, withSub = false) => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title,
        priority: 'medium',
        allocated_minutes: 60,
        story_points: sp,
        assignee_ids: withSub ? [pmEmpId, memberEmpId] : [pmEmpId],
        lead_employee_id: withSub ? pmEmpId : undefined,
        task_type_id: taskTypeId,
        sprint_id: sprintId ?? undefined,
        has_sub_tasks: withSub,
        sub_tasks: withSub
          ? [{ title: `${title} Sub`, allocated_minutes: 60, story_points: 88, assignee_ids: [memberEmpId], task_type_id: taskTypeId }]
          : undefined,
      })
      .expect(201);
    return res.body;
  };

  it('enforces permissions, starts sprint with baseline snapshot, and rejects concurrent active sprints', async () => {
    const t1Body = await createSprintTask('Initial Done Story', 5, sprint1Id, true);
    t1Id = t1Body.task_id;
    t1SubId = t1Body.sub_tasks[0].task_id;
    t2Id = (await createSprintTask('Initial Carryover', 3, sprint1Id)).task_id;
    tRemoveId = (await createSprintTask('Initial Removed', 4, sprint1Id)).task_id;

    // Planned sprint before starting returns honesty fallback
    const plannedReport = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/sprint/${sprint1Id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(plannedReport.body.has_historical_events).toBe(false);
    expect(plannedReport.body.burndown).toEqual([]);

    // Non-PM member cannot start sprint; outsider cannot read reports
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${sprint1Id}/start`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/sprint/${sprint1Id}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // PM starts sprint1 updating its goal cleanly
    const startRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${sprint1Id}/start`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_goal: 'Deliver core telemetry' })
      .expect(200);
    expect(startRes.body.status).toBe('active');
    expect(startRes.body.started_at).toBeTruthy();
    expect(startRes.body.sprint_goal).toBe('Deliver core telemetry');

    // Starting sprint2 while sprint1 is active is rejected
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${sprint2Id}/start`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({})
      .expect(400);
  });

  it('tracks scope additions, removals, completions, holidays/weekends shading, and builds velocity across sprints', async () => {
    // Mid-sprint addition (counts parent only)
    tMidId = (await createSprintTask('Mid-sprint Urgent Bug', 2, sprint1Id)).task_id;

    // Complete t1 via its sub-task auto-completing the parent (sub-task 88 SP ignored in scope events & rollups)
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${t1SubId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${t1SubId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${t1SubId}/move`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ target_stage: 'completed', note: 'Approved' })
      .expect(200);

    // Move tRemoveId back to backlog mid-sprint
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: tRemoveId, sprint_id: null })
      .expect(200);

    // Update story points of t2Id (3 -> 5)
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${t2Id}/story-points`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ story_points: 5 })
      .expect(200);

    // Complete sprint1
    const compRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${sprint1Id}/complete`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ move_to_sprint_id: null })
      .expect(200);
    expect(compRes.body.sprint.status).toBe('completed');
    expect(compRes.body.sprint.completed_at).toBeTruthy();

    // Fetch report as regular member (identical read-only sprint report)
    const repMember = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/sprint/${sprint1Id}?metric=points`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const repPm = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/sprint/${sprint1Id}?metric=points`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(repMember.body).toEqual(repPm.body);

    expect(repPm.body.has_historical_events).toBe(true);
    // Initial committed parents: t1(5) + t2(3) + tRemove(4) = 12 (sub-task 88 SP ignored!)
    expect(repPm.body.summary.committed_points).toBe(12);
    expect(repPm.body.summary.completed_points).toBe(5);
    expect(repPm.body.summary.not_completed_points).toBe(7);
    expect(repPm.body.summary.removed_points).toBe(4);
    expect(repPm.body.summary.added_points).toBe(2);

    expect(repPm.body.buckets.completed.map((i: any) => i.task_id)).toEqual([t1Id]);
    expect(repPm.body.buckets.not_completed.map((i: any) => i.task_id)).toEqual(
      expect.arrayContaining([t2Id, tMidId]),
    );
    expect(repPm.body.buckets.not_completed.find((i: any) => i.task_id === tMidId)?.added_after_start).toBe(true);
    expect(repPm.body.buckets.not_completed.find((i: any) => i.task_id === t2Id)?.added_after_start).toBe(false);
    expect(repPm.body.buckets.removed.map((i: any) => i.task_id)).toEqual([tRemoveId]);

    // Holidays & weekends shaded in Burndown
    const holPoint = repPm.body.burndown.find((b: any) => b.date === '2026-08-05');
    expect(holPoint?.is_non_working).toBe(true);
    expect(holPoint?.non_working_reason).toBeTruthy();
    const satPoint = repPm.body.burndown.find((b: any) => b.date === '2026-08-08');
    expect(satPoint?.is_non_working).toBe(true);
    expect(satPoint?.non_working_reason).toBe('Saturday');

    // Issue-count metric check
    const countRep = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/sprint/${sprint1Id}?metric=count`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(countRep.body.metric).toBe('count');
    expect(countRep.body.burndown[0].ideal_remaining).toBe(3);

    // Velocity endpoint accessible to member and returns completed sprint1
    const velRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/reports/velocity`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(velRes.body.sprints).toHaveLength(1);
    expect(velRes.body.sprints[0].committed_points).toBe(12);
    expect(velRes.body.sprints[0].completed_points).toBe(5);
    expect(velRes.body.average_velocity_points).toBe(5);
  });
});
