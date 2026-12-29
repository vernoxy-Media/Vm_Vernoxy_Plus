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

describe('Jira-style Quick Tasks, Reporter Approval & Reopen (e2e)', () => {
  jest.setTimeout(90000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let pmToken: string;
  let repToken: string;
  let devToken: string;
  let outsiderToken: string;

  let adminEmpId: number;
  let pmEmpId: number;
  let repEmpId: number;
  let devEmpId: number;
  let outsiderEmpId: number;

  let taskTypeId: number;
  let taskIssueTypeId: number;
  let projectId: number;
  let hiddenProjectId: number;
  let activeSprintId: number;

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
      req.headers['x-forwarded-for'] = `10.101.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_QR_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }
    let staffRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null } });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_QR_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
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

    const adminEmail = `qr_admin_${ts}@vernoxy.com`;
    const pmEmail = `qr_pm_${ts}@vernoxy.com`;
    const repEmail = `qr_rep_${ts}@vernoxy.com`;
    const devEmail = `qr_dev_${ts}@vernoxy.com`;
    const outsiderEmail = `qr_out_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('QR Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('QR PM', pmEmail, staffRole.role_id)).emp_id;
    repEmpId = (await createUser('QR Reporter', repEmail, staffRole.role_id)).emp_id;
    devEmpId = (await createUser('QR Dev', devEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('QR Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    repToken = await loginEmployee(repEmail);
    devToken = await loginEmployee(devEmail);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_qr_${ts}`, label: 'E2E Work', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const taskIt = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'issue_type', code: 'task', is_active: true, deleted_at: null },
    });
    taskIssueTypeId = taskIt!.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-QR-${ts.toString().slice(-6)}`,
        project_name: 'Quick Reopen Project',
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

    const pHidden = await prisma.projects.create({
      data: {
        project_no: `PRJ-HID-${ts.toString().slice(-5)}`,
        project_name: 'Hidden Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: outsiderEmpId,
        created_by: adminEmpId,
      },
    });
    hiddenProjectId = pHidden.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: repEmpId, role_in_project: 'qa', created_by: adminEmpId },
        { project_id: projectId, employee_id: devEmpId, role_in_project: 'developer', created_by: adminEmpId },
      ],
    });

    const spRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `QR Sprint ${ts}`, start_date: '2026-09-01', end_date: '2026-09-14', status: 'active' })
      .expect(201);
    activeSprintId = spRes.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists accessible projects, creates quick & inline tasks with optional estimate, converts quick task, enforces reporter approval rules, and reopens Done tasks + parents', async () => {
    // 1. Accessible projects excludes hiddenProjectId for repEmpId
    const projRes = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/projects')
      .set('Authorization', `Bearer ${repToken}`)
      .expect(200);
    expect(projRes.body.some((p: any) => p.project_id === projectId)).toBe(true);
    expect(projRes.body.some((p: any) => p.project_id === hiddenProjectId)).toBe(false);

    // 2. Reject invisible project on quick-task
    await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ title: 'Denied proj task', project_id: hiddenProjectId })
      .expect(403);

    // 3. Reject assigning outside the chosen project
    await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ title: 'Outsider task', project_id: projectId, assignee_ids: [outsiderEmpId] })
      .expect(400);

    // 4. Create personal quick task with NULL allocated_minutes & task_type_id -> creator can self-approve
    const personalRes = await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ title: 'Personal Quick Zero Estimate', issue_type_id: taskIssueTypeId })
      .expect(201);
    expect(personalRes.body.allocated_minutes).toBeNull();
    expect(personalRes.body.task_type_id).toBeNull();
    expect(personalRes.body.source).toBe('quick');

    // Convert another personal quick task -> project
    const convSrcRes = await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({
        title: 'Convertible Personal Quick',
        allocated_minutes: 60,
        has_sub_tasks: true,
        sub_tasks: [{ title: 'Convertible sub', allocated_minutes: 60, assignee_ids: [] }],
      })
      .expect(201);
    const oldCode = convSrcRes.body.task_code;
    const subBefore = await prisma.tasks.findFirstOrThrow({ where: { parent_task_id: convSrcRes.body.task_id } });
    // Time worked before the task was linked must count in the project afterwards.
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${subBefore.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${subBefore.task_id}/work-logs`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ duration_minutes: 45, category: 'development' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${convSrcRes.body.task_id}/convert`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ project_id: projectId })
      .expect(403);

    const convertedRes = await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${convSrcRes.body.task_id}/convert`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ project_id: projectId, sprint_id: activeSprintId, issue_type_id: taskIssueTypeId })
      .expect(200);
    expect(convertedRes.body.source).toBe('project');
    expect(convertedRes.body.project_id).toBe(projectId);
    expect(convertedRes.body.sprint_id).toBe(activeSprintId);

    // It takes the project's own issue key, its sub-task goes along, and the old code still finds it
    const project = await prisma.projects.findUniqueOrThrow({ where: { project_id: projectId } });
    expect(convertedRes.body.task_code).toMatch(new RegExp(`^${project.project_key}-\\d+$`));
    const subAfter = await prisma.tasks.findUniqueOrThrow({ where: { task_id: subBefore.task_id } });
    expect(subAfter.project_id).toBe(projectId);
    expect(subAfter.sprint_id).toBe(activeSprintId);
    expect(subAfter.task_code).toMatch(new RegExp(`^${project.project_key}-\\d+$`));
    expect(subAfter.actual_minutes).toBe(45);
    const history = await prisma.task_key_history.findFirstOrThrow({ where: { task_id: convSrcRes.body.task_id } });
    expect(history).toMatchObject({ old_task_code: oldCode, new_task_code: convertedRes.body.task_code, new_project_id: projectId });
    const projectMinutes: Array<{ minutes: number }> = await prisma.$queryRaw`
      SELECT COALESCE(SUM(wl.duration_minutes), 0)::int AS minutes FROM task_work_logs wl
      JOIN tasks t ON t.task_id = wl.task_id WHERE t.project_id = ${projectId} AND wl.deleted_at IS NULL`;
    expect(projectMinutes[0].minutes).toBe(45);

    // The Project Manager is told
    const pmNotice = await prisma.notifications.findFirst({
      where: { recipient_id: pmEmpId, entity_id: convSrcRes.body.task_id, kind: 'task_linked_to_project' },
    });
    expect(pmNotice?.body).toContain('You will approve it');

    // A second attempt is refused
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${convSrcRes.body.task_id}/convert`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ project_id: projectId })
      .expect((r: any) => expect(r.status).toBeGreaterThanOrEqual(400));

    // Personal quick self-approval succeeds
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${personalRes.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${personalRes.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    const donePersonal = await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${personalRes.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'completed' })
      .expect(200);
    expect(donePersonal.body.stage).toBe('completed');
    expect(donePersonal.body.self_approved).toBe(true);

    // 5. Project quick task assigned to self CANNOT be self-approved by non-PM/non-Admin reporter
    const selfProjQuick = await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ title: 'Self Assigned Project Quick', project_id: projectId, assignee_ids: [repEmpId] })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${selfProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${selfProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${selfProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'completed' })
      .expect(403);
  });

  it('allows non-assignee reporter approval, reopens Done tasks + parents with history/scope events, and supports inline + Create', async () => {
    // 6. Project quick task assigned to devEmpId CAN be approved by non-assignee Reporter, then Reopened
    const devProjQuick = await request(app.getHttpServer())
      .post('/api/v1/my-tasks/quick-task')
      .set('Authorization', `Bearer ${repToken}`)
      .send({
        title: 'Dev Assigned Project Quick',
        project_id: projectId,
        sprint_id: activeSprintId,
        assignee_ids: [devEmpId],
        story_points: 3,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${devProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${devProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${devProjQuick.body.task_id}/move`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ target_stage: 'completed', note: 'Approved by reporter' })
      .expect(200);

    // Assignee (dev) cannot reopen; blank reason rejected; reporter reopens cleanly
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${devProjQuick.body.task_id}/reopen`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ reason: 'Dev should fail' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${devProjQuick.body.task_id}/reopen`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ reason: '   ' })
      .expect(400);

    const reopenedRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${devProjQuick.body.task_id}/reopen`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ reason: 'Regression in staging' })
      .expect(200);
    expect(reopenedRes.body.stage).toBe('in_progress');
    expect(reopenedRes.body.completed_at).toBeNull();
    expect(reopenedRes.body.completed_by).toBeNull();
    expect(reopenedRes.body.review_note).toBe('Regression in staging');

    const logs = await prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: devProjQuick.body.task_id, event: 'reopened' },
    });
    expect(logs.length).toBeGreaterThanOrEqual(1);

    const scopeEvents = await prisma.sprint_scope_events.findMany({
      where: { sprint_id: activeSprintId, task_id: devProjQuick.body.task_id, event_type: 'reopened' },
    });
    expect(scopeEvents.length).toBeGreaterThanOrEqual(1);

    // 7. Inline create on project allows optional estimate when is_quick_create: true, preserves strict rule without flag
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ title: 'Strict Should Fail', assignee_ids: [devEmpId] })
      .expect(400);

    const inlineProjRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ title: 'Inline Quick Project Task', assignee_ids: [devEmpId], is_quick_create: true })
      .expect(201);
    expect(inlineProjRes.body.allocated_minutes).toBeNull();
    expect(inlineProjRes.body.task_type_id).toBeNull();

    // 8. Sub-task reopen also reopens completed parent task
    const parentRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Parent Task Reopen Test',
        allocated_minutes: 60,
        task_type_id: taskTypeId,
        sprint_id: activeSprintId,
        assignee_ids: [devEmpId],
        has_sub_tasks: true,
        lead_employee_id: devEmpId,
        sub_tasks: [{ title: 'Sub A', allocated_minutes: 60, assignee_ids: [devEmpId] }],
      })
      .expect(201);
    const parentId = parentRes.body.task_id;
    const subId = parentRes.body.sub_tasks[0].task_id;

    await request(app.getHttpServer()).post(`/api/v1/my-tasks/${subId}/move`).set('Authorization', `Bearer ${devToken}`).send({ target_stage: 'in_progress' }).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/my-tasks/${subId}/move`).set('Authorization', `Bearer ${devToken}`).send({ target_stage: 'requested' }).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/admin/tasks/${subId}/move`).set('Authorization', `Bearer ${pmToken}`).send({ target_stage: 'completed', note: 'Sub done' }).expect(200);

    const parentCompleted = await prisma.tasks.findUnique({ where: { task_id: parentId } });
    expect(parentCompleted?.stage).toBe('completed');

    const reopenedSub = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${subId}/reopen`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ reason: 'Edge case missed in Sub A' })
      .expect(200);
    expect(reopenedSub.body.stage).toBe('in_progress');

    const parentAfter = await prisma.tasks.findUnique({ where: { task_id: parentId } });
    expect(parentAfter?.stage).toBe('in_progress');
    expect(parentAfter?.completed_at).toBeNull();
  });
});
