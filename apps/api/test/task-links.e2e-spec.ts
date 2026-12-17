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

describe('Task Links API (e2e)', () => {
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

  let project1Id: number;
  let project2Id: number;
  let secretProjectId: number;

  let taskAId: number; // Project 1 blocker
  let taskBId: number; // Project 2 blocked by taskA
  let secretTaskId: number; // Project 3 invisible to pmEmpId/memberEmpId
  let completedTaskId: number; // Completed task in Project 1

  let taskACode: string;
  let secretTaskCode: string;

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
      req.headers['x-forwarded-for'] = `10.93.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
        data: { role_name: `Admin_TL_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_TL_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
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

    const adminEmail = `tl_admin_${ts}@vernoxy.com`;
    const pmEmail = `tl_pm_${ts}@vernoxy.com`;
    const memberEmail = `tl_mem_${ts}@vernoxy.com`;
    const outsiderEmail = `tl_out_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('TL Admin', adminEmail, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('TL PM', pmEmail, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('TL Member', memberEmail, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('TL Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_tl_${ts}`, label: 'E2E Task', is_active: true },
      });
    }

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-TL1-${ts}`,
        project_name: 'Links Project One',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    project1Id = p1.project_id;

    const p2 = await prisma.projects.create({
      data: {
        project_no: `PRJ-TL2-${ts}`,
        project_name: 'Links Project Two',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    project2Id = p2.project_id;

    const p3 = await prisma.projects.create({
      data: {
        project_no: `PRJ-TL3-${ts}`,
        project_name: 'Hidden Secret Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: outsiderEmpId,
        created_by: adminEmpId,
      },
    });
    secretProjectId = p3.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: project1Id, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
        { project_id: project2Id, employee_id: memberEmpId, role_in_project: 'developer', created_by: adminEmpId },
        { project_id: secretProjectId, employee_id: outsiderEmpId, role_in_project: 'developer', created_by: adminEmpId },
      ],
    });

    const tA = await prisma.tasks.create({
      data: {
        task_code: `TL-A-${ts}`,
        title: 'Build auth endpoint',
        stage: 'assigned',
        priority: 'high',
        project_id: project1Id,
        source: 'project',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 120,
        created_by: adminEmpId,
        task_assignees: { create: [{ employee_id: memberEmpId, created_by: adminEmpId }] },
      },
    });
    taskAId = tA.task_id;
    taskACode = tA.task_code;

    const tB = await prisma.tasks.create({
      data: {
        task_code: `TL-B-${ts}`,
        title: 'Wire login UI screen',
        stage: 'assigned',
        priority: 'medium',
        project_id: project2Id,
        source: 'project',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 90,
        created_by: adminEmpId,
        task_assignees: { create: [{ employee_id: memberEmpId, created_by: adminEmpId }] },
      },
    });
    taskBId = tB.task_id;

    const tSecret = await prisma.tasks.create({
      data: {
        task_code: `TL-SEC-${ts}`,
        title: 'Secret classified payroll task',
        stage: 'assigned',
        priority: 'high',
        project_id: secretProjectId,
        source: 'project',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 60,
        created_by: adminEmpId,
        task_assignees: { create: [{ employee_id: outsiderEmpId, created_by: adminEmpId }] },
      },
    });
    secretTaskId = tSecret.task_id;
    secretTaskCode = tSecret.task_code;

    const tDone = await prisma.tasks.create({
      data: {
        task_code: `TL-DONE-${ts}`,
        title: 'Completed task for linking check',
        stage: 'assigned',
        priority: 'low',
        project_id: project1Id,
        source: 'project',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 60,
        created_by: adminEmpId,
        task_assignees: { create: [{ employee_id: memberEmpId, created_by: adminEmpId }] },
      },
    });
    await prisma.tasks.update({ where: { task_id: tDone.task_id }, data: { stage: 'in_progress', updated_by: memberEmpId } });
    await prisma.tasks.update({ where: { task_id: tDone.task_id }, data: { stage: 'requested', updated_by: memberEmpId } });
    await prisma.tasks.update({
      where: { task_id: tDone.task_id },
      data: { stage: 'completed', completed_at: new Date(), completed_by: adminEmpId, updated_by: adminEmpId },
    });
    completedTaskId = tDone.task_id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('matches static GET /tasks/link-types and GET /tasks/search before /tasks/:id routes and enforces project visibility in search', async () => {
    await request(app.getHttpServer()).get('/api/v1/tasks/link-types').expect(401);
    await request(app.getHttpServer()).get('/api/v1/tasks/search').expect(401);

    const typesRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/link-types')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(typesRes.body.map((t: any) => t.code)).toEqual(
      expect.arrayContaining(['blocks', 'relates_to', 'duplicates', 'clones']),
    );
    const relates = typesRes.body.find((t: any) => t.code === 'relates_to');
    expect(relates.label_inward).toBeNull();
    expect(relates.is_symmetric).toBe(true);

    // Search for the secret keyword: outsider sees it, PM/member MUST NOT see it!
    const secretSearchAsPm = await request(app.getHttpServer())
      .get('/api/v1/tasks/search?q=classified')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(secretSearchAsPm.body.some((t: any) => t.task_code === secretTaskCode)).toBe(false);

    const secretSearchAsMember = await request(app.getHttpServer())
      .get('/api/v1/tasks/search?q=classified')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(secretSearchAsMember.body).toEqual([]);

    const secretSearchAsOutsider = await request(app.getHttpServer())
      .get('/api/v1/tasks/search?q=classified')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);
    expect(secretSearchAsOutsider.body.some((t: any) => t.task_id === secretTaskId)).toBe(true);

    // Member cannot see another member's task inside the same project (visibility.ts rule), while PM & Admin can
    const peerOnlyTask = await prisma.tasks.create({
      data: {
        task_code: `TL-PEER-${Date.now()}`,
        title: 'PeerOnlyHiddenTaskXYZ',
        stage: 'assigned',
        priority: 'medium',
        project_id: project1Id,
        source: 'project',
        task_type_id: taskAId ? (await prisma.tasks.findUniqueOrThrow({ where: { task_id: taskAId } })).task_type_id : null,
        allocated_minutes: 30,
        created_by: adminEmpId,
        task_assignees: { create: [{ employee_id: pmEmpId, created_by: adminEmpId }] },
      },
    });

    const peerSearchAsMember = await request(app.getHttpServer())
      .get('/api/v1/tasks/search?q=PeerOnlyHiddenTaskXYZ')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(peerSearchAsMember.body).toEqual([]);

    const peerSearchAsPm = await request(app.getHttpServer())
      .get('/api/v1/tasks/search?q=PeerOnlyHiddenTaskXYZ')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(peerSearchAsPm.body.map((t: any) => t.task_id)).toContain(peerOnlyTask.task_id);

    // PM sees visible cross-project tasks excluding exclude_id
    const visibleSearch = await request(app.getHttpServer())
      .get(`/api/v1/tasks/search?q=${encodeURIComponent(taskACode)}&exclude_id=${taskBId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(visibleSearch.body.map((t: any) => t.task_id)).toContain(taskAId);
    expect(visibleSearch.body.length).toBeLessThanOrEqual(20);
  });

  it('enforces link edit permissions, blocks self/duplicate/reverse symmetric links and invisible target links', async () => {
    const typesRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/link-types')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const blocksType = typesRes.body.find((t: any) => t.code === 'blocks');
    const relatesType = typesRes.body.find((t: any) => t.code === 'relates_to');

    // Member cannot create links (only Admin or PM)
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ link_type_id: blocksType.link_type_id, target_task_id: taskBId, direction: 'outward' })
      .expect(403);

    // Outsider cannot view taskA links
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Self-link rejected
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: blocksType.link_type_id, target_task_id: taskAId, direction: 'outward' })
      .expect(400);

    // Linking to invisible project task rejected with 403
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: relatesType.link_type_id, target_task_id: secretTaskId, direction: 'outward' })
      .expect(403);

    // Create symmetric relates_to A -> B, then reverse B -> A MUST fail with 409
    const relatesRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: relatesType.link_type_id, target_task_id: taskBId, direction: 'outward' })
      .expect(201);
    const relatesLinkId = relatesRes.body.groups[0].links[0].task_link_id;

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskBId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: relatesType.link_type_id, target_task_id: taskAId, direction: 'outward' })
      .expect(409);

    // Clean up relates link for clean subsequent assertions
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${taskAId}/links/${relatesLinkId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
  });

  it('computes blocked state, does not block stage moves, clears blocked when blocker completes, and writes dual history on soft delete', async () => {
    const typesRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/link-types')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const blocksType = typesRes.body.find((t: any) => t.code === 'blocks');

    // Cross-project link: taskA (Project 1) blocks taskB (Project 2)
    const linkRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskAId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: blocksType.link_type_id, target_task_id: taskBId, direction: 'outward' })
      .expect(201);
    expect(linkRes.body.groups).toHaveLength(1);
    expect(linkRes.body.groups[0].label).toBe('blocks');
    const blocksLinkId = linkRes.body.groups[0].links[0].task_link_id;

    // Reverse lookup on taskB shows "is blocked by"
    const bLinks = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskBId}/links`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(bLinks.body.groups).toHaveLength(1);
    expect(bLinks.body.groups[0].label).toBe('is blocked by');
    expect(bLinks.body.groups[0].links[0].linked_task.task_id).toBe(taskAId);

    // Check blocked flags on Project Tasks, My Tasks Board, and Task Detail
    const p2Tasks = await request(app.getHttpServer())
      .get(`/api/v1/projects/${project2Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const p2TaskB = p2Tasks.body.find((t: any) => t.task_id === taskBId);
    expect(p2TaskB.is_blocked).toBe(true);
    expect(p2TaskB.blocked_by_count).toBe(1);
    expect(p2TaskB.blocked_by_codes).toEqual([taskACode]);

    const myBoard = await request(app.getHttpServer())
      .get('/api/v1/my-tasks/board')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const allCards = Object.values(myBoard.body.columns).flat() as any[];
    const cardB = allCards.find((c) => c.task_id === taskBId);
    expect(cardB.is_blocked).toBe(true);
    expect(cardB.blocked_by_codes).toEqual([taskACode]);

    // Stage move on blocked taskB MUST succeed (never stopped by blockers)
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskBId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);

    // Complete taskA -> taskB is no longer blocked even though link row still exists
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskAId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/my-tasks/${taskAId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tasks/${taskAId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'completed' })
      .expect(200);

    const detailAfterDone = await request(app.getHttpServer())
      .get(`/api/v1/my-tasks/${taskBId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(detailAfterDone.body.is_blocked).toBe(false);
    expect(detailAfterDone.body.blocked_by_count).toBe(0);
    expect(detailAfterDone.body.blocked_by_codes).toEqual([]);

    // Remove link -> soft deleted and writes history on BOTH tasks
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${taskBId}/links/${blocksLinkId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);

    const aDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${taskAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(aDetail.body.history.some((h: any) => h.event_type === 'task_linked')).toBe(true);
    expect(aDetail.body.history.some((h: any) => h.event_type === 'task_unlinked')).toBe(true);

    const bDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/tasks/${taskBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(bDetail.body.history.some((h: any) => h.event_type === 'task_linked')).toBe(true);
    expect(bDetail.body.history.some((h: any) => h.event_type === 'task_unlinked')).toBe(true);
  });

  it('links and unlinks a COMPLETED task without modifying tasks.updated_at or row_version', async () => {
    const typesRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/link-types')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const clonesType = typesRes.body.find((t: any) => t.code === 'clones');

    const before = await prisma.tasks.findUniqueOrThrow({
      where: { task_id: completedTaskId },
      select: { updated_at: true, row_version: true },
    });

    const created = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${completedTaskId}/links`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ link_type_id: clonesType.link_type_id, target_task_id: taskBId, direction: 'outward' })
      .expect(201);
    const linkId = created.body.groups[0].links[0].task_link_id;

    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${completedTaskId}/links/${linkId}`)
      .set('Authorization', `Bearer ${pmToken}`)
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
