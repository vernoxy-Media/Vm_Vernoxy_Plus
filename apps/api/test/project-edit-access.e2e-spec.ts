import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';

/** The Project Manager edits the details of their own project; handing it over stays with the Admin. */
describe('Edit project details (E2E)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  const ts = Date.now();
  const id: Record<string, number> = {};
  const token: Record<string, string> = {};
  let projectId = 0;

  const patch = (who: string, body: object) =>
    request(app.getHttpServer()).patch(`/projects/${projectId}`).set('Authorization', `Bearer ${token[who]}`).send(body);

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    let ip = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.98.0.${(ip++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const password_hash = await argon2.hash('Password@123', { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const { dep_id } = await prisma.departments.create({ data: { name: `Edit_Dep_${ts}`, is_active: true } });
    const role = async (name: string, is_admin: boolean) =>
      (await prisma.roles.create({ data: { role_name: `${name}_${ts}`, dep_id, is_admin, is_active: true } })).role_id;
    const adminRole = await role('EditAdmin', true);
    const staffRole = await role('EditStaff', false);
    for (const who of ['admin', 'pm', 'member', 'joiner']) {
      const email = `edit_${who}_${ts}@vernoxy.com`;
      const emp = await prisma.employees.create({
        data: { name: `Edit ${who}`, email, mob: `+9198${Math.floor(10000000 + Math.random() * 90000000)}`, dep_id, role_id: who === 'admin' ? adminRole : staffRole, status: 'Active', joining_date: new Date('2026-01-01') },
      });
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash } });
      id[who] = emp.emp_id;
      const res = await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'Password@123' }).expect(200);
      token[who] = res.body.access_token;
    }
    const p = await prisma.projects.create({
      data: {
        project_no: `PRJ-ED-${ts.toString().slice(-6)}`, project_name: 'Before', project_type: 'client', category: 'Web', project_status: 'in_progress',
        start_date: new Date('2026-01-01'), deadline: new Date('2027-01-01'), project_manager_id: id.pm, created_by: id.admin,
      } as never,
    });
    projectId = p.project_id;
    await prisma.project_members.createMany({
      data: [{ project_id: projectId, employee_id: id.pm, role_in_project: 'manager' }, { project_id: projectId, employee_id: id.member, role_in_project: 'member' }] as never,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lets the Project Manager change name, dates, description and team', async () => {
    const res = await patch('pm', {
      project_name: 'After', description: 'New scope', start_date: '2026-02-01', deadline: '2027-03-31', category: 'Web',
      member_ids: [id.member, id.joiner], tech_frontend: 'React',
    }).expect(200);
    expect(res.body).toMatchObject({ project_name: 'After', description: 'New scope', tech_frontend: 'React', project_manager_id: id.pm });
    const members = await prisma.project_members.findMany({ where: { project_id: projectId, deleted_at: null } });
    expect(members.map((m) => m.employee_id).sort()).toEqual([id.pm, id.member, id.joiner].sort());
  });

  it('keeps the handover and the status out of this form for the Project Manager', async () => {
    await patch('pm', { project_manager_id: id.joiner }).expect(403);
    await patch('pm', { project_status: 'delivered' }).expect(400);
    await patch('pm', { category: 'no_such_category' }).expect(400);
    // The same values as saved are not a change
    await patch('pm', { project_manager_id: id.pm, project_status: 'in_progress' }).expect(200);
    const p = await prisma.projects.findUniqueOrThrow({ where: { project_id: projectId } });
    expect(p).toMatchObject({ project_manager_id: id.pm, project_status: 'in_progress', project_name: 'After' });
  });

  it('refuses a team member, and lets the Admin hand the project over', async () => {
    await patch('member', { project_name: 'Hacked' }).expect(403);
    await patch('admin', { project_manager_id: id.joiner }).expect(200);
    await patch('pm', { project_name: 'Not mine now' }).expect(403);
    await patch('joiner', { project_name: 'Mine now' }).expect(200);
  });
});
