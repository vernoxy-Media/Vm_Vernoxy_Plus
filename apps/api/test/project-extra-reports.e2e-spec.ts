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

jest.setTimeout(120_000);

describe('Project Extra Reports (CFD, Created vs Resolved, Control Chart) (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';
  const ts = Date.now();
  const key = `R${String(ts).slice(-6)}`;

  let pmEmpId = 0;
  let pmToken = '';
  let outsiderToken = '';
  let projectId = 0;
  let taskTypeId = 0;
  let categoryCode = '';

  const http = () => request(app.getHttpServer());
  const login = async (email: string) =>
    (await http().post('/auth/login').send({ email, password: TEST_PASSWORD }).expect(200)).body
      .access_token as string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    let ip = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.99.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    const hash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    const dep = await prisma.departments.create({ data: { name: `Rep_Dep_${ts}`, is_active: true } });
    const [adminRole, staffRole, tt, cat] = await Promise.all([
      prisma.roles.create({ data: { role_name: `Admin_R_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true } }),
      prisma.roles.create({ data: { role_name: `Staff_R_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } }),
      prisma.master_lookup.findFirst({ where: { lookup_type: 'task_type', is_active: true, deleted_at: null } }),
      prisma.master_lookup.findFirst({ where: { lookup_type: 'service_fit', is_active: true, deleted_at: null } }),
    ]);
    taskTypeId = tt!.lookup_id;
    categoryCode = cat!.code;

    const mkUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9194${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep.dep_id,
          role_id: roleId,
          status: 'Active',
          joining_date: new Date('2025-01-01'),
        },
      });
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash: hash } });
      return emp.emp_id;
    };

    const admEmail = `rep_adm_${ts}@test.local`;
    const pmEmail = `rep_pm_${ts}@test.local`;
    const outEmail = `rep_out_${ts}@test.local`;
    await mkUser('Rep Admin', admEmail, adminRole.role_id);
    pmEmpId = await mkUser('Rep PM', pmEmail, staffRole.role_id);
    await mkUser('Rep Out', outEmail, staffRole.role_id);

    const adminToken = await login(admEmail);
    pmToken = await login(pmEmail);
    outsiderToken = await login(outEmail);

    const proj = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        project_name: `Reports ${ts}`,
        project_key: key,
        project_type: 'client',
        category: categoryCode,
        start_date: '2026-01-01',
        deadline: '2027-01-01',
        project_manager_id: pmEmpId,
        member_ids: [],
      })
      .expect(201);
    projectId = proj.body.project_id;

    // Create 1 completed task with in_progress -> completed history
    const t = await http()
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Completed for reports',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [pmEmpId],
      })
      .expect(201);

    await prisma.tasks.update({ where: { task_id: t.body.task_id }, data: { stage: 'in_progress', started_at: new Date(Date.now() - 2 * 86_400_000) } });
    await prisma.tasks.update({ where: { task_id: t.body.task_id }, data: { stage: 'requested' } });
    await prisma.tasks.update({
      where: { task_id: t.body.task_id },
      data: { stage: 'completed', completed_at: new Date(), completed_by: pmEmpId, self_approved: true },
    });
    await prisma.activity_logs.createMany({
      data: [
        {
          entity_type: 'TASK',
          entity_id: t.body.task_id,
          event: 'stage_changed',
          summary: 'Started',
          details: { from_stage: 'assigned', to_stage: 'in_progress' },
          performed_by: pmEmpId,
          performed_at: new Date(Date.now() - 2 * 86_400_000),
        },
        {
          entity_type: 'TASK',
          entity_id: t.body.task_id,
          event: 'approved',
          summary: 'Done',
          details: { from_stage: 'requested', to_stage: 'completed' },
          performed_by: pmEmpId,
          performed_at: new Date(Date.now() + 2000),
        },
      ],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns CFD, Created vs Resolved, and Control Chart for members and 403 for outsiders', async () => {
    await http().get(`/projects/${projectId}/reports/cfd`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    await http().get(`/projects/${projectId}/reports/created-vs-resolved`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    await http().get(`/projects/${projectId}/reports/control`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);

    const cfd = await http().get(`/projects/${projectId}/reports/cfd`).set('Authorization', `Bearer ${pmToken}`).expect(200);
    expect(cfd.body.days.length).toBe(30);
    if (cfd.body.days[cfd.body.days.length - 1].completed < 1) {
      const logs = await prisma.activity_logs.findMany({ where: { entity_type: 'TASK' }, orderBy: { log_id: 'desc' }, take: 5 });
      console.error('CFD last 2 days:', JSON.stringify(cfd.body.days.slice(-2)), 'logs:', JSON.stringify(logs, (_, v) => typeof v === 'bigint' ? Number(v) : v));
    }
    expect(cfd.body.days[cfd.body.days.length - 1].completed).toBeGreaterThanOrEqual(1);

    const cvr = await http().get(`/projects/${projectId}/reports/created-vs-resolved`).set('Authorization', `Bearer ${pmToken}`).expect(200);
    expect(cvr.body.granularity).toBe('day');
    expect(cvr.body.total_created).toBeGreaterThanOrEqual(1);
    expect(cvr.body.total_resolved).toBeGreaterThanOrEqual(1);

    const ctrl = await http().get(`/projects/${projectId}/reports/control`).set('Authorization', `Bearer ${pmToken}`).expect(200);
    expect(ctrl.body.issues.length).toBe(1);
    expect(ctrl.body.median_days).toBeGreaterThanOrEqual(1.5);
  });
});
