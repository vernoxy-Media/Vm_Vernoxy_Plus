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

describe('Task Backlog Ranking API (e2e)', () => {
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

  let b1Id: number;
  let b2Id: number;
  let b3Id: number;
  let s1Id: number;
  let s2Id: number;
  let subId: number;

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
      req.headers['x-forwarded-for'] = `10.98.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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

    let adminRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null } });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: `Admin_RK_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null } });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_RK_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9198${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const adminEmail = `rk_admin_${ts}@vernoxy.com`;
    const pmEmail = `rk_pm_${ts}@vernoxy.com`;
    const memberEmail = `rk_member_${ts}@vernoxy.com`;
    const outsiderEmail = `rk_outsider_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('RK Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('RK PM', pmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('RK Member', memberEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('RK Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_rk_${ts}`, label: 'E2E Task', is_active: true },
      });
    }
    taskTypeId = taskType.lookup_id;

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-RK-${ts.toString().slice(-6)}`,
        project_name: 'Rank Project',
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

    const sp1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `RK Sprint 1 ${ts}`, start_date: '2026-07-01', end_date: '2026-07-14' })
      .expect(201);
    sprint1Id = sp1.body.sprint_id;

    const sp2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: `RK Sprint 2 ${ts}`, start_date: '2026-07-15', end_date: '2026-07-28' })
      .expect(201);
    sprint2Id = sp2.body.sprint_id;
  });

  afterAll(async () => {
    await app.close();
  });

  const createProjectTask = async (title: string, sprintId: number | null, withSubTask = false) => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title,
        priority: 'medium',
        allocated_minutes: 60,
        story_points: 2,
        assignee_ids: withSubTask ? [pmEmpId, memberEmpId] : [pmEmpId],
        lead_employee_id: withSubTask ? pmEmpId : undefined,
        task_type_id: taskTypeId,
        sprint_id: sprintId,
        has_sub_tasks: withSubTask,
        sub_tasks: withSubTask
          ? [{ title: `${title} Sub`, allocated_minutes: 60, assignee_ids: [memberEmpId], task_type_id: taskTypeId }]
          : undefined,
      });
    if (res.status !== 201) {
      throw new Error(`createProjectTask(${title}) failed ${res.status}: ${JSON.stringify(res.body)}`);
    }
    return res.body;
  };

  it('appends newly created backlog and sprint tasks to the bottom and enforces PM/Admin permission', async () => {
    const t1 = await createProjectTask('Backlog 1', null, true);
    const t2 = await createProjectTask('Backlog 2', null);
    const t3 = await createProjectTask('Backlog 3', null);
    b1Id = t1.task_id;
    subId = t1.sub_tasks[0].task_id;
    b2Id = t2.task_id;
    b3Id = t3.task_id;

    const st1 = await createProjectTask('Sprint1 A', sprint1Id);
    const st2 = await createProjectTask('Sprint1 B', sprint1Id);
    s1Id = st1.task_id;
    s2Id = st2.task_id;

    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);

    const backlogOrdered = (listRes.body as any[])
      .filter((t) => t.sprint_id === null && t.parent_task_id === null)
      .map((t) => t.task_id);
    expect(backlogOrdered).toEqual([b1Id, b2Id, b3Id]);

    const sprint1Ordered = (listRes.body as any[])
      .filter((t) => t.sprint_id === sprint1Id && t.parent_task_id === null)
      .map((t) => t.task_id);
    expect(sprint1Ordered).toEqual([s1Id, s2Id]);

    // Member and outsider cannot rank
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ task_id: b3Id, before_task_id: b1Id, sprint_id: null })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ task_id: b3Id, before_task_id: b1Id, sprint_id: null })
      .expect(403);

    // Sub-tasks cannot be ranked directly
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: subId, before_task_id: b1Id, sprint_id: null })
      .expect(400);
  });

  it('reorders tasks to top, middle, bottom without emitting noisy activity logs', async () => {
    const beforeLogCount = await prisma.activity_logs.count({
      where: { entity_type: 'PROJECT', entity_id: projectId },
    });

    // Move b3 to top (before b1) -> [b3, b1, b2]
    const topRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: b3Id, before_task_id: b1Id, sprint_id: null })
      .expect(200);
    expect(topRes.body.moved_sprint).toBe(false);

    // Move b2 between b3 and b1 -> [b3, b2, b1]
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: b2Id, after_task_id: b3Id, before_task_id: b1Id, sprint_id: null })
      .expect(200);

    // Move b3 to bottom (after b1) -> [b2, b1, b3]
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ task_id: b3Id, after_task_id: b1Id, sprint_id: null })
      .expect(200);

    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const backlogOrdered = (listRes.body as any[])
      .filter((t) => t.sprint_id === null && t.parent_task_id === null)
      .map((t) => t.task_id);
    expect(backlogOrdered).toEqual([b2Id, b1Id, b3Id]);

    const afterLogCount = await prisma.activity_logs.count({
      where: { entity_type: 'PROJECT', entity_id: projectId },
    });
    expect(afterLogCount).toBe(beforeLogCount);
  });

  it('supports cross-sprint rank+move, allows intra-list ranking of completed tasks, and auto-rebalances tight gaps', async () => {
    // Move b1 (with subId) from backlog into sprint1 between s1Id and s2Id -> [s1Id, b1Id, s2Id]
    const moveRank = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: b1Id, sprint_id: sprint1Id, after_task_id: s1Id, before_task_id: s2Id })
      .expect(200);
    expect(moveRank.body.moved_sprint).toBe(true);
    expect(moveRank.body.sprint_id).toBe(sprint1Id);

    const subInDb = await prisma.tasks.findUnique({ where: { task_id: subId } });
    expect(subInDb?.sprint_id).toBe(sprint1Id);

    // Complete s1Id, then verify it CAN be ranked inside sprint1, but CANNOT move to sprint2
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${s1Id}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${s1Id}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${s1Id}/move`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ target_stage: 'completed', note: 'Approved' })
      .expect(200);

    // Rank completed s1Id to bottom of sprint1 (after s2Id) -> allowed!
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: s1Id, sprint_id: sprint1Id, after_task_id: s2Id })
      .expect(200);

    // Cross-sprint move on completed s1Id -> rejected 400
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: s1Id, sprint_id: sprint2Id })
      .expect(400);

    // Force ultra-long tight adjacent ranks in backlog (b2Id & b3Id) to trigger auto-rebalance
    const longA = `000001${'i'.repeat(43)}`; // length 49 > MAX_RANK_LENGTH (48)
    const longB = `000001${'i'.repeat(42)}j`;
    await prisma.tasks.update({ where: { task_id: b2Id }, data: { rank: longA } });
    await prisma.tasks.update({ where: { task_id: b3Id }, data: { rank: longB } });

    const b4 = await createProjectTask('Backlog 4', null);
    const rebalRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: b4.task_id, after_task_id: b2Id, before_task_id: b3Id, sprint_id: null })
      .expect(200);
    expect(rebalRes.body.rebalanced).toBe(true);
    expect(rebalRes.body.rank.length).toBeLessThanOrEqual(8);

    const listAfter = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const backlogFinal = (listAfter.body as any[])
      .filter((t) => t.sprint_id === null && t.parent_task_id === null)
      .map((t) => t.task_id);
    expect(backlogFinal).toEqual([b2Id, b4.task_id, b3Id]);

    // Complete sprint2 and confirm moving into a completed sprint is rejected
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${sprint2Id}/complete`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ move_to_sprint_id: null })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks/rank`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ task_id: b4.task_id, sprint_id: sprint2Id })
      .expect(400);
  });
});
