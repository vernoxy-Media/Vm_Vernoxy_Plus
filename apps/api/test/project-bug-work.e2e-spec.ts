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
import { TaskTimerUseCase } from '../src/modules/tasks/public-api';

describe('Bug pause / resume, on hold and work log (E2E)', () => {
  jest.setTimeout(120_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let timers: TaskTimerUseCase;
  const id: Record<string, number> = {};
  const token: Record<string, string> = {};
  let projectId = 0;
  const PASSWORD = 'Password@123';

  const call = (who: string, method: 'get' | 'post' | 'patch' | 'delete', url: string, body?: object) =>
    request(app.getHttpServer())[method](`/api/v1${url}`).set('Authorization', `Bearer ${token[who]}`).send(body);
  const bugUrl = (bugId: number, rest = '') => `/projects/${projectId}/bugs/${bugId}${rest}`;

  let seq = 0;
  /** A bug assigned to dev and reported by qa, already in the given status through its real moves. */
  const newBug = async (steps: Array<[string, string]> = []) => {
    const bug = await prisma.project_bugs.create({
      data: {
        bug_code: `BW-${Date.now().toString(36)}-${++seq}`, project_id: projectId, title: `Bug ${seq}`, description: 'd', steps_to_reproduce: 's',
        expected_result: 'e', actual_result: 'a', assigned_to: id.dev, reported_by: id.qa, bug_type: 'functional', status: 'ready_for_dev',
      },
    });
    for (const [who, status] of steps) await call(who, 'patch', bugUrl(bug.bug_id, '/status'), { status }).expect(200);
    return bug.bug_id;
  };
  /** Moves the bug's whole history into the past, so that time has gone by. */
  const age = async (bugId: number, minutes: number) => {
    await prisma.$executeRaw`UPDATE activity_logs SET performed_at = performed_at - ${minutes} * interval '1 minute' WHERE entity_type = 'BUG' AND entity_id = ${bugId}`;
    await prisma.$executeRaw`UPDATE project_bugs SET timer_started_at = timer_started_at - ${minutes} * interval '1 minute' WHERE bug_id = ${bugId}`;
  };
  const notes = (who: string, bugId: number, kind: string) => prisma.notifications.count({ where: { recipient_id: id[who], entity_id: bugId, kind } });

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    let ip = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.97.0.${(ip++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['auth/(.*)'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);
    timers = app.get(TaskTimerUseCase, { strict: false });

    const ts = Date.now();
    const password_hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = await prisma.departments.create({ data: { name: `BugWork_${ts}`, is_active: true } });
    const role = await prisma.roles.create({ data: { role_name: `Staff_BW_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } });
    const qaRole = await prisma.roles.create({ data: { role_name: `QA Engineer ${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } });
    for (const who of ['pm', 'dev', 'qa', 'other', 'tester']) {
      const email = `bw_${who}_${ts}@vernoxy.com`;
      const e = await prisma.employees.create({
        data: { name: `BW ${who}`, email, mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`, dep_id: dep.dep_id, role_id: who === 'tester' ? qaRole.role_id : role.role_id, status: 'Active', joining_date: new Date('2026-01-01') },
      });
      await prisma.employee_credentials.create({ data: { emp_id: e.emp_id, password_hash } });
      id[who] = e.emp_id;
      const res = await request(app.getHttpServer()).post('/auth/login').send({ email, password: PASSWORD });
      token[who] = res.body.access_token;
      expect(token[who]).toBeTruthy();
    }
    const p = await prisma.projects.create({
      data: {
        project_no: `PRJ-BW-${String(ts).slice(-6)}`, project_name: 'Bug work', project_type: 'Fixed Price', category: 'Web', project_status: 'in_progress',
        start_date: new Date('2026-01-01'), deadline: new Date('2027-12-01'), project_manager_id: id.pm, created_by: id.pm,
      },
    });
    projectId = p.project_id;
    await prisma.project_members.createMany({
      data: ['dev', 'qa', 'other', 'tester'].map((w) => ({ project_id: projectId, employee_id: id[w], role_in_project: 'developer', created_by: id.pm })),
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('pause stops the clock, resume goes on from there, and the status does not change', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await age(bug, 30);
    const paused = await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'pause' }).expect(200);
    expect(paused.body).toMatchObject({ status: 'dev_in_progress', is_timer_running: false, dev_running_since: null, total_time_minutes: 30 });
    await age(bug, 60); // an hour goes by while it is paused
    expect((await call('dev', 'get', bugUrl(bug)).expect(200)).body.dev_closed_seconds).toBe(paused.body.dev_closed_seconds);

    const resumed = await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'resume' }).expect(200);
    expect(resumed.body).toMatchObject({ is_timer_running: true, total_time_minutes: 30 });
    expect(resumed.body.history.map((h: any) => h.to_status).slice(0, 3)).toEqual(['timer_resumed', 'timer_paused', 'dev_in_progress']);
    await age(bug, 10);
    const sent = await call('dev', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_qa' }).expect(200);
    expect(sent.body).toMatchObject({ is_timer_running: false, total_time_minutes: 40 });
    expect(sent.body.work_logs.map((w: any) => [w.source, w.employee_id, Math.round(w.duration_seconds / 60)])).toEqual([['timer', id.dev, 10], ['timer', id.dev, 30]]);
    const list = await call('dev', 'get', '/projects/my-bugs').expect(200);
    expect(list.body.find((b: any) => b.bug_id === bug)).toMatchObject({ is_timer_running: false, on_hold_at: null });
  });

  it('only whoever has the stage may pause it; a second click is refused', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await call('qa', 'patch', bugUrl(bug, '/timer'), { action: 'pause' }).expect(403);
    await call('other', 'patch', bugUrl(bug, '/timer'), { action: 'pause' }).expect(403);
    const both = await Promise.all([1, 2].map(() => call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'pause' })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await call('pm', 'patch', bugUrl(bug, '/timer'), { action: 'resume' }).expect(200);
    await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'stop' }).expect(400);
    const waiting = await newBug();
    await call('dev', 'patch', bugUrl(waiting, '/timer'), { action: 'resume' }).expect(409);
  });

  it('one timer per person: another bug or a task pauses this one, and the other way round', async () => {
    const first = await newBug([['dev', 'dev_in_progress']]);
    const second = await newBug();
    const started = await call('dev', 'patch', bugUrl(second, '/status'), { status: 'dev_in_progress' }).expect(200);
    expect(started.body.paused_other_bugs.map((b: any) => b.bug_id)).toContain(first);
    expect((await prisma.project_bugs.findUniqueOrThrow({ where: { bug_id: first } }))).toMatchObject({ is_timer_running: false, timer_paused_reason: 'switched', status: 'dev_in_progress' });

    const task = await prisma.tasks.create({
      data: {
        task_code: `BW-T-${Date.now()}`, title: 'Task', priority: 'medium', stage: 'assigned', project_id: projectId, allocated_minutes: 60, source: 'project', created_by: id.pm,
        task_assignees: { create: { employee_id: id.dev, created_by: id.pm } },
      },
    });
    const work = await call('dev', 'post', `/my-tasks/${task.task_id}/work-session`, { action: 'start' });
    expect(work.status).toBeLessThan(300);
    expect(work.body.paused_other_bugs?.map((b: any) => b.bug_id)).toEqual([second]);

    const back = await call('dev', 'patch', bugUrl(second, '/timer'), { action: 'resume' }).expect(200);
    expect(back.body.paused_other_tasks.map((t: any) => t.task_id)).toEqual([task.task_id]);
    const mine = await call('dev', 'get', '/my-timer').expect(200);
    expect(mine.body.running).toEqual([]);
    expect(mine.body.running_bugs.map((b: any) => b.bug_id)).toEqual([second]);
  });

  it('a break pauses the bug and offers it again; punch out pauses without offering', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await timers.pauseForAttendance(id.dev, '', new Date(), 'break');
    let mine = (await call('dev', 'get', '/my-timer').expect(200)).body;
    expect(mine).toMatchObject({ running_bugs: [], resumable: null, resumable_bug: { bug_id: bug, project_id: projectId, reason: 'break' } });
    await call('dev', 'post', '/my-timer/dismiss-resume', {}).expect(400);
    await call('dev', 'post', '/my-timer/dismiss-resume', { bug_id: bug }).expect(204);
    mine = (await call('dev', 'get', '/my-timer').expect(200)).body;
    expect(mine.resumable_bug).toBeNull();
    await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'resume' }).expect(200);
    await timers.pauseForAttendance(id.dev, '', new Date(), 'punch_out');
    expect((await call('dev', 'get', bugUrl(bug)).expect(200)).body).toMatchObject({ is_timer_running: false, timer_paused_reason: 'punch_out' });
  });

  it('a timer forgotten for more than a working day is stopped and its owner is told', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await age(bug, 40 * 60);
    await timers.stopForgottenTimers(new Date(), 'Asia/Kolkata', id.dev);
    const after = (await call('dev', 'get', bugUrl(bug)).expect(200)).body;
    expect(after.is_timer_running).toBe(false);
    expect(after.total_time_minutes).toBeLessThanOrEqual(24 * 60);
    expect(await notes('dev', bug, 'bug_timer_auto_stopped')).toBe(1);
  });

  it('on hold needs a reason, stops the clock, blocks moves and tells the others', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await call('dev', 'post', bugUrl(bug, '/hold'), { reason: '  ' }).expect(400);
    const held = await call('dev', 'post', bugUrl(bug, '/hold'), { reason: 'Waiting for the client' }).expect(201);
    expect(held.body).toMatchObject({ status: 'dev_in_progress', is_timer_running: false, on_hold_reason: 'Waiting for the client', on_hold_by_name: 'BW dev' });
    expect([await notes('pm', bug, 'bug_on_hold'), await notes('qa', bug, 'bug_on_hold'), await notes('dev', bug, 'bug_on_hold')]).toEqual([1, 1, 0]);
    await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'resume' }).expect(409);
    await call('dev', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_qa' }).expect(409);
    const off = await call('pm', 'delete', bugUrl(bug, '/hold')).expect(200);
    expect(off.body).toMatchObject({ on_hold_at: null, on_hold_reason: null, is_timer_running: false });
    await call('dev', 'patch', bugUrl(bug, '/timer'), { action: 'resume' }).expect(200);
  });

  it('work logged by hand is added to the total; only its owner or the manager changes it', async () => {
    const bug = await newBug();
    const add = await call('dev', 'post', bugUrl(bug, '/work-logs'), { time_spent: '1h 30m', description: 'Looked for the cause' }).expect(201);
    expect(add.body).toMatchObject({ total_time_minutes: 90, logged_minutes: 90 });
    const log = add.body.work_logs[0];
    expect(log).toMatchObject({ source: 'manual', category: 'development', employee_id: id.dev, description: 'Looked for the cause' });
    expect((await call('qa', 'post', bugUrl(bug, '/work-logs'), { time_spent: '15m' }).expect(201)).body.work_logs[0].category).toBe('qa');

    await call('dev', 'post', bugUrl(bug, '/work-logs'), { time_spent: 'soon' }).expect(400);
    await call('dev', 'post', bugUrl(bug, '/work-logs'), { time_spent: '1h', started_at: new Date(Date.now() + 86400000).toISOString() }).expect(400);
    await call('other', 'post', bugUrl(bug, '/work-logs'), { time_spent: '1h' }).expect(403);
    await call('qa', 'patch', bugUrl(bug, `/work-logs/${log.work_log_id}`), { time_spent: '5m' }).expect(403);
    expect((await call('dev', 'patch', bugUrl(bug, `/work-logs/${log.work_log_id}`), { time_spent: '45m' }).expect(200)).body.total_time_minutes).toBe(60);
    expect((await call('pm', 'delete', bugUrl(bug, `/work-logs/${log.work_log_id}`)).expect(200)).body.total_time_minutes).toBe(15);
    await call('dev', 'delete', bugUrl(bug, `/work-logs/${log.work_log_id}`)).expect(404);
  });

  it('a chosen QA person tests the bug instead of its reporter', async () => {
    const bug = await newBug([['dev', 'dev_in_progress']]);
    await call('other', 'patch', bugUrl(bug, '/qa-assignee'), { qa_assignee_id: id.tester }).expect(403);
    await call('pm', 'patch', bugUrl(bug, '/qa-assignee'), { qa_assignee_id: id.dev }).expect(400);
    const set = await call('pm', 'patch', bugUrl(bug, '/qa-assignee'), { qa_assignee_id: id.tester }).expect(200);
    expect(set.body).toMatchObject({ qa_assignee_id: id.tester });
    await call('dev', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_qa' }).expect(200);

    const queue = (await call('tester', 'get', '/home-dashboard').expect(200)).body.testing_queue;
    expect(queue.bugs).toBe(1);
    expect(queue.items[0]).toMatchObject({ kind: 'bug', id: bug });
    expect((await call('dev', 'get', '/home-dashboard').expect(200)).body.testing_queue).toBeNull();

    await call('qa', 'patch', bugUrl(bug, '/status'), { status: 'qa_in_progress' }).expect(403);
    await call('tester', 'patch', bugUrl(bug, '/status'), { status: 'qa_in_progress' }).expect(200);
    await call('tester', 'patch', bugUrl(bug, '/status'), { status: 'done' }).expect(200);
    expect(await notes('qa', bug, 'bug_verified')).toBe(1);
  });

  it('a QA person reads every bug of the project, another member only their own', async () => {
    const bug = await newBug();
    await call('tester', 'get', bugUrl(bug)).expect(200);
    await call('tester', 'patch', bugUrl(bug, '/status'), { status: 'dev_in_progress' }).expect(403);
    expect((await call('other', 'get', bugUrl(bug))).status).toBeGreaterThanOrEqual(403);
  });

  it('a closed bug is opened again with a reason, and counts as returned work', async () => {
    const bug = await newBug([['dev', 'dev_in_progress'], ['dev', 'ready_for_qa'], ['qa', 'qa_in_progress'], ['qa', 'done']]);
    await call('qa', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_dev' }).expect(400);
    await call('dev', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_dev', note: 'x' }).expect(403);
    const again = await call('qa', 'patch', bugUrl(bug, '/status'), { status: 'ready_for_dev', note: 'It is back on Safari' }).expect(200);
    expect(again.body).toMatchObject({ status: 'ready_for_dev', rework_count: 1, reopen_count: 1 });

    const report = (await call('pm', 'get', `/projects/${projectId}/reports/time`).expect(200)).body.returns;
    expect(report.items.find((i: any) => i.kind === 'bug' && i.id === bug)).toMatchObject({ reason: 'reopened', returned_by: { employee_id: id.qa } });
    expect(report.by_developer.find((d: any) => d.employee_id === id.dev).bugs).toBeGreaterThanOrEqual(1);
  });
});
