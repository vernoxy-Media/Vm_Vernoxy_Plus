import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { LeaveBalanceService } from '../src/modules/leave/application/services/leave-balance.service';
import { LeaveCoreService } from '../src/modules/leave/application/services/leave-core.service';
import { LeaveService } from '../src/modules/leave/application/services/leave.service';

/** January leave, asked for and approved in December, before the credit of the new year exists. */
describe('Leave in the next leave year (e2e)', () => {
  jest.setTimeout(120000);
  const prisma = new PrismaService();
  const core = new LeaveCoreService(prisma);
  const balances = new LeaveBalanceService(prisma, core);
  const leave = new LeaveService(prisma, core, balances, { notify: jest.fn().mockResolvedValue(undefined) } as never);
  const run = Date.now().toString(36);
  let emp: number;
  let admin: number;
  let sick: number;
  let casual: number;
  const on = (day: string) => jest.setSystemTime(new Date(`${day}T06:00:00Z`));
  const ask = (leave_type_id: number, from_date: string, to_date = from_date) => ({ leave_type_id, from_date, to_date, duration: 'FULL_DAY' as const });

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    await prisma.$connect();
    const dep = await prisma.departments.create({ data: { name: `Leave-${run}` } });
    const role = await prisma.roles.create({ data: { role_name: `LeaveAdmin-${run}`, dep_id: dep.dep_id, is_admin: true } });
    const policy = await prisma.leave_policies.findFirstOrThrow({ where: { name: 'Standard Leave Policy' } });
    const mk = async (name: string, role_id: number | null) =>
      (await prisma.employees.create({ data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id: dep.dep_id, role_id, leave_policy_id: policy.policy_id, joining_date: new Date('2025-01-01') } as never })).emp_id;
    emp = await mk('leaver', null);
    admin = await mk('leave-admin', role.role_id);
    const type = async (code: string) => (await prisma.leave_types.findFirstOrThrow({ where: { code } })).leave_type_id;
    sick = await type('SL');
    casual = await type('CL');
    // Only the date is moved; the timers the database driver needs stay real.
    jest.useFakeTimers({ doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  });

  afterAll(async () => {
    jest.useRealTimers();
    await prisma.$disconnect();
  });

  it('counts only the monthly days credited by then, and opens 60 days ahead', async () => {
    on('2026-12-10');
    const viewer = { empId: emp, isAdmin: false };
    expect((await leave.preview(viewer, ask(casual, '2027-01-07') as never)).errors).toEqual([]);
    expect((await leave.preview(viewer, ask(casual, '2027-01-07', '2027-01-08') as never)).errors.map((e) => e.code)).toContain('NOT_ENOUGH_BALANCE');
    const early = await leave.preview(viewer, ask(casual, '2027-03-01') as never);
    expect(early.errors[0]).toMatchObject({ code: 'NEXT_YEAR' });
  });

  it('is applied for and approved in December against the credit of January', async () => {
    on('2026-12-10');
    const viewer = { empId: emp, isAdmin: false };
    const p = await leave.preview(viewer, ask(sick, '2027-01-04', '2027-01-05') as never);
    expect(p.errors).toEqual([]);
    expect(p).toMatchObject({ leave_days: 2, available: 6, balance_after: 4, expected_credit: 6 });

    const made = await leave.applyLeave(emp, { ...ask(sick, '2027-01-04', '2027-01-05'), reason: 'Planned treatment' } as never);
    const shown = (await leave.getMyLeaveOverview(emp)).requests.map((r: { request_no: string }) => r.request_no);
    expect(shown).toContain(made.request_no);
    // The five days more would not fit any longer
    expect((await leave.preview(viewer, ask(sick, '2027-01-11', '2027-01-15') as never)).errors.map((e) => e.code)).toContain('NOT_ENOUGH_BALANCE');

    const done = await leave.approveLeaveRequest(made.request_id, admin, {} as never);
    expect(done.balance).toMatchObject({ available: 4, expected_credit: 6 });

    on('2027-01-01');
    await balances.runCreditsForEmployee(emp);
    expect((await balances.ensureRow(prisma, emp, sick, 2027)).available).toBe(4);
  });
});
