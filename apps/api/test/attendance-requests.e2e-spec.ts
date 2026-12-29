import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
const request = require('supertest');
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
process.env.STORAGE_DRIVER = 'local';

import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { AttendanceJob } from '../src/modules/attendance/infrastructure/jobs/attendance.job';
import { PayrollCalculationService } from '../src/modules/payroll/application/services/payroll-calculation.service';

const API = '/api/v1/attendance';
const PASSWORD = 'ValidP@ssw0rd123!';
const RULES_KEY = 'attendance_rules';
const ago = (n: number) => new Date(Date.now() + 330 * 60000 - n * 86400000).toISOString().slice(0, 10);
const at = (day: string, t: string) => new Date(`${day}T${t}:00+05:30`);

describe('Attendance requests, roster, register edit, penalties, geofence and devices (e2e)', () => {
  jest.setTimeout(120000);
  let app: INestApplication;
  let prisma: PrismaService;
  let oldRules: string | null = null;
  let shiftId = 0;
  const id: Record<string, number> = {};
  const token: Record<string, string> = {};
  const ts = Date.now();

  const call = (who: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string) =>
    request(app.getHttpServer())[method](`${API}${url}`).set('Authorization', `Bearer ${token[who]}`);
  const code = (res: any) => res.body.errors?.[0]?.code;
  const ask = (who: string, body: object) => call(who, 'post', '/requests').send({ reason: 'Client visit', ...body });
  const setRules = (rules: object = {}) =>
    call('admin', 'put', '/admin/rules').send({ rules: { past_days_limit: 0, partial_day: { monthly_limit: 0 }, ...rules } });
  /** A working day whatever the calendar says */
  const rostered = (empId: number, day: string) =>
    prisma.$executeRaw`INSERT INTO attendance_shift_roster (emp_id, work_date, shift_id) VALUES (${empId}, ${day}::date, ${shiftId}) ON CONFLICT DO NOTHING`;
  const day = (empId: number, d: string) =>
    prisma.attendance_days.findFirst({ where: { emp_id: empId, work_date: new Date(d), deleted_at: null }, include: { attendance_breaks: { where: { deleted_at: null }, orderBy: { started_at: 'asc' } } } });
  const worked = async (empId: number, d: string, from: string, to: string, minutes: number, status = 'present') =>
    prisma.attendance_days.create({ data: { emp_id: empId, work_date: new Date(d), check_in_at: at(d, from), check_out_at: at(d, to), production_minutes: minutes, day_status: status } });
  const login = async (who: string) => {
    const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: `req_${who}_${ts}@vernoxy.com`, password: PASSWORD }).expect(200);
    token[who] = res.body.access_token;
  };
  const make = async (who: string, role: number, dep: number, hash: string) => {
    const e = await prisma.employees.create({
      data: {
        name: `REQ ${who}`, email: `req_${who}_${ts}@vernoxy.com`, mob: `+9192${Math.floor(10000000 + Math.random() * 90000000)}`, dep_id: dep, role_id: role,
        status: 'Active', joining_date: new Date('2020-01-01'), reporting_manager: who.startsWith('emp') ? id.manager : null, salary: 31000,
      },
    });
    id[who] = e.emp_id;
    await prisma.employee_credentials.create({ data: { emp_id: e.emp_id, password_hash: hash } });
  };

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    let n = 0;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.78.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = (await prisma.departments.findFirst({ where: { name: 'Engineering_E2E', deleted_at: null } })) ?? (await prisma.departments.create({ data: { name: 'Engineering_E2E', is_active: true } }));
    const role = async (is_admin: boolean) =>
      (await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin, deleted_at: null } })) ??
      (await prisma.roles.create({ data: { role_name: `REQ_${is_admin}_${ts}`, dep_id: dep.dep_id, is_admin, is_active: true } }));
    const [adminRole, staffRole] = [await role(true), await role(false)];
    await make('manager', staffRole.role_id, dep.dep_id, hash);
    await Promise.all(['admin', 'emp', 'emp2', 'emp3', 'outsider'].map((who) => make(who, who === 'admin' ? adminRole.role_id : staffRole.role_id, dep.dep_id, hash)));
    await Promise.all(['admin', 'manager', 'emp', 'outsider'].map(login));

    const shift = await prisma.attendance_shifts.create({
      data: {
        shift_code: `RQ${String(ts).slice(-8)}`, shift_name: `REQ shift ${ts}`, start_time: new Date('1970-01-01T10:00:00Z'), end_time: new Date('1970-01-01T19:00:00Z'), full_day_hours: 8, half_day_hours: 4,
        late_arrival_grace_minutes: 10, early_exit_grace_minutes: 10, break_duration_minutes: 60, is_active: true,
      } as any,
    });
    shiftId = shift.shift_id;
    oldRules = (await prisma.app_settings.findFirst({ where: { setting_key: RULES_KEY, deleted_at: null } }))?.setting_value ?? null;
    await setRules().expect(200);
  });

  afterAll(async () => {
    if (prisma) {
      if (oldRules) await prisma.app_settings.updateMany({ where: { setting_key: RULES_KEY }, data: { setting_value: oldRules } });
      else await prisma.app_settings.updateMany({ where: { setting_key: RULES_KEY, deleted_at: null }, data: { deleted_at: new Date() } });
      if (shiftId) {
        await prisma.$executeRaw`DELETE FROM attendance_shift_roster WHERE shift_id = ${shiftId}`;
        await prisma.attendance_shifts.update({ where: { shift_id: shiftId }, data: { is_active: false, deleted_at: new Date() } });
      }
      await prisma.$executeRaw`UPDATE attendance_locations SET is_active = false, deleted_at = now() WHERE name LIKE 'REQ %'`;
    }
    await app?.close();
  });

  it('work from home: employee asks, manager and HR approve, and today is marked', async () => {
    expect(code(await call('emp', 'put', '/me/work-mode').send({ mode: 'wfh' }).expect(409))).toBe('REQUEST_NEEDED');
    const made = (await ask('emp', { kind: 'wfh', from_date: ago(0), to_date: ago(-1) }).expect(201)).body;
    expect(made).toMatchObject({ status: 'pending', pending_with: 'REQ manager', can_decide: false, can_cancel: true });
    expect(made.request_no).toMatch(/^REQ-\d+$/);
    expect(code(await ask('emp', { kind: 'remote', from_date: ago(-1) }).expect(409))).toBe('DUPLICATE_REQUEST');

    const url = `/requests/${made.request_id}`;
    await call('outsider', 'get', url).expect(404);
    await call('outsider', 'post', `${url}/approve`).send({}).expect(404);
    expect(code(await call('emp', 'post', `${url}/approve`).send({}).expect(400))).toBe('SELF_APPROVAL_FORBIDDEN');
    expect((await call('manager', 'get', '/my-team').expect(200)).body).toMatchObject({ pending_requests: 1 });
    const queue = (await call('manager', 'get', '/requests?scope=team&status=pending').expect(200)).body;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ request_id: made.request_id, can_decide: true });

    expect((await call('manager', 'post', `${url}/approve`).send({}).expect(200)).body).toMatchObject({ status: 'pending', pending_with: 'HR' });
    expect((await day(id.emp, ago(0)))!.check_in_mode).toBe('Web');
    expect((await call('admin', 'post', `${url}/approve`).send({ comment: 'fine' }).expect(200)).body.status).toBe('approved');
    expect((await day(id.emp, ago(0)))!.check_in_mode).toBe('Work From Home');
    const month = (await call('emp', 'get', `/me/dashboard?month=${ago(0).slice(0, 7)}`).expect(200)).body;
    expect(month.month.days.find((d: any) => d.date === ago(0)).flags).toMatchObject({ check_in_mode: 'Work From Home', requests: [expect.objectContaining({ kind: 'wfh', status: 'approved' })] });
    expect(month.week_shifts).toHaveLength(7);
    expect(code(await call('emp', 'post', `${url}/cancel`).expect(409))).toBe('ALREADY_STARTED');
    expect((await call('emp', 'get', '/requests/policy').expect(200)).body).toMatchObject({ today_place: 'wfh', needs_location: false });
    const told = await prisma.notifications.findMany({ where: { recipient_id: id.emp, kind: { startsWith: 'attendance_request_' } } });
    expect(told.map((t) => t.kind).sort()).toEqual(['attendance_request_approved', 'attendance_request_moved']);
  });

  it('partial day: the late arrival is excused and the day counts as full', async () => {
    const d = ago(3);
    await rostered(id.emp, d);
    await worked(id.emp, d, '11:30', '18:00', 6 * 60 + 30, 'half_day');
    const before = (await call('admin', 'get', `/register?date=${d}`).expect(200)).body.records.find((r: any) => r.emp_id === id.emp);
    expect(before).toMatchObject({ is_late: true, late_minutes: 90, status: 'Half Day' });
    expect(code(await ask('emp', { kind: 'partial_day', from_date: d, partial_kind: 'late_arrival', minutes: 300 }).expect(422))).toBe('MINUTES_MAX');
    const r = (await ask('emp', { kind: 'partial_day', from_date: d, partial_kind: 'late_arrival', minutes: 90 }).expect(201)).body;
    await call('admin', 'post', `/requests/${r.request_id}/approve`).send({}).expect(200);
    expect(await day(id.emp, d)).toMatchObject({ day_status: 'present', production_minutes: 390 });
    const after = (await call('admin', 'get', `/register?date=${d}`).expect(200)).body.records.find((x: any) => x.emp_id === id.emp);
    expect(after).toMatchObject({ is_late: false, late_minutes: 0, status: 'Present', edited: true });
  });

  it('on duty: approved past days are filled in, and a rejected request changes nothing', async () => {
    const d = ago(5);
    await rostered(id.emp, d);
    const no = (await ask('emp', { kind: 'on_duty', from_date: d, place: 'Client office, Vapi' }).expect(201)).body;
    await call('manager', 'post', `/requests/${no.request_id}/reject`).send({}).expect(400);
    expect((await call('manager', 'post', `/requests/${no.request_id}/reject`).send({ comment: 'Not planned' }).expect(200)).body).toMatchObject({ status: 'rejected', decision_note: 'Not planned' });
    expect(await day(id.emp, d)).toBeNull();
    const yes = (await ask('emp', { kind: 'on_duty', from_date: d }).expect(201)).body;
    await call('admin', 'post', '/requests/bulk-approve').send({ ids: [yes.request_id, 999999999] }).expect(200).expect((r: any) => expect(r.body).toMatchObject({ successCount: 1, failedCount: 1 }));
    const row = (await day(id.emp, d))!;
    expect(row).toMatchObject({ check_in_mode: 'On Duty', day_status: 'present', check_in_at: at(d, '10:00'), check_out_at: at(d, '19:00') });
    expect(row.production_minutes).toBeGreaterThanOrEqual(480);
  });

  it('overtime: only what was worked, and it reaches payroll as a proposal', async () => {
    const d = ago(2);
    await rostered(id.emp, d);
    await worked(id.emp, d, '10:00', '21:00', 10 * 60);
    const days = (await call('emp', 'get', '/requests/overtime/days').expect(200)).body;
    expect(days.find((x: any) => x.date === d)).toMatchObject({ overtime_minutes: 120, request_status: null });
    expect(code(await ask('emp', { kind: 'overtime', from_date: d, minutes: 180 }).expect(422))).toBe('TOO_MUCH_OVERTIME');
    const r = (await ask('emp', { kind: 'overtime', from_date: d, minutes: 120 }).expect(201)).body;
    await call('admin', 'post', `/requests/${r.request_id}/approve`).send({}).expect(200);

    await prisma.$executeRaw`
      INSERT INTO employee_pay_policies (emp_id, ot_eligible, ot_rate_type, ot_multiplier) VALUES (${id.emp}, true, 'MULTIPLIER', 2) ON CONFLICT (emp_id) DO NOTHING`;
    const [run] = await prisma.$queryRaw<any[]>`SELECT status::text AS status FROM payroll_runs WHERE payroll_year = ${Number(d.slice(0, 4))} AND payroll_month = ${Number(d.slice(5, 7))}`;
    if (run && run.status !== 'DRAFT') return;
    // The test database holds hundreds of old test employees: this payroll service sees only this one
    const only = new Proxy(prisma as any, {
      get(target, key) {
        const v = target[key];
        if (key !== '$queryRaw') return typeof v === 'function' ? v.bind(target) : v;
        return async (sql: any, ...values: any[]) => {
          const rows = await target.$queryRaw(sql, ...values);
          return Array.isArray(sql) && sql.join('').includes('primary_dep_name') ? rows.filter((x: any) => x.emp_id === id.emp) : rows;
        };
      },
    });
    const payroll = Object.create(app.get(require('../src/modules/payroll/application/services/payroll.service').PayrollService));
    payroll.prisma = only;
    await payroll.startOrCalculatePayroll(Number(d.slice(0, 4)), Number(d.slice(5, 7)), id.admin);
    const [entry] = await prisma.$queryRaw<any[]>`
      SELECT status::text AS status, proposed_hours::float8 AS hours, hourly_rate::float8 AS rate, ot_multiplier::float8 AS times FROM payroll_ot_entries WHERE emp_id = ${id.emp} AND attendance_date = ${d}::date`;
    expect(entry).toMatchObject({ status: 'PENDING', hours: 2, times: 2 });
    expect(entry.rate).toBeGreaterThan(0);
  });

  it('roster: a manager plans the own team, and the planned shift and day off count', async () => {
    const [on, off] = [ago(-2), ago(-3)];
    await call('outsider', 'post', '/admin/roster').send({ emp_ids: [id.emp2], dates: [on], set: 'off' }).expect(403);
    await call('manager', 'post', '/admin/roster').send({ emp_ids: [id.outsider], dates: [on], set: 'off' }).expect(403);
    expect(code(await call('manager', 'post', '/admin/roster').send({ emp_ids: [id.emp2], dates: [ago(1)], set: 'off' }).expect(422))).toBe('PAST_DAY');
    expect((await call('manager', 'post', '/admin/roster').send({ emp_ids: [id.emp2, id.emp3], dates: [on], set: 'shift', shift_id: shiftId }).expect(200)).body).toEqual({ saved: 2 });
    await call('manager', 'post', '/admin/roster').send({ emp_ids: [id.emp2], dates: [off], set: 'off' }).expect(200);
    const sheet = (await call('manager', 'get', `/admin/roster?from=${on}&to=${off}`).expect(200)).body;
    expect(sheet.rows.map((r: any) => r.emp_id).sort()).toEqual([id.emp, id.emp2, id.emp3].sort());
    const mine = sheet.rows.find((r: any) => r.emp_id === id.emp2).days;
    expect(mine[0]).toMatchObject({ date: on, shift_id: shiftId, start: '10:00', end: '19:00', is_off: false, rostered: true });
    expect(mine[1]).toMatchObject({ date: off, is_off: true, rostered: true });
    await call('manager', 'post', '/admin/roster').send({ emp_ids: [id.emp2], dates: [off], set: 'usual' }).expect(200);
    const again = (await call('manager', 'get', `/admin/roster?from=${off}&to=${off}`).expect(200)).body;
    expect(again.rows.find((r: any) => r.emp_id === id.emp2).days[0].rostered).toBe(false);
  });

  it('register edit: writes the day, keeps the history and refuses what is not allowed', async () => {
    const d = ago(6);
    await rostered(id.emp2, d);
    const url = `/admin/day/${id.emp2}/${d}`;
    await call('manager', 'put', url).send({ check_in: '10:00', check_out: '19:00', reason: 'x' }).expect(403);
    await call('admin', 'put', url).send({ check_in: '10:00', check_out: '19:00' }).expect(400);
    await call('admin', 'put', `/admin/day/${id.admin}/${d}`).send({ check_in: '10:00', check_out: '19:00', reason: 'mine' }).expect(403);
    expect(code(await call('admin', 'put', url).send({ check_in: '10:00', check_out: '09:00', reason: 'typo' }).expect(422))).toBe('OUT_BEFORE_IN');
    expect(code(await call('admin', 'put', url).send({ check_in: '10:00', reason: 'typo' }).expect(422))).toBe('CHECK_OUT_REQUIRED');
    const twoBreaks = [{ start: '13:00', end: '14:00' }, { start: '13:30', end: '15:00' }];
    expect(code(await call('admin', 'put', url).send({ check_in: '10:00', check_out: '19:00', breaks: twoBreaks, reason: 'typo' }).expect(422))).toBe('BREAK_OVERLAP');
    const saved = (await call('admin', 'put', url).send({ check_in: '10:00', check_out: '19:00', breaks: [{ start: '13:00', end: '14:00', type: 'Lunch Break' }], reason: 'Card was broken' }).expect(200)).body;
    expect(saved.day).toMatchObject({ status: 'present', worked_minutes: 480, break_minutes: 60 });
    await call('admin', 'put', url).send({ check_in: '10:30', check_out: '19:00', reason: 'Guard list says 10:30' }).expect(200);
    const seen = (await call('admin', 'get', url).expect(200)).body;
    expect(seen.edits.map((e: any) => e.reason)).toEqual(['Guard list says 10:30', 'Card was broken']);
    expect(seen.edits[0].before_day.worked_minutes).toBe(480);
    await call('admin', 'put', url).send({ reason: 'Was not here' }).expect(200);
    expect(await day(id.emp2, d)).toBeNull();
    expect(code(await call('admin', 'put', `/admin/day/${id.emp2}/2001-01-10`).send({ check_in: '10:00', check_out: '19:00', reason: 'old' }).expect(409))).toBe('PAYROLL_LOCKED');
  });

  it('late penalty: after the free ones, waived ones stay waived, corrected days lose it, payroll counts it', async () => {
    await call('admin', 'post', '/admin/penalties/run').expect(400);
    await setRules({ penalty: { enabled: true, free_lates: 1, every: 1, days: 0.5, affects_pay: true } }).expect(200);
    // A month of its own, long ago, so nothing else is in it
    const days = ['2025-03-03', '2025-03-04', '2025-03-05'];
    for (const d of days) {
      await rostered(id.emp3, d);
      await worked(id.emp3, d, '11:00', '19:30', 480);
    }
    const run = () => call('admin', 'post', '/admin/penalties/run?month=2025-03').expect(200).then((r: any) => r.body);
    const list = () => call('admin', 'get', '/admin/penalties?month=2025-03').expect(200).then((r: any) => r.body.rows.filter((p: any) => p.emp_id === id.emp3));
    // Other suites can have late days in the same month, so only this person's rows are compared
    expect((await run()).added).toBeGreaterThanOrEqual(2);
    await run();
    const rows = await list();
    expect(rows.map((p: any) => [p.work_date, p.late_minutes, p.days])).toEqual([['2025-03-05', 60, 0.5], ['2025-03-04', 60, 0.5]]);

    const shifts = await prisma.$queryRaw<any[]>`SELECT * FROM attendance_shifts WHERE is_active = true AND deleted_at IS NULL`;
    const pay = () => app.get(PayrollCalculationService).calculateEmployeePayroll({ emp_id: id.emp3, name: 'REQ emp3', status: 'Active', joining_date: new Date('2020-01-01'), salary: 31000, pf: 0 } as any, 2025, 3, {}, [], shifts);
    const paid = async () => Object.fromEntries((await pay()).days.filter((d: any) => days.includes(d.date)).map((d: any) => [d.date, d.paid_as]));
    expect(await paid()).toEqual({ '2025-03-03': 'FULL', '2025-03-04': 'HALF', '2025-03-05': 'HALF' });

    await call('admin', 'post', `/admin/penalties/${rows[1].penalty_id}/waive`).send({ reason: 'Train strike' }).expect(200);
    expect(await paid()).toEqual({ '2025-03-03': 'FULL', '2025-03-04': 'FULL', '2025-03-05': 'HALF' });
    await call('admin', 'put', `/admin/day/${id.emp3}/2025-03-05`).send({ check_in: '10:00', check_out: '19:00', reason: 'Clock was wrong' }).expect(200);
    expect(await run()).toMatchObject({ added: 0, removed: 1 });
    expect((await list()).map((p: any) => p.status)).toEqual(['waived']);
    await setRules().expect(200);
  });

  it('geofence: outside the office is refused, inside is saved, and signing in does not clock in by itself', async () => {
    await call('emp', 'get', '/admin/offices').expect(403);
    const office = (await call('admin', 'post', '/admin/offices').send({ name: `REQ Vapi ${ts}`, latitude: 20.3893, longitude: 72.9106, radius_m: 200 }).expect(201)).body;
    await setRules({ geofence: 'block' }).expect(200);
    await login('emp2');
    expect(await day(id.emp2, ago(0))).toBeNull();
    expect(code(await call('emp2', 'post', '/check-in').send({ mode: 'office' }).expect(409))).toBe('LOCATION_NEEDED');
    expect(code(await call('emp2', 'post', '/check-in').send({ mode: 'office', latitude: 20.41, longitude: 72.93, accuracy: 20 }).expect(409))).toBe('OUTSIDE_OFFICE');
    await call('emp2', 'post', '/check-in').send({ mode: 'office', latitude: 20.3894, longitude: 72.9107, accuracy: 20 }).expect(200);
    const rec = (await call('admin', 'get', `/register?date=${ago(0)}`).expect(200)).body.records.find((r: any) => r.emp_id === id.emp2);
    expect(rec).toMatchObject({ location_check: 'inside', location_name: office.name });
    await call('admin', 'delete', `/admin/offices/${office.location_id}`).expect(400);
    await setRules().expect(200);
    await call('admin', 'delete', `/admin/offices/${office.location_id}`).expect(204);
  });

  it('biometric: only with the key, first in and last out, repeats ignored, corrected days left alone', async () => {
    const dev = (await call('admin', 'post', '/admin/devices').send({ name: `REQ gate ${ts}` }).expect(201)).body;
    const send = (key: string, punches: object[]) => request(app.getHttpServer()).post(`${API}/device/punches`).set('X-Device-Key', key).send({ punches });
    await send('wrong', [{ code: '1', time: `${ago(8)} 10:00:00` }]).expect(401);
    const d = ago(8);
    await rostered(id.emp3, d);
    const punches = ['10:02:00', '10:02:20', '13:00:00', '13:45:00', '19:05:00'].map((t) => ({ code: `D${ts}`, time: `${d} ${t}` }));
    expect((await send(dev.key, [...punches, { code: `D${ts}`, time: 'yesterday' }]).expect(200)).body).toMatchObject({ received: 6, invalid: 1, unmatched: [`D${ts}`], applied: 0 });
    expect((await call('admin', 'put', `/admin/device-codes/${id.emp3}`).send({ code: `D${ts}` }).expect(200)).body).toEqual({ applied: 5 });
    expect(await day(id.emp3, d)).toMatchObject({ source: 'biometric', check_in_at: at(d, '10:02'), check_out_at: at(d, '19:05'), production_minutes: 498, day_status: 'present' });
    expect((await send(dev.key, punches).expect(200)).body).toMatchObject({ duplicates: 5, applied: 0 });

    await call('admin', 'put', `/admin/day/${id.emp3}/${d}`).send({ check_in: '10:00', check_out: '19:00', reason: 'Checked by HR' }).expect(200);
    expect((await call('admin', 'post', '/admin/devices/import').send({ punches: [{ code: `D${ts}`, time: `${d.split('-').reverse().join('-')} 20:00` }] }).expect(200)).body).toMatchObject({ kept: 1, applied: 0 });
    expect((await day(id.emp3, d))!.check_out_at).toEqual(at(d, '19:00'));
    const fresh = (await call('admin', 'post', `/admin/devices/${dev.device_id}/key`).expect(200)).body;
    await send(dev.key, punches).expect(401);
    await send(fresh.key, punches).expect(200);
    await call('admin', 'delete', `/admin/devices/${dev.device_id}`).expect(204);
    await send(fresh.key, punches).expect(401);
  });

  it('reminds once: no clock-in, no clock-out yesterday, waiting approvals', async () => {
    const today = ago(0);
    await rostered(id.emp3, today);
    await rostered(id.emp3, ago(1));
    await prisma.attendance_days.create({ data: { emp_id: id.emp3, work_date: new Date(ago(1)), check_in_at: at(ago(1), '10:00'), day_status: 'incomplete' } });
    const waiting = (await ask('emp', { kind: 'wfh', from_date: ago(-20) }).expect(201)).body;
    await prisma.$executeRaw`UPDATE attendance_requests SET created_at = now() - interval '2 days' WHERE request_id = ${waiting.request_id}`;
    const job = app.get(AttendanceJob);
    await job.reminders(at(today, '11:00'));
    await job.reminders(at(today, '11:10'));
    const kinds = async (who: string) =>
      (await prisma.notifications.findMany({ where: { recipient_id: id[who], kind: { startsWith: 'attendance_reminder_' } } })).map((n) => n.kind).sort();
    expect(await kinds('emp3')).toEqual(['attendance_reminder_in', 'attendance_reminder_missed']);
    expect(await kinds('manager')).toEqual(['attendance_reminder_approvals']);
    expect((await call('emp', 'post', `/requests/${waiting.request_id}/cancel`).expect(200)).body.status).toBe('cancelled');
  });
});
