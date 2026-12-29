import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
const request = require('supertest');
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
// Test files stay on this computer, never in the shared Cloudinary account
process.env.STORAGE_DRIVER = 'local';

import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';

const API = '/api/v1/attendance';
const PASSWORD = 'ValidP@ssw0rd123!';
const POLICY_KEY = 'attendance_regularization_policy';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

/** The Indian calendar day n days ago */
const ago = (n: number) => new Date(Date.now() + 330 * 60000 - n * 86400000).toISOString().slice(0, 10);
const at = (day: string, t: string) => new Date(`${day}T${t}:00+05:30`);

describe('Attendance regularization: employee, manager, HR (e2e)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  let oldPolicy: string | null = null;
  const id: Record<string, number> = {};
  const token: Record<string, string> = {};

  const call = (who: string, method: 'get' | 'post' | 'put', url: string) =>
    request(app.getHttpServer())[method](`${API}${url}`).set('Authorization', `Bearer ${token[who]}`);
  const raise = (who: string, body: object) => call(who, 'post', '/regularizations').send({ reason: 'Forgot to Punch', ...body });
  const code = (res: any) => res.body.errors?.[0]?.code;
  const setPolicy = (p: object = {}) =>
    call('admin', 'put', '/settings/regularization-policy')
      .send({ monthly_limit: 0, past_days_limit: 0, approval_flow: 'manager_hr', note_required: false, attachment_required: false, ...p })
      .expect(200);
  const openDay = (empId: number, day: string, breaks: Array<[string, string | null]> = []) =>
    prisma.attendance_days.create({
      data: {
        emp_id: empId, work_date: new Date(day), check_in_at: at(day, '09:30'), day_status: 'incomplete',
        attendance_breaks: { create: breaks.map(([s, e]) => ({ started_at: at(day, s), ended_at: e ? at(day, e) : null, break_type: 'Tea Break' })) },
      },
    });

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    let n = 0;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.77.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const ts = Date.now();
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = (await prisma.departments.findFirst({ where: { name: 'Engineering_E2E', deleted_at: null } }))
      ?? (await prisma.departments.create({ data: { name: 'Engineering_E2E', is_active: true } }));
    const role = async (is_admin: boolean) =>
      (await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin, deleted_at: null } }))
      ?? (await prisma.roles.create({ data: { role_name: `REG_${is_admin}_${ts}`, dep_id: dep.dep_id, is_admin, is_active: true } }));
    const [adminRole, staffRole] = [await role(true), await role(false)];
    for (const who of ['admin', 'manager', 'emp', 'emp2', 'outsider']) {
      const email = `reg_${who}_${ts}@vernoxy.com`;
      const e = await prisma.employees.create({
        data: {
          name: `REG ${who}`, email, mob: `+9193${Math.floor(10000000 + Math.random() * 90000000)}`, dep_id: dep.dep_id,
          role_id: who === 'admin' ? adminRole.role_id : staffRole.role_id, status: 'Active', joining_date: new Date('2026-01-01'),
          reporting_manager: who.startsWith('emp') ? id.manager : null,
        },
      });
      id[who] = e.emp_id;
      await prisma.employee_credentials.create({ data: { emp_id: e.emp_id, password_hash: hash } });
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
      token[who] = res.body.access_token;
      expect(token[who]).toBeTruthy();
    }
    oldPolicy = (await prisma.app_settings.findFirst({ where: { setting_key: POLICY_KEY, deleted_at: null } }))?.setting_value ?? null;
    await setPolicy();
  });

  afterAll(async () => {
    if (prisma) {
      if (oldPolicy) await prisma.app_settings.updateMany({ where: { setting_key: POLICY_KEY }, data: { setting_value: oldPolicy } });
      else await prisma.app_settings.updateMany({ where: { setting_key: POLICY_KEY, deleted_at: null }, data: { deleted_at: new Date() } });
    }
    await app?.close();
  });

  it('forgot to clock out with a break still running: manager, then HR, then the day is right', async () => {
    const day = ago(2);
    const row = await openDay(id.emp, day, [['13:00', '14:00'], ['18:00', null]]);
    const month = await call('emp', 'get', `/me/dashboard?month=${day.slice(0, 7)}`).expect(200);
    expect(month.body.month.days.find((d: any) => d.date === day)).toMatchObject({ state: 'incomplete', production_minutes: 0 });

    const body = { work_date: day, request_type: 'Missing Clock Out', requested_check_out_at: '18:30' };
    const made = (await raise('emp', body).expect(201)).body;
    expect(made.approvals.map((a: any) => [a.levelName, a.approverId, a.action])).toEqual([
      ['Reporting Manager', id.manager, 'pending'], ['HR', null, 'pending'],
    ]);
    expect(made).toMatchObject({ pendingWith: 'REG manager', canDecide: false });
    expect(new Date(made.currentCheckInAt)).toEqual(at(day, '09:30'));
    expect(code(await raise('emp', body).expect(409))).toBe('DUPLICATE_REQUEST');

    const url = `/regularizations/${made.correctionId}`;
    await call('outsider', 'get', url).expect(404);
    await call('outsider', 'post', `${url}/approve`).send({}).expect(404);
    await call('emp', 'post', `${url}/approve`).send({}).expect(400);

    const queue = (await call('manager', 'get', '/regularizations?scope=team&tab=pending').expect(200)).body;
    expect(queue.map((r: any) => r.correctionId)).toEqual([made.correctionId]);
    expect(queue[0]).toMatchObject({ canDecide: true, pendingWith: 'REG manager' });

    const first = (await call('manager', 'post', `${url}/approve`).send({ comment: 'ok' }).expect(200)).body;
    expect(first).toMatchObject({ status: 'pending', pendingWith: 'HR', canDecide: false });
    expect((await prisma.attendance_days.findUnique({ where: { attendance_id: row.attendance_id } }))!.check_out_at).toBeNull();
    expect(code(await call('manager', 'post', `${url}/approve`).send({}).expect(409))).toBe('NOT_YOUR_TURN');

    await call('admin', 'post', `${url}/approve`).send({}).expect(200);
    const after = await prisma.attendance_days.findUnique({ where: { attendance_id: row.attendance_id }, include: { attendance_breaks: true } });
    // 9 hours in the office, 1 hour lunch and the last half hour on a break
    expect(after).toMatchObject({ break_minutes: 90, production_minutes: 450, is_regularized: true, regularization_id: made.correctionId });
    expect(after!.check_out_at).toEqual(at(day, '18:30'));
    expect(after!.attendance_breaks.every((b) => b.ended_at)).toBe(true);
    expect(code(await call('admin', 'post', `${url}/reject`).send({ comment: 'no' }).expect(409))).toBe('INVALID_STATE');
  });

  it('a manager can reject, and HR is no longer asked', async () => {
    const day = ago(3);
    const made = (await raise('emp', { work_date: day, request_type: 'Both Clock In & Out', requested_check_in_at: '09:30', requested_check_out_at: '18:30' }).expect(201)).body;
    const done = (await call('manager', 'post', `/regularizations/${made.correctionId}/reject`).send({ comment: 'You were on site' }).expect(200)).body;
    expect(done.status).toBe('rejected');
    expect(done.approvals.map((a: any) => a.action)).toEqual(['rejected', 'cancelled']);
    expect(await prisma.attendance_days.count({ where: { emp_id: id.emp, work_date: new Date(day) } })).toBe(0);
  });

  it('keeps the age and monthly limits for employees but not for HR', async () => {
    await setPolicy({ past_days_limit: 5, monthly_limit: 1 });
    const both = { request_type: 'Both Clock In & Out', requested_check_in_at: '09:30', requested_check_out_at: '18:30' };
    expect(code(await raise('emp2', { ...both, work_date: ago(6) }).expect(422))).toBe('TOO_OLD');
    await raise('emp2', { ...both, work_date: ago(1) }).expect(201);
    // Another day of the same month, whichever side of yesterday it falls
    const other = ago(2).slice(0, 7) === ago(1).slice(0, 7) ? ago(2) : ago(0);
    const second = await raise('emp2', { request_type: 'Missing Clock In', requested_check_in_at: '00:01', work_date: other }).expect(422);
    expect(code(second)).toBe('MONTHLY_LIMIT');
    await raise('admin', { ...both, emp_id: id.emp2, work_date: ago(20) }).expect(201);
    await raise('outsider', { ...both, emp_id: id.emp2, work_date: ago(4) }).expect(403);
    await setPolicy();
  });

  it('refuses a day of a locked payroll', async () => {
    const year = 2001;
    const run = await prisma.payroll_runs.findFirst({ where: { payroll_year: year, payroll_month: 1 } });
    if (!run) {
      await prisma.$executeRaw`
        INSERT INTO payroll_runs (payroll_year, payroll_month, start_date, end_date, status, created_by)
        VALUES (${year}, 1, '2001-01-01', '2001-01-31', 'LOCKED', ${id.admin})`;
    }
    const res = await raise('admin', { emp_id: id.emp, work_date: '2001-01-10', request_type: 'Both Clock In & Out', requested_check_in_at: '09:30', requested_check_out_at: '18:30' }).expect(409);
    expect(code(res)).toBe('PAYROLL_LOCKED');
  });

  it('saves the proof and shows it only to the people involved', async () => {
    const day = ago(4);
    const send = (file: Buffer, name: string) =>
      call('emp', 'post', '/regularizations')
        .field('work_date', day).field('request_type', 'On Duty / Field Work').field('reason', 'Client Visit')
        .field('requested_check_in_at', '10:00').field('requested_check_out_at', '19:00').attach('file', file, name);
    expect(code(await send(Buffer.from('<script>alert(1)</script>'), 'proof.png').expect(422))).toBe('INVALID_FILE');
    const made = (await send(PNG, 'visit.png').expect(201)).body;
    expect(made.attachmentName).toBe('visit.png');
    const open = (who: string) => request(app.getHttpServer()).get(made.attachmentUrl).set('Authorization', `Bearer ${token[who]}`);
    await open('emp').expect(200);
    await open('manager').expect(200);
    await open('admin').expect(200);
    await open('outsider').expect(403);
  });

  it('approves in bulk and says why one was left out', async () => {
    const mine = (await call('emp', 'get', '/regularizations?scope=me&status=pending').expect(200)).body[0];
    const res = (await call('admin', 'post', '/regularizations/bulk-approve').send({ ids: [mine.correctionId, 999999999] }).expect(200)).body;
    expect(res).toMatchObject({ successCount: 1, failedCount: 1 });
    expect(res.failed[0].id).toBe(999999999);
    await call('admin', 'post', '/regularizations/bulk-approve').send({ ids: 'all' }).expect(400);
  });

  it('shows the team to its manager and keeps attendance private from everybody else', async () => {
    // Signing in already clocked everybody in, so the place is chosen afterwards
    await call('emp', 'put', '/me/work-mode').send({ mode: 'moon' }).expect(400);
    expect(code(await call('emp', 'put', '/me/work-mode').send({ mode: 'wfh' }).expect(409))).toBe('REQUEST_NEEDED');
    const wfh = (await call('emp', 'post', '/requests').send({ kind: 'wfh', from_date: ago(0), reason: 'Plumber at home' }).expect(201)).body;
    await call('admin', 'post', `/requests/${wfh.request_id}/approve`).send({}).expect(200);
    const mine = (await call('emp', 'get', `/me/dashboard?month=${ago(0).slice(0, 7)}`).expect(200)).body;
    expect(mine.month.days.find((d: any) => d.date === ago(0)).flags.check_in_mode).toBe('Work From Home');
    const team = (await call('manager', 'get', '/my-team').expect(200)).body;
    expect(team.members.map((m: any) => m.emp_id).sort()).toEqual([id.emp, id.emp2].sort());
    expect(team.members.find((m: any) => m.emp_id === id.emp)).toMatchObject({ state: 'working', check_in_mode: 'Work From Home' });
    expect(team.summary).toMatchObject({ total: 2, in: 2, remote: 1 });
    expect((await call('outsider', 'get', '/my-team').expect(200)).body).toMatchObject({ members: [], pending_approvals: 0 });

    const today = ago(0);
    await call('manager', 'get', `/employees/${id.emp}/dashboard`).expect(200);
    await call('outsider', 'get', `/employees/${id.emp}/dashboard`).expect(403);
    await call('outsider', 'get', `/employees/${id.emp}/days/${today}`).expect(403);
    await call('emp', 'put', '/settings/regularization-policy').send({}).expect(403);
  });
});
