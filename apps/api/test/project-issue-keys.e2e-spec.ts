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

/** Jira-style keys: a project gets a key (PWA) and its issues and sub-tasks are numbered PWA-1, PWA-2, ... */
describe('Project issue keys (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';
  const ts = Date.now();
  const key = `K${String(ts).slice(-7)}`;

  let adminEmpId = 0;
  let pmEmpId = 0;
  let adminToken = '';
  let pmToken = '';
  let projectId = 0;
  let secondProjectId = 0;
  let taskTypeId = 0;
  let categoryCode = '';
  const createdTaskIds: number[] = [];

  const http = () => request(app.getHttpServer());
  const login = async (email: string) =>
    (await http().post('/auth/login').send({ email, password: TEST_PASSWORD }).expect(200)).body.access_token as string;

  const projectBody = (extra: Record<string, unknown>) => ({
    project_type: 'client',
    category: categoryCode,
    start_date: '2026-01-01',
    deadline: '2027-01-01',
    project_manager_id: pmEmpId,
    member_ids: [],
    ...extra,
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    let ip = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.97.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = await prisma.departments.create({ data: { name: `Key_E2E_Dep_${ts}`, is_active: true } });
    const adminRole = await prisma.roles.create({ data: { role_name: `Admin_KEY_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true } });
    const staffRole = await prisma.roles.create({ data: { role_name: `Staff_KEY_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } });
    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep.dep_id,
          role_id: roleId,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash: hash } });
      return emp.emp_id;
    };
    adminEmpId = await createUser('KEY Admin', `key_admin_${ts}@vernoxy.com`, adminRole.role_id);
    pmEmpId = await createUser('KEY PM', `key_pm_${ts}@vernoxy.com`, staffRole.role_id);
    adminToken = await login(`key_admin_${ts}@vernoxy.com`);
    pmToken = await login(`key_pm_${ts}@vernoxy.com`);

    const fit = await prisma.master_lookup.findFirst({ where: { lookup_type: 'service_fit', is_active: true, deleted_at: null } });
    categoryCode = fit?.code ?? '';
    const taskType = await prisma.master_lookup.findFirst({ where: { lookup_type: 'task_type', is_active: true, deleted_at: null } });
    taskTypeId = taskType?.lookup_id ?? 1;
  }, 90000);

  afterAll(async () => {
    try {
      const now = new Date();
      if (createdTaskIds.length) {
        await prisma.tasks.updateMany({ where: { task_id: { in: createdTaskIds }, deleted_at: null }, data: { deleted_at: now, deleted_by: adminEmpId } });
      }
      const ids = [projectId, secondProjectId].filter(Boolean);
      if (ids.length) {
        await prisma.project_members.updateMany({ where: { project_id: { in: ids }, deleted_at: null }, data: { deleted_at: now } });
        await prisma.projects.updateMany({ where: { project_id: { in: ids }, deleted_at: null }, data: { deleted_at: now, deleted_by: adminEmpId } });
      }
    } finally {
      if (app) await app.close();
    }
  }, 120000);

  it('suggests and checks keys, and refuses a taken or malformed one', async () => {
    expect(categoryCode).not.toBe('');
    const suggested = await http().get('/projects/key-check').query({ name: 'Pulse Web App' }).set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(suggested.body.key).toMatch(/^PWA\d*$/);
    expect(suggested.body.available).toBe(true);

    await http().get('/projects/key-check').query({ name: 'x' }).set('Authorization', `Bearer ${pmToken}`).expect(403);

    const created = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(projectBody({ project_name: `Key Project ${ts}`, project_key: key.toLowerCase() }))
      .expect(201);
    projectId = created.body.project_id;
    expect(created.body.project_key).toBe(key);

    const taken = await http().get('/projects/key-check').query({ key }).set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(taken.body.available).toBe(false);
    expect(taken.body.error).toMatch(/already used/);

    await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(projectBody({ project_name: `Dup Key ${ts}`, project_key: key }))
      .expect(400);
    await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(projectBody({ project_name: `Bad Key ${ts}`, project_key: '9AB' }))
      .expect(400);

    // No key sent: the server picks the suggestion, numbered when taken.
    const auto = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(projectBody({ project_name: `${key} Second` }))
      .expect(201);
    secondProjectId = auto.body.project_id;
    expect(auto.body.project_key).toMatch(/^K[A-Z0-9]{1,9}$/);
    expect(auto.body.project_key).not.toBe(key);
  }, 120000);

  it('numbers issues and sub-tasks per project, in creation order', async () => {
    const newTask = async (pid: number, title: string) => {
      const res = await http()
        .post(`/projects/${pid}/tasks`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ title, task_type_id: taskTypeId, allocated_minutes: 120, assignee_ids: [pmEmpId] })
        .expect(201);
      createdTaskIds.push(res.body.task_id);
      return res.body;
    };

    const first = await newTask(projectId, 'First issue');
    const second = await newTask(projectId, 'Second issue');
    expect(first.task_code).toBe(`${key}-1`);
    expect(second.task_code).toBe(`${key}-2`);

    const sub = await http()
      .post(`/projects/${projectId}/tasks/${first.task_id}/sub-tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ title: 'A sub-task', allocated_minutes: 30, assignee_ids: [pmEmpId] })
      .expect(201);
    const subCode: string = sub.body.sub_task?.task_code ?? sub.body.task_code;
    createdTaskIds.push(sub.body.sub_task?.task_id ?? sub.body.task_id);
    expect(subCode).toBe(`${key}-3`);

    // The other project has its own counter.
    const other = await newTask(secondProjectId, 'Other project issue');
    const otherKey = (await prisma.projects.findUnique({ where: { project_id: secondProjectId } }))!.project_key;
    expect(other.task_code).toBe(`${otherKey}-1`);

    const third = await newTask(projectId, 'Third issue');
    expect(third.task_code).toBe(`${key}-4`);
  }, 120000);
});
