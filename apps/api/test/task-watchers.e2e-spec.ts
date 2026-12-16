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

describe('Task Watchers API (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let pmToken: string;
  let dev1Token: string;
  let member2Token: string;
  let outsiderToken: string;

  let adminEmpId: number;
  let pmEmpId: number;
  let dev1EmpId: number;
  let qaEmpId: number;
  let member2EmpId: number;
  let outsiderEmpId: number;

  let projectId: number;
  let taskTypeId: number;
  let projectTaskId: number;
  let subTaskId: number;
  let completedTaskId: number;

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
      req.headers['x-forwarded-for'] = `10.92.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
    if (!dep) {
      dep = await prisma.departments.create({ data: { name: 'Engineering_E2E', is_active: true } });
    }

    let adminRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null },
    });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: `Admin_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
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

    const adminEmail = `tw_admin_${ts}@vernoxy.com`;
    const pmEmail = `tw_pm_${ts}@vernoxy.com`;
    const dev1Email = `tw_dev1_${ts}@vernoxy.com`;
    const qaEmail = `tw_qa_${ts}@vernoxy.com`;
    const member2Email = `tw_mem2_${ts}@vernoxy.com`;
    const outsiderEmail = `tw_out_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('TW Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('TW PM', pmEmail, staffRole.role_id)).emp_id;
    dev1EmpId = (await createUser('TW Dev1', dev1Email, staffRole.role_id)).emp_id;
    qaEmpId = (await createUser('TW QA', qaEmail, staffRole.role_id)).emp_id;
    member2EmpId = (await createUser('TW Member2', member2Email, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('TW Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    dev1Token = await loginEmployee(dev1Email);
    member2Token = await loginEmployee(member2Email);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_tw_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const project = await prisma.projects.create({
      data: {
        project_no: `PRJ-TW-${ts}`,
        project_name: 'Watchers E2E Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    projectId = project.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: dev1EmpId, role_in_project: 'developer', created_by: adminEmpId },
        { project_id: projectId, employee_id: qaEmpId, role_in_project: 'qa', created_by: adminEmpId },
        { project_id: projectId, employee_id: member2EmpId, role_in_project: 'member', created_by: adminEmpId },
      ],
    });

    const createdProjectTaskRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Watched project task',
        allocated_minutes: 120,
        assignee_ids: [dev1EmpId],
        qa_assignee_id: qaEmpId,
        task_type_id: taskTypeId,
        priority: 'medium',
        start_date: '2026-12-01',
        due_date: '2026-12-20',
      })
      .expect(201);
    projectTaskId = createdProjectTaskRes.body.task_id;

    const doneTask = await prisma.tasks.create({
      data: {
        task_code: `TSK-TW-DONE-${ts}`,
        title: 'Completed task for watchers e2e',
        stage: 'assigned',
        priority: 'high',
        project_id: projectId,
        source: 'project',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        created_by: adminEmpId,
        task_assignees: {
          create: [{ employee_id: dev1EmpId, created_by: adminEmpId }],
        },
      },
    });
    await prisma.tasks.update({ where: { task_id: doneTask.task_id }, data: { stage: 'in_progress', updated_by: dev1EmpId } });
    await prisma.tasks.update({ where: { task_id: doneTask.task_id }, data: { stage: 'requested', updated_by: dev1EmpId } });
    await prisma.tasks.update({
      where: { task_id: doneTask.task_id },
      data: { stage: 'completed', completed_at: new Date(), completed_by: adminEmpId, updated_by: adminEmpId },
    });
    completedTaskId = doneTask.task_id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('enforces authentication and view access (401/403)', async () => {
    await request(app.getHttpServer()).get(`/api/v1/tasks/${projectTaskId}/watchers`).expect(401);

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
  });

  it('auto-watches creator, assignee, and QA; commenting & @mention auto-watches; removing assignee preserves watcher', async () => {
    const initial = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);

    const initialIds = initial.body.watchers.map((w: any) => w.employee_id).sort((a: number, b: number) => a - b);
    expect(initialIds).toEqual([adminEmpId, dev1EmpId, qaEmpId].sort((a, b) => a - b));
    expect(initial.body.is_watching).toBe(true);
    expect(initial.body.can_manage).toBe(false);

    // Sub-tasks created under the task do NOT inherit watchers; they get only their own reporter/assignees
    const subRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/${projectTaskId}/sub-tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Independent sub-task watchers',
        allocated_minutes: 30,
        assignee_ids: [member2EmpId],
        task_type_id: taskTypeId,
      })
      .expect(201);
    subTaskId = subRes.body.sub_task.task_id;
    const subWatchers = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${subTaskId}/watchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const subWatcherIds = subWatchers.body.watchers.map((w: any) => w.employee_id).sort((a: number, b: number) => a - b);
    expect(subWatcherIds).toEqual([pmEmpId, qaEmpId, member2EmpId].sort((a, b) => a - b));
    expect(subWatcherIds).not.toContain(adminEmpId);
    expect(subWatcherIds).not.toContain(dev1EmpId);

    // Reassign task from dev1 to member2 -> member2 is auto-watched, dev1 stays watcher!
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tasks/${projectTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignee_ids: [member2EmpId] })
      .expect(200);

    const afterReassign = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const afterIds = afterReassign.body.watchers.map((w: any) => w.employee_id);
    expect(afterIds).toContain(dev1EmpId);
    expect(afterIds).toContain(member2EmpId);

    // Member2 comments mentioning PM -> PM is auto-watched
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/comments`)
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ body: 'Ping @TW PM', mentioned_emp_ids: [pmEmpId] })
      .expect(201);

    const afterComment = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(afterComment.body.watchers.map((w: any) => w.employee_id)).toContain(pmEmpId);
  });

  it('supports idempotent self watch/unwatch and PM/Admin management while blocking non-PMs and project outsiders', async () => {
    // dev1 (currently not assigned after previous test, still a project member) unwatch twice, watch twice
    const unwatch1 = await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${projectTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);
    expect(unwatch1.body.is_watching).toBe(false);

    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${projectTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);

    const watch1 = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);
    expect(watch1.body.is_watching).toBe(true);

    const watch2 = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);
    expect(watch2.body.watchers.filter((w: any) => w.employee_id === dev1EmpId)).toHaveLength(1);

    // Regular member cannot list candidates or add/remove other watchers
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers/candidates`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .send({ employee_id: member2EmpId })
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${projectTaskId}/watchers/${qaEmpId}`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(403);

    // PM can list candidates and remove/add dev1, but cannot add outsider
    const candidates = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers/candidates`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(candidates.body.some((c: any) => c.emp_id === dev1EmpId)).toBe(true);
    expect(candidates.body.some((c: any) => c.emp_id === outsiderEmpId)).toBe(false);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ employee_id: outsiderEmpId })
      .expect(400);

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${projectTaskId}/watchers/${dev1EmpId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(removed.body.watchers.some((w: any) => w.employee_id === dev1EmpId)).toBe(false);

    const reAdded = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ employee_id: dev1EmpId })
      .expect(201);
    expect(reAdded.body.watchers.some((w: any) => w.employee_id === dev1EmpId)).toBe(true);
  });

  it('keeps default My Tasks assigned-only, exposes watched non-assigned tasks with watching=true, and hides them if user loses project access', async () => {
    // pmEmpId is a watcher on projectTaskId (mentioned in test 2), can view it as PM, and is NOT an assignee.
    // Note: in `afterReassign` above, dev1EmpId was removed from assignees on projectTaskId; create a clean
    // watched-only check using PM, and also confirm member2 (who IS assigned) only sees it in default Assigned tab.
    const defaultPmBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const defaultPmIds = Object.values(defaultPmBoard.body.columns)
      .flat()
      .map((t: any) => t.task_id);
    expect(defaultPmIds).not.toContain(projectTaskId);

    const watchingPmBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board?watching=true')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const watchingPmIds = Object.values(watchingPmBoard.body.columns)
      .flat()
      .map((t: any) => t.task_id);
    expect(watchingPmIds).toContain(projectTaskId);

    // Assigned tasks appear on default board (BFD 3.6 surfaces the sub-task when has_sub_tasks=true)
    // and do NOT appear in the Watching tab for member2
    const member2DefaultBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board')
      .set('Authorization', `Bearer ${member2Token}`)
      .expect(200);
    expect(Object.values(member2DefaultBoard.body.columns).flat().map((t: any) => t.task_id)).toContain(
      subTaskId,
    );

    const member2WatchingBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board?watching=true')
      .set('Authorization', `Bearer ${member2Token}`)
      .expect(200);
    const member2WatchingIds = Object.values(member2WatchingBoard.body.columns)
      .flat()
      .map((t: any) => t.task_id);
    expect(member2WatchingIds).not.toContain(projectTaskId);
    expect(member2WatchingIds).not.toContain(subTaskId);

    // Transfer project PM away from pmEmpId -> watching NEVER grants access; task disappears without deleting watcher row
    await prisma.projects.update({
      where: { project_id: projectId },
      data: { project_manager_id: qaEmpId, updated_by: adminEmpId },
    });

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${projectTaskId}/watchers`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(403);

    const afterRemovalBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board?watching=true')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const afterRemovalIds = Object.values(afterRemovalBoard.body.columns)
      .flat()
      .map((t: any) => t.task_id);
    expect(afterRemovalIds).not.toContain(projectTaskId);

    const watcherRowStillExists = await prisma.task_watchers.findFirst({
      where: { task_id: projectTaskId, employee_id: pmEmpId, deleted_at: null },
    });
    expect(watcherRowStillExists).not.toBeNull();
  });

  it('allows watching/unwatching a COMPLETED task without modifying tasks.updated_at or row_version', async () => {
    const before = await prisma.tasks.findUniqueOrThrow({
      where: { task_id: completedTaskId },
      select: { updated_at: true, row_version: true },
    });

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${completedTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${completedTaskId}/watchers/me`)
      .set('Authorization', `Bearer ${dev1Token}`)
      .expect(200);

    const after = await prisma.tasks.findUniqueOrThrow({
      where: { task_id: completedTaskId },
      select: { updated_at: true, row_version: true },
    });

    expect(after.row_version).toBe(before.row_version);
    expect(after.updated_at?.toISOString() ?? null).toBe(
      before.updated_at?.toISOString() ?? null,
    );
  });
});
