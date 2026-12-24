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

describe('Project Components (E2E)', () => {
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
  let taskTypeId = 0;
  let parentTaskId = 0;
  let subTaskId = 0;
  const createdTaskIds: number[] = [];
  const createdComponentIds: number[] = [];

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
      data: { name: `Comp_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const adminRole = await prisma.roles.create({
      data: { role_name: `Admin_CMP_${ts}`, dep_id: depId, is_admin: true, is_active: true },
    });
    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_CMP_${ts}`, dep_id: depId, is_admin: false, is_active: true },
    });

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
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
      admin: `cmp_admin_${ts}@vernoxy.com`,
      pm: `cmp_pm_${ts}@vernoxy.com`,
      member: `cmp_mem_${ts}@vernoxy.com`,
      outsider: `cmp_out_${ts}@vernoxy.com`,
    };

    adminEmpId = (await createUser('CMP Admin', emails.admin, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('CMP PM', emails.pm, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('CMP Member', emails.member, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('CMP Outsider', emails.outsider, staffRole.role_id)).emp_id;

    pmToken = await loginEmployee(emails.pm);
    memberToken = await loginEmployee(emails.member);
    outsiderToken = await loginEmployee(emails.outsider);

    const p = await prisma.projects.create({
      data: {
        project_no: `PRJ-CMP-${ts.toString().slice(-6)}`,
        project_name: 'Components Project',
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

    const taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    taskTypeId = taskType?.lookup_id ?? 1;

    const suffix = ts.toString().slice(-5);
    const parent = await prisma.tasks.create({
      data: {
        task_code: `CMP-${suffix}-1`,
        title: `Parent Task ${suffix}`,
        priority: 'medium',
        stage: 'assigned',
        has_sub_tasks: true,
        project_id: projectId,
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    parentTaskId = parent.task_id;
    createdTaskIds.push(parentTaskId);

    const sub = await prisma.tasks.create({
      data: {
        task_code: `CMP-${suffix}-1.1`,
        title: `Sub-task ${suffix}`,
        priority: 'medium',
        stage: 'assigned',
        parent_task_id: parentTaskId,
        project_id: projectId,
        task_type_id: taskTypeId,
        allocated_minutes: 30,
        source: 'project',
        created_by: pmEmpId,
        task_assignees: { create: { employee_id: memberEmpId, created_by: pmEmpId } },
      },
    });
    subTaskId = sub.task_id;
    createdTaskIds.push(subTaskId);
  }, 60000);

  afterAll(async () => {
    try {
      const now = new Date();
      const allTasks = Array.from(new Set(createdTaskIds));
      if (allTasks.length) {
        await prisma.task_components.updateMany({
          where: { task_id: { in: allTasks }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.tasks.updateMany({
          where: { task_id: { in: allTasks }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.task_assignees.updateMany({
          where: { task_id: { in: allTasks }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (createdComponentIds.length) {
        await prisma.project_components.updateMany({
          where: { component_id: { in: createdComponentIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (projectId) {
        await prisma.project_members.updateMany({
          where: { project_id: projectId, deleted_at: null },
          data: { deleted_at: now },
        });
        await prisma.projects.updateMany({
          where: { project_id: projectId, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
    } finally {
      if (app) await app.close();
    }
  });

  it('enforces RBAC, resolves default assignees without overwriting explicit choice, supports sub-tasks and search filter', async () => {
    // Member cannot create component; outsider cannot list
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Forbidden', default_assignee: 'none' })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Invalid lead outside project -> 400
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'BadLead', lead_emp_id: outsiderEmpId, default_assignee: 'component_lead' })
      .expect(400);

    // Create 3 components: component_lead, project_lead, none
    const apiRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Backend API',
        description: 'REST & DB',
        lead_emp_id: memberEmpId,
        default_assignee: 'component_lead',
      })
      .expect(201);
    const apiCompId = apiRes.body.component_id;
    createdComponentIds.push(apiCompId);

    const uiRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'Frontend UI', default_assignee: 'project_lead' })
      .expect(201);
    const uiCompId = uiRes.body.component_id;
    createdComponentIds.push(uiCompId);

    const docsRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'Docs', default_assignee: 'none' })
      .expect(201);
    const docsCompId = docsRes.body.component_id;
    createdComponentIds.push(docsCompId);

    // Duplicate name (case-insensitive) -> 409
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'backend api' })
      .expect(409);

    // Create task with component_lead default (no assignee sent) -> resolves memberEmpId
    const t1 = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Task via component_lead default',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [],
        component_ids: [apiCompId],
      })
      .expect(201);
    createdTaskIds.push(t1.body.task_id);
    expect(t1.body.assignees.map((a: any) => a.employee_id)).toEqual([memberEmpId]);
    expect(t1.body.components.map((c: any) => c.component_id)).toEqual([apiCompId]);

    // Create task with project_lead default -> resolves pmEmpId
    const t2 = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Task via project_lead default',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [],
        component_ids: [uiCompId],
      })
      .expect(201);
    createdTaskIds.push(t2.body.task_id);
    expect(t2.body.assignees.map((a: any) => a.employee_id)).toEqual([pmEmpId]);

    // Explicit assignee must NEVER be overwritten by component default
    const t3 = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Explicit assignee preserved',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [pmEmpId],
        component_ids: [apiCompId],
      })
      .expect(201);
    createdTaskIds.push(t3.body.task_id);
    expect(t3.body.assignees.map((a: any) => a.employee_id)).toEqual([pmEmpId]);

    // Component with default=none & empty assignee -> 400 "Choose an assignee"
    const tFail = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Missing assignee should fail',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [],
        component_ids: [docsCompId],
      })
      .expect(400);
    expect(JSON.stringify(tFail.body)).toContain('Choose an assignee');

    // Member can set components on sub-task (Answer 3)
    const setSubRes = await request(app.getHttpServer())
      .put(`/tasks/${subTaskId}/components`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ component_ids: [apiCompId] })
      .expect(200);
    expect(setSubRes.body.next_components.map((c: any) => c.component_id)).toEqual([apiCompId]);

    // Search endpoint filters by component_id and returns components array
    const searchRes = await request(app.getHttpServer())
      .get('/issues')
      .query({ component_id: apiCompId })
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const hitIds = searchRes.body.items.map((x: any) => x.task_id);
    expect(hitIds).toContain(t1.body.task_id);
    expect(hitIds).toContain(subTaskId);

    // Issue count in list reflects 3 tasks on Backend API (t1, t3, subTask)
    const listRes = await request(app.getHttpServer())
      .get(`/projects/${projectId}/components`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const apiRow = listRes.body.find((c: any) => c.component_id === apiCompId);
    expect(apiRow.issue_count).toBe(3);

    // PM updates & soft-deletes Docs component
    await request(app.getHttpServer())
      .patch(`/projects/${projectId}/components/${docsCompId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'Documentation' })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/components/${docsCompId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
  }, 60000);
});
