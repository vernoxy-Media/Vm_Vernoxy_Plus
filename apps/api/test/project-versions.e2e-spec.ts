import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';

describe('Project Versions & Releases (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';

  let depId = 0;
  let adminEmpId = 0;
  let pmEmpId = 0;
  let memberEmpId = 0;
  let outsiderEmpId = 0;

  let pmToken = '';
  let memberToken = '';
  let outsiderToken = '';

  let projectId = 0;
  let storyTaskId = 0;
  let bugTaskId = 0;
  let completedTaskId = 0;
  let subTaskId = 0;
  const createdVersionIds: number[] = [];

  async function loginEmployee(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return res.body.access_token;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    let ipCounter = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.99.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);
    const ts = Date.now();
    const passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const dep = await prisma.departments.create({
      data: { name: `Ver_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const adminRole = await prisma.roles.create({
      data: { role_name: `Admin_VR_${ts}`, dep_id: depId, is_admin: true, is_active: true },
    });
    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_VR_${ts}`, dep_id: depId, is_admin: false, is_active: true },
    });

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9198${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: depId,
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

    const emails = {
      admin: `vr_admin_${ts}@vernoxy.com`,
      pm: `vr_pm_${ts}@vernoxy.com`,
      member: `vr_mem_${ts}@vernoxy.com`,
      outsider: `vr_out_${ts}@vernoxy.com`,
    };

    adminEmpId = (await createUser('VR Admin', emails.admin, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('VR PM', emails.pm, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('VR Member', emails.member, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('VR Outsider', emails.outsider, staffRole.role_id)).emp_id;

    pmToken = await loginEmployee(emails.pm);
    memberToken = await loginEmployee(emails.member);
    outsiderToken = await loginEmployee(emails.outsider);

    const p = await prisma.projects.create({
      data: {
        project_no: `PRJ-VR-${ts.toString().slice(-6)}`,
        project_name: 'Versions Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    projectId = p.project_id;

    await prisma.project_members.create({
      data: { project_id: projectId, employee_id: memberEmpId, role_in_project: 'Developer' },
    });

    const storyType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'issue_type', code: 'story', deleted_at: null },
    });
    const bugType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'issue_type', code: 'bug', deleted_at: null },
    });
    const taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });

    const suffix = ts.toString().slice(-5);
    const s1 = await prisma.tasks.create({
      data: {
        task_code: `VR-${suffix}-1`,
        title: `Story with sub-task ${suffix}`,
        priority: 'high',
        stage: 'in_progress',
        has_sub_tasks: true,
        project_id: projectId,
        issue_type_id: storyType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        story_points: 5,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    storyTaskId = s1.task_id;

    const sub = await prisma.tasks.create({
      data: {
        task_code: `VR-${suffix}-1.1`,
        title: `Child sub-task ${suffix}`,
        priority: 'medium',
        stage: 'assigned',
        parent_task_id: storyTaskId,
        project_id: projectId,
        task_type_id: taskType?.lookup_id ?? null,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    subTaskId = sub.task_id;

    const b1 = await prisma.tasks.create({
      data: {
        task_code: `VR-${suffix}-2`,
        title: `Unresolved bug ${suffix}`,
        priority: 'critical',
        stage: 'assigned',
        project_id: projectId,
        issue_type_id: bugType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        story_points: 3,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    bugTaskId = b1.task_id;

    const c1 = await prisma.tasks.create({
      data: {
        task_code: `VR-${suffix}-3`,
        title: `Done story ${suffix}`,
        priority: 'medium',
        stage: 'requested',
        requested_at: new Date(),
        project_id: projectId,
        issue_type_id: storyType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        story_points: 2,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    completedTaskId = c1.task_id;
    await prisma.tasks.update({
      where: { task_id: completedTaskId },
      data: { stage: 'completed', completed_at: new Date(), completed_by: pmEmpId, updated_by: pmEmpId },
    });
  }, 60000);

  afterAll(async () => {
    try {
      const now = new Date();
      const taskIds = [subTaskId, storyTaskId, bugTaskId, completedTaskId].filter(Boolean);
      if (taskIds.length > 0) {
        await prisma.tasks.updateMany({
          where: { task_id: { in: taskIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (createdVersionIds.length > 0) {
        await prisma.project_versions.updateMany({
          where: { version_id: { in: createdVersionIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
    } finally {
      if (app) await app.close();
    }
  });

  it('enforces PM/Admin permissions on CRUD, unique name conflict, and member read access', async () => {
    // Non-PM member cannot create
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'v1.0.0' })
      .expect(403);

    // Outsider cannot even list
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // PM creates v1.0.0 (past release_date -> overdue) and v1.1.0
    const v1Res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'v1.0.0',
        description: 'Initial launch release',
        start_date: '2026-11-01',
        release_date: '2026-12-01',
      })
      .expect(201);
    const v1Id = v1Res.body.version_id;
    createdVersionIds.push(v1Id);
    expect(v1Res.body.is_overdue).toBe(true);

    // Duplicate name (case-insensitive) -> 409
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'V1.0.0' })
      .expect(409);

    const v2Res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'v1.1.0', release_date: '2027-02-01' })
      .expect(201);
    createdVersionIds.push(v2Res.body.version_id);

    // Member can list
    const listRes = await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listRes.body.length).toBeGreaterThanOrEqual(2);
  }, 30000);

  it('sets fix_version_id on top-level tasks, rejects sub-tasks, computes progress, releases with move, notifies & exports release notes', async () => {
    const vList = await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const v1 = vList.body.find((v: any) => v.name === 'v1.0.0');
    const v2 = vList.body.find((v: any) => v.name === 'v1.1.0');

    // Member (assignee) assigns v1.0.0 to storyTaskId and bugTaskId
    await request(app.getHttpServer())
      .patch(`/tasks/${storyTaskId}/fix-version`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ fix_version_id: v1.version_id })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/tasks/${bugTaskId}/fix-version`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ fix_version_id: v1.version_id })
      .expect(200);

    // Sub-task must reject explicit fix_version_id (400)
    await request(app.getHttpServer())
      .patch(`/tasks/${subTaskId}/fix-version`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ fix_version_id: v1.version_id })
      .expect(400);

    // Sub-task detail shows parent's fix version read-only
    const subDetail = await request(app.getHttpServer())
      .get(`/my-tasks/${subTaskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(subDetail.body.fix_version_id).toBe(v1.version_id);
    expect(subDetail.body.fix_version_name).toBe('v1.0.0');

    // Search filters by fix_version_id
    const searchRes = await request(app.getHttpServer())
      .get('/issues')
      .query({ fix_version_id: v1.version_id })
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(searchRes.body.items.map((i: any) => i.task_id)).toEqual(
      expect.arrayContaining([storyTaskId, bugTaskId]),
    );

    // Progress checks on v1 before release
    const beforeRel = await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const v1Prog = beforeRel.body.find((v: any) => v.version_id === v1.version_id).progress;
    expect(v1Prog.total_issues).toBe(2);
    expect(v1Prog.unresolved_issues).toBe(2);

    // Mark storyTaskId complete? Leave both unresolved and release v1 moving unresolved issues to v2
    const relRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/versions/${v1.version_id}/release`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ unresolved_action: 'move', move_to_version_id: v2.version_id })
      .expect(201);
    expect(relRes.body.version.status).toBe('released');
    expect(relRes.body.moved_count).toBe(2);

    // Member received release notification
    const notifCount = await prisma.notifications.count({
      where: {
        recipient_id: memberEmpId,
        kind: 'version_released',
        entity_id: projectId,
      },
    });
    expect(notifCount).toBeGreaterThanOrEqual(1);

    // Release notes JSON & XLSX on v2 (now holding story + bug)
    const notesJson = await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions/${v2.version_id}/release-notes`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(notesJson.body.groups.story.length).toBe(1);
    expect(notesJson.body.groups.bug.length).toBe(1);
    expect(notesJson.body.markdown).toContain('## Stories (1)');

    const notesXlsx = await request(app.getHttpServer())
      .get(`/projects/${projectId}/versions/${v2.version_id}/release-notes`)
      .query({ format: 'xlsx' })
      .set('Authorization', `Bearer ${memberToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((notesXlsx.body as Buffer).subarray(0, 2).toString('utf8')).toBe('PK');
  }, 30000);
});
