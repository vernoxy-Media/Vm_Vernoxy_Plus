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

describe('Issues Search & Saved Filters (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';

  let depId = 0;
  let adminEmpId = 0;
  let pm1EmpId = 0;
  let aliceEmpId = 0;
  let bobEmpId = 0;
  let pm2EmpId = 0;
  let charlieEmpId = 0;

  let adminToken = '';
  let pm1Token = '';
  let aliceToken = '';
  let bobToken = '';
  let charlieToken = '';

  let projectAId = 0;
  let projectBId = 0;
  let epicAId = 0;
  let epicBId = 0;
  let sprintAId = 0;
  let labelAlphaId = 0;
  let taskA1Id = 0;
  let taskA2Id = 0;
  let taskB1Id = 0;
  let taskQ1Id = 0;
  const createdFilterIds: number[] = [];
  const createdTaskIds: number[] = [];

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
      req.headers['x-forwarded-for'] = `10.98.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
      data: { name: `Search_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const adminRole = await prisma.roles.create({
      data: { role_name: `Admin_SR_${ts}`, dep_id: depId, is_admin: true, is_active: true },
    });
    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_SR_${ts}`, dep_id: depId, is_admin: false, is_active: true },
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
      admin: `sr_admin_${ts}@vernoxy.com`,
      pm1: `sr_pm1_${ts}@vernoxy.com`,
      alice: `sr_alice_${ts}@vernoxy.com`,
      bob: `sr_bob_${ts}@vernoxy.com`,
      pm2: `sr_pm2_${ts}@vernoxy.com`,
      charlie: `sr_charlie_${ts}@vernoxy.com`,
    };

    adminEmpId = (await createUser('SR Admin', emails.admin, adminRole.role_id)).emp_id;
    pm1EmpId = (await createUser('SR PM1', emails.pm1, staffRole.role_id)).emp_id;
    aliceEmpId = (await createUser('SR Alice', emails.alice, staffRole.role_id)).emp_id;
    bobEmpId = (await createUser('SR Bob', emails.bob, staffRole.role_id)).emp_id;
    pm2EmpId = (await createUser('SR PM2', emails.pm2, staffRole.role_id)).emp_id;
    charlieEmpId = (await createUser('SR Charlie', emails.charlie, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(emails.admin);
    pm1Token = await loginEmployee(emails.pm1);
    aliceToken = await loginEmployee(emails.alice);
    bobToken = await loginEmployee(emails.bob);
    charlieToken = await loginEmployee(emails.charlie);

    const pA = await prisma.projects.create({
      data: {
        project_no: `PRJ-SRA-${ts.toString().slice(-6)}`,
        project_name: 'Search Project Alpha',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pm1EmpId,
        created_by: adminEmpId,
      },
    });
    projectAId = pA.project_id;

    const pB = await prisma.projects.create({
      data: {
        project_no: `PRJ-SRB-${ts.toString().slice(-6)}`,
        project_name: 'Search Project Secret Beta',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pm2EmpId,
        created_by: adminEmpId,
      },
    });
    projectBId = pB.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectAId, employee_id: aliceEmpId, role_in_project: 'Developer' },
        { project_id: projectAId, employee_id: bobEmpId, role_in_project: 'Developer' },
        { project_id: projectBId, employee_id: charlieEmpId, role_in_project: 'Developer' },
      ],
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

    const epicA = await prisma.project_epics.create({
      data: {
        project_id: projectAId,
        epic_key: `SRA-E1-${ts.toString().slice(-4)}`,
        name: 'Alpha Checkout Epic',
        color: '#6554C0',
        created_by: pm1EmpId,
      },
    });
    epicAId = epicA.epic_id;

    const epicB = await prisma.project_epics.create({
      data: {
        project_id: projectBId,
        epic_key: `SRB-E1-${ts.toString().slice(-4)}`,
        name: 'Secret Beta Epic',
        color: '#0052CC',
        created_by: pm2EmpId,
      },
    });
    epicBId = epicB.epic_id;

    const sprintA = await prisma.project_sprints.create({
      data: {
        project_id: projectAId,
        sprint_name: `Alpha Sprint ${ts.toString().slice(-4)}`,
        start_date: new Date('2026-12-01'),
        end_date: new Date('2026-12-15'),
        status: 'active',
        created_by: pm1EmpId,
      },
    });
    sprintAId = sprintA.sprint_id;

    const labelAlpha = await prisma.project_labels.create({
      data: {
        project_id: projectAId,
        name: `sr_label_${ts.toString().slice(-4)}`,
        color: '#0052CC',
        created_by: pm1EmpId,
      },
    });
    labelAlphaId = labelAlpha.label_id;

    const suffix = ts.toString().slice(-5);

    const tA1 = await prisma.tasks.create({
      data: {
        task_code: `SRA-${suffix}-1`,
        title: `Alice payment gateway timeout ${suffix}`,
        description: 'Trigram searchable description needle',
        priority: 'high',
        stage: 'in_progress',
        project_id: projectAId,
        epic_id: epicAId,
        sprint_id: sprintAId,
        issue_type_id: storyType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        due_date: new Date('2026-12-20'),
        source: 'project',
        created_by: pm1EmpId,
        task_assignees: {
          create: { employee_id: aliceEmpId, created_by: pm1EmpId },
        },
        task_label_assignments: {
          create: { label_id: labelAlphaId, created_by: pm1EmpId },
        },
        task_watchers: {
          create: { employee_id: aliceEmpId, added_by: aliceEmpId, created_by: aliceEmpId },
        },
      },
    });
    taskA1Id = tA1.task_id;

    const tA2 = await prisma.tasks.create({
      data: {
        task_code: `SRA-${suffix}-2`,
        title: `Bob private project task ${suffix}`,
        priority: 'low',
        stage: 'assigned',
        project_id: projectAId,
        issue_type_id: bugType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        source: 'project',
        created_by: pm1EmpId,
        task_assignees: {
          create: { employee_id: bobEmpId, created_by: pm1EmpId },
        },
      },
    });
    taskA2Id = tA2.task_id;

    const tB1 = await prisma.tasks.create({
      data: {
        task_code: `SRB-${suffix}-1`,
        title: `Charlie confidential beta task ${suffix}`,
        priority: 'critical',
        stage: 'in_progress',
        project_id: projectBId,
        epic_id: epicBId,
        issue_type_id: bugType?.lookup_id ?? null,
        task_type_id: taskType?.lookup_id ?? null,
        source: 'project',
        created_by: pm2EmpId,
        task_assignees: {
          create: { employee_id: charlieEmpId, created_by: pm2EmpId },
        },
      },
    });
    taskB1Id = tB1.task_id;

    const tQ1 = await prisma.tasks.create({
      data: {
        task_code: `SRQ-${suffix}-1`,
        title: `Alice personal quick note ${suffix}`,
        priority: 'medium',
        stage: 'assigned',
        project_id: null,
        task_type_id: taskType?.lookup_id ?? null,
        source: 'personal',
        created_by: aliceEmpId,
        task_assignees: {
          create: { employee_id: aliceEmpId, created_by: aliceEmpId },
        },
      },
    });
    taskQ1Id = tQ1.task_id;
    createdTaskIds.push(taskA1Id, taskA2Id, taskB1Id, taskQ1Id);
  }, 60000);

  afterAll(async () => {
    try {
      const now = new Date();
      if (createdFilterIds.length > 0) {
        await prisma.saved_filter_stars.updateMany({
          where: { filter_id: { in: createdFilterIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.saved_filters.updateMany({
          where: { filter_id: { in: createdFilterIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (createdTaskIds.length > 0) {
        await prisma.tasks.updateMany({
          where: { task_id: { in: createdTaskIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.task_watchers.updateMany({
          where: { task_id: { in: createdTaskIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.task_label_assignments.updateMany({
          where: { task_id: { in: createdTaskIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.task_assignees.updateMany({
          where: { task_id: { in: createdTaskIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (labelAlphaId) {
        await prisma.project_labels.updateMany({
          where: { label_id: labelAlphaId, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (sprintAId) {
        await prisma.project_sprints.updateMany({
          where: { sprint_id: sprintAId, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (epicAId || epicBId) {
        await prisma.project_epics.updateMany({
          where: { epic_id: { in: [epicAId, epicBId].filter(Boolean) }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (projectAId || projectBId) {
        await prisma.project_members.updateMany({
          where: { project_id: { in: [projectAId, projectBId].filter(Boolean) }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
    } finally {
      if (app) await app.close();
    }
  });

  describe('Visibility scoping in GET /issues & GET /issues/filters/options', () => {
    it('allows member Alice to see only her project tasks + quick tasks, blocking co-member Bob task and Project Beta task', async () => {
      const res = await request(app.getHttpServer())
        .get('/issues')
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      const ids = res.body.items.map((x: any) => x.task_id);
      expect(ids).toContain(taskA1Id);
      expect(ids).toContain(taskQ1Id);
      expect(ids).not.toContain(taskA2Id);
      expect(ids).not.toContain(taskB1Id);

      // Explicitly filtering by Project B must still return 0 issues for Alice
      const resProjB = await request(app.getHttpServer())
        .get(`/issues?project_id=${projectBId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(resProjB.body.total).toBe(0);
      expect(resProjB.body.items).toEqual([]);

      // Filter options must exclude Project Beta and Secret Beta Epic
      const optRes = await request(app.getHttpServer())
        .get('/issues/filters/options')
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      const projIds = optRes.body.projects.map((p: any) => p.project_id);
      const epicIds = optRes.body.epics.map((e: any) => e.epic_id);
      expect(projIds).toContain(projectAId);
      expect(projIds).not.toContain(projectBId);
      expect(epicIds).toContain(epicAId);
      expect(epicIds).not.toContain(epicBId);
    });

    it('allows PM1 to see all Project Alpha issues but not Project Beta', async () => {
      const res = await request(app.getHttpServer())
        .get('/issues')
        .set('Authorization', `Bearer ${pm1Token}`)
        .expect(200);

      const ids = res.body.items.map((x: any) => x.task_id);
      expect(ids).toContain(taskA1Id);
      expect(ids).toContain(taskA2Id);
      expect(ids).not.toContain(taskB1Id);
    });

    it('allows Admin to search across all projects', async () => {
      const res = await request(app.getHttpServer())
        .get('/issues')
        .query({ q: 'confidential beta' })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const ids = res.body.items.map((x: any) => x.task_id);
      expect(ids).toContain(taskB1Id);
    });
  });

  describe('Search filters, sorting, pagination & export', () => {
    it('filters accurately by epic, sprint, label, watching, text query, and rejects invalid dates', async () => {
      const byCriteria = await request(app.getHttpServer())
        .get('/issues')
        .query({
          project_id: projectAId,
          epic_id: epicAId,
          sprint_id: sprintAId,
          priority: 'high',
          watching: 'true',
          q: 'needle',
          due_from: '2026-12-01',
          due_to: '2026-12-31',
        })
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      expect(byCriteria.body.total).toBe(1);
      expect(byCriteria.body.items[0].task_id).toBe(taskA1Id);

      // Pagination check
      const p1 = await request(app.getHttpServer())
        .get('/issues')
        .query({ page: 1, page_size: 1, sort_by: 'priority', sort_dir: 'desc' })
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(p1.body.items.length).toBe(1);
      expect(p1.body.total).toBeGreaterThanOrEqual(2);
      expect(p1.body.total_pages).toBeGreaterThanOrEqual(2);

      // Validation check
      await request(app.getHttpServer())
        .get('/issues')
        .query({ due_from: '2026-12-30', due_to: '2026-12-01' })
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(400);
    });

    it('exports CSV & XLSX scoped to actor visibility', async () => {
      const csvRes = await request(app.getHttpServer())
        .get('/issues/export')
        .query({ format: 'csv' })
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Alice payment gateway');
      expect(csvRes.text).not.toContain('Charlie confidential beta');

      const xlsxRes = await request(app.getHttpServer())
        .get('/issues/export')
        .query({ format: 'xlsx', project_id: projectAId })
        .set('Authorization', `Bearer ${aliceToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(Buffer.isBuffer(xlsxRes.body)).toBe(true);
      expect((xlsxRes.body as Buffer).subarray(0, 2).toString('utf8')).toBe('PK');
    }, 30000);
  });

  describe('Saved filters & sharing permissions', () => {
    it('supports create, project-share visibility, personal stars, owner-only edit, and owner/Admin delete', async () => {
      // Alice creates private filter
      const privRes = await request(app.getHttpServer())
        .post('/saved-filters')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          name: 'Alice Private Bugs',
          share_scope: 'private',
          criteria: { issue_type: 'bug' },
        })
        .expect(201);
      const privId = privRes.body.filter_id;
      createdFilterIds.push(privId);

      // Alice cannot share with inaccessible Project B
      await request(app.getHttpServer())
        .post('/saved-filters')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          name: 'Leak Attempt',
          share_scope: 'project',
          project_id: projectBId,
          criteria: {},
        })
        .expect(403);

      // Alice creates Project Alpha shared filter
      const projRes = await request(app.getHttpServer())
        .post('/saved-filters')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          name: 'Alpha High Priority',
          share_scope: 'project',
          project_id: projectAId,
          criteria: { project_id: projectAId, priority: 'high' },
        })
        .expect(201);
      const projFilterId = projRes.body.filter_id;
      createdFilterIds.push(projFilterId);

      // Bob (Project A member) sees project filter, NOT Alice's private filter
      const bobList = await request(app.getHttpServer())
        .get('/saved-filters')
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);
      const bobIds = bobList.body.map((f: any) => f.filter_id);
      expect(bobIds).toContain(projFilterId);
      expect(bobIds).not.toContain(privId);

      // Charlie (outside Project A) sees neither
      const charlieList = await request(app.getHttpServer())
        .get('/saved-filters')
        .set('Authorization', `Bearer ${charlieToken}`)
        .expect(200);
      expect(charlieList.body.map((f: any) => f.filter_id)).not.toContain(projFilterId);

      // Charlie cannot star inaccessible project filter
      await request(app.getHttpServer())
        .post(`/saved-filters/${projFilterId}/star`)
        .set('Authorization', `Bearer ${charlieToken}`)
        .send({ starred: true })
        .expect(404);

      // Bob stars the project filter; Alice remains unstarred
      await request(app.getHttpServer())
        .post(`/saved-filters/${projFilterId}/star`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ starred: true })
        .expect(201);

      const bobAfterStar = await request(app.getHttpServer())
        .get('/saved-filters')
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);
      const aliceAfterStar = await request(app.getHttpServer())
        .get('/saved-filters')
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(bobAfterStar.body.find((f: any) => f.filter_id === projFilterId)?.is_starred).toBe(true);
      expect(aliceAfterStar.body.find((f: any) => f.filter_id === projFilterId)?.is_starred).toBe(false);

      // Neither Bob nor Admin can edit Alice's filter
      await request(app.getHttpServer())
        .patch(`/saved-filters/${projFilterId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ name: 'Bob Rename' })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/saved-filters/${projFilterId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Admin Rename' })
        .expect(403);

      // Alice renames her filter
      const renamed = await request(app.getHttpServer())
        .patch(`/saved-filters/${projFilterId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alpha Critical & High' })
        .expect(200);
      expect(renamed.body.name).toBe('Alpha Critical & High');

      // Bob cannot delete Alice's filter
      await request(app.getHttpServer())
        .delete(`/saved-filters/${projFilterId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(403);

      // Admin can delete Alice's filter
      await request(app.getHttpServer())
        .delete(`/saved-filters/${projFilterId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const bobAfterDel = await request(app.getHttpServer())
        .get('/saved-filters')
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);
      expect(bobAfterDel.body.map((f: any) => f.filter_id)).not.toContain(projFilterId);
    }, 30000);
  });
});
