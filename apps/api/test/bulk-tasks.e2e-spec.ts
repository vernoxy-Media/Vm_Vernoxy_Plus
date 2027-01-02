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

describe('Bulk Tasks Edit API (e2e)', () => {
  jest.setTimeout(180000);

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
  let bugIssueTypeId: number;
  let projectId: number;
  let sprintId: number;
  let epicId: number;
  let labelId: number;

  let t1Id: number;
  let t2Id: number;
  let tLockedId: number;
  let tPmOnlyId: number;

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
      req.headers['x-forwarded-for'] = `10.100.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_BK_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null } });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_BK_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9195${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const adminEmail = `bk_admin_${ts}@vernoxy.com`;
    const pmEmail = `bk_pm_${ts}@vernoxy.com`;
    const memberEmail = `bk_member_${ts}@vernoxy.com`;
    const outsiderEmail = `bk_outsider_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('BK Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('BK PM', pmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('BK Member', memberEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('BK Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_bk_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const bugType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'issue_type', code: 'bug', is_active: true, deleted_at: null },
    });
    bugIssueTypeId = bugType!.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-BK-${ts.toString().slice(-6)}`,
        project_name: 'Bulk Project',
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

    const spRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `BK Sprint ${ts}`, start_date: '2026-09-01', end_date: '2026-09-14', status: 'active' })
      .expect(201);
    sprintId = spRes.body.sprint_id;

    const epRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/epics`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'Bulk Epic' })
      .expect(201);
    epicId = epRes.body.epic_id;

    const lblRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/labels`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: `bk-lbl-${ts}`, color: '#0052CC' })
      .expect(201);
    labelId = lblRes.body.label_id;

    const makeTask = async (title: string, assigneeId: number) => {
      const r = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          title,
          priority: 'medium',
          allocated_minutes: 60,
          assignee_ids: [assigneeId],
          task_type_id: taskTypeId,
        })
        .expect(201);
      return r.body.task_id as number;
    };

    t1Id = await makeTask('Bulk T1', memberEmpId);
    t2Id = await makeTask('Bulk T2', memberEmpId);
    tLockedId = await makeTask('Bulk Locked', pmEmpId);
    tPmOnlyId = await makeTask('Bulk PM Only', pmEmpId);

    // Complete tLockedId
    await request(app.getHttpServer()).post(`/api/v1/admin/tasks/${tLockedId}/move`).set('Authorization', `Bearer ${pmToken}`).send({ target_stage: 'in_progress' }).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/admin/tasks/${tLockedId}/move`).set('Authorization', `Bearer ${pmToken}`).send({ target_stage: 'requested' }).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/admin/tasks/${tLockedId}/move`).set('Authorization', `Bearer ${adminToken}`).send({ target_stage: 'completed', note: 'Done' }).expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects >200 task_ids and enforces per-item visibility/permissions in preview and execute', async () => {
    // Reject >200 task_ids
    await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ task_ids: Array.from({ length: 201 }, (_, i) => i + 1), updates: { priority: 'high' } })
      .expect(400);

    // Outsider cannot see any tasks
    const outPrev = await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk/preview')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ task_ids: [t1Id, tPmOnlyId], updates: { story_points: 5 } })
      .expect(200);
    expect(outPrev.body.updated_count).toBe(0);
    expect(outPrev.body.skipped_count).toBe(2);

    // Member previews updating collaboration fields across t1Id (assigned), tPmOnlyId (PM only), tLockedId (completed)
    const memPrev = await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk/preview')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        task_ids: [t1Id, tPmOnlyId, tLockedId],
        updates: { story_points: 8, issue_type_id: bugIssueTypeId },
      })
      .expect(200);
    expect(memPrev.body.updated_count).toBe(1);
    expect(memPrev.body.skipped_count).toBe(2);
    expect(memPrev.body.results.find((r: any) => r.task_id === t1Id)?.status).toBe('will_update');
    expect(memPrev.body.results.find((r: any) => r.task_id === tPmOnlyId)?.status).toBe('will_skip');
    expect(memPrev.body.results.find((r: any) => r.task_id === tLockedId)?.status).toBe('will_skip');
  });

  it('applies partial bulk updates (sprint, epic, labels, priority, story_points, stage) and bulk soft-delete cleanly', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        task_ids: [t1Id, t2Id, tLockedId],
        updates: {
          priority: 'high',
          sprint_id: sprintId,
          epic_id: epicId,
          add_label_ids: [labelId],
          story_points: 5,
        },
      })
      .expect(200);

    expect(res.body.total).toBe(3);
    expect(res.body.updated_count).toBe(2);
    expect(res.body.skipped_count).toBe(1);
    expect(res.body.results.find((r: any) => r.task_id === tLockedId)?.status).toBe('skipped');

    // Member bulk-moves assigned t1Id & t2Id to in_progress while skipping locked tLockedId
    const stageRes = await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        task_ids: [t1Id, t2Id, tLockedId],
        updates: { stage: 'in_progress' },
      })
      .expect(200);
    expect(stageRes.body.updated_count).toBe(2);
    expect(stageRes.body.skipped_count).toBe(1);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${t1Id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(detail.body.priority).toBe('high');
    expect(detail.body.sprint_id).toBe(sprintId);
    expect(detail.body.epic_id).toBe(epicId);
    expect(detail.body.story_points).toBe(5);
    expect(detail.body.stage).toBe('in_progress');
    expect((detail.body.labels || []).some((l: any) => l.label_id === labelId)).toBe(true);

    // Bulk delete t2Id (PM allowed), tLockedId (skipped)
    const delRes = await request(app.getHttpServer())
      .post('/api/v1/tasks/bulk')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_ids: [t2Id, tLockedId], action: 'delete' })
      .expect(200);
    expect(delRes.body.updated_count).toBe(1);
    expect(delRes.body.skipped_count).toBe(1);
    const t2Row = await prisma.tasks.findUnique({ where: { task_id: t2Id } });
    expect(t2Row?.deleted_at).toBeTruthy();
  });
});
