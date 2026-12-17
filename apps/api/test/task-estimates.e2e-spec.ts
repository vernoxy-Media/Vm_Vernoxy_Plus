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

describe('Task Estimates API (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let pmToken: string;
  let devToken: string;
  let qaToken: string;
  let outsiderToken: string;

  let adminEmpId: number;
  let pmEmpId: number;
  let devEmpId: number;
  let qaEmpId: number;
  let outsiderEmpId: number;

  let taskTypeId: number;
  let projectId: number;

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
      req.headers['x-forwarded-for'] = `10.95.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_EST_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_EST_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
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

    const adminEmail = `est_admin_${ts}@vernoxy.com`;
    const pmEmail = `est_pm_${ts}@vernoxy.com`;
    const devEmail = `est_dev_${ts}@vernoxy.com`;
    const qaEmail = `est_qa_${ts}@vernoxy.com`;
    const outEmail = `est_out_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('Est Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('Est PM', pmEmail, staffRole.role_id)).emp_id;
    devEmpId = (await createUser('Est Dev', devEmail, staffRole.role_id)).emp_id;
    qaEmpId = (await createUser('Est QA', qaEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('Est Outsider', outEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    devToken = await loginEmployee(devEmail);
    qaToken = await loginEmployee(qaEmail);
    outsiderToken = await loginEmployee(outEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_est_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const proj = await prisma.projects.create({
      data: {
        project_no: `PRJ-EST-${ts}`,
        project_name: 'Estimates Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    projectId = proj.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: devEmpId, role_in_project: 'developer', created_by: adminEmpId },
        { project_id: projectId, employee_id: qaEmpId, role_in_project: 'qa', created_by: adminEmpId },
      ],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('updates Original, Remaining, QA estimates with role checks & history', async () => {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Estimate test task',
        priority: 'medium',
        allocated_minutes: 120,
        assignee_ids: [devEmpId],
        qa_assignee_id: qaEmpId,
        task_type_id: taskTypeId,
      })
      .expect(201);

    const taskId = created.body.task_id;
    expect(created.body.allocated_minutes).toBe(120);
    expect(created.body.remaining_estimate_minutes).toBeNull();
    expect(created.body.effective_remaining_minutes).toBe(120);
    expect(created.body.qa_estimate_minutes).toBeNull();

    // Dev updates Original & Remaining
    const byDev = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/estimates`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ allocated_minutes: 180, remaining_estimate_minutes: 90 })
      .expect(200);
    expect(byDev.body.allocated_minutes).toBe(180);
    expect(byDev.body.remaining_estimate_minutes).toBe(90);
    expect(byDev.body.effective_remaining_minutes).toBe(90);

    // QA assignee updates QA estimate -> 200; tries to edit Original -> 403
    const byQa = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/estimates`)
      .set('Authorization', `Bearer ${qaToken}`)
      .send({ qa_estimate_minutes: 45 })
      .expect(200);
    expect(byQa.body.qa_estimate_minutes).toBe(45);

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/estimates`)
      .set('Authorization', `Bearer ${qaToken}`)
      .send({ allocated_minutes: 240 })
      .expect(403);

    // Outsider cannot view/edit -> 403
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/estimates`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ qa_estimate_minutes: 15 })
      .expect(403);

    const logs = await prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: taskId },
      orderBy: { performed_at: 'asc' },
    });
    const summaries = logs.map((l) => l.summary);
    expect(summaries).toEqual(
      expect.arrayContaining([
        'Original estimate updated from 2h to 3h',
        'Remaining estimate updated from None to 1h 30m',
        'QA estimate updated from None to 45m',
      ]),
    );
  });

  it('keeps parent Original estimate read-only and recalculates sum when sub-task estimate changes', async () => {
    const parentRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Parent with subtasks estimate test',
        priority: 'high',
        allocated_minutes: 180,
        assignee_ids: [devEmpId],
        lead_employee_id: devEmpId,
        has_sub_tasks: true,
        task_type_id: taskTypeId,
        sub_tasks: [
          {
            title: 'Child 1',
            allocated_minutes: 60,
            priority: 'medium',
            assignee_ids: [devEmpId],
            task_type_id: taskTypeId,
          },
          {
            title: 'Child 2',
            allocated_minutes: 120,
            priority: 'medium',
            assignee_ids: [devEmpId],
            task_type_id: taskTypeId,
          },
        ],
      })
      .expect(201);

    const parentId = parentRes.body.task_id;
    const child1Id = parentRes.body.sub_tasks[0].task_id;

    // Parent Original estimate is read-only
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${parentId}/estimates`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ allocated_minutes: 300 })
      .expect(400);

    // Editing sub-task Original estimate updates parent sum in same transaction with history on both
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${child1Id}/estimates`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ allocated_minutes: 150 })
      .expect(200);

    const refreshedParent = await request(app.getHttpServer())
      .get(`/api/v1/my-tasks/${parentId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(refreshedParent.body.allocated_minutes).toBe(270);

    const parentLogs = await prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: parentId },
    });
    expect(parentLogs.some((l) => l.summary.includes('Original estimate updated from 3h to 4h 30m'))).toBe(true);

    const childLogs = await prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: child1Id },
    });
    expect(childLogs.some((l) => l.summary.includes('Original estimate updated from 1h to 2h 30m'))).toBe(true);
  });

  it('locks estimate edits on completed tasks', async () => {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Task to complete before estimate edit',
        priority: 'medium',
        allocated_minutes: 60,
        assignee_ids: [devEmpId],
        task_type_id: taskTypeId,
      })
      .expect(201);
    const taskId = created.body.task_id;

    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskId}/work-session`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ action: 'start' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskId}/work-session`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ action: 'finish' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'completed', note: 'Done' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/estimates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ allocated_minutes: 120 })
      .expect(409);
  });
});
