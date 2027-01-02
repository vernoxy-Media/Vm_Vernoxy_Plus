import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';
const request = require('supertest');

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
// No AI service in a test: nothing may leave this computer
for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN', 'GROQ_API_KEY']) process.env[k] = '';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
import { LiveDataAdapter } from '../src/modules/assistant/infrastructure/live-data.adapter';
import { PrismaViewerAdapter } from '../src/modules/assistant/infrastructure/prisma-viewer.adapter';
import { LIVE_TOOLS } from '../src/modules/assistant/domain/help-topic';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';

describe('Pulse Assistant (e2e)', () => {
  jest.setTimeout(120000);
  const PASSWORD = 'ValidP@ssw0rd123!';
  const ts = Date.now();
  const word = `zorblax${ts}`;
  let app: INestApplication;
  let prisma: PrismaService;
  const token: Record<string, string> = {};
  const id: Record<string, number> = {};
  const articles: number[] = [];
  const admin = { email: '' };

  const ask = async (who: string, body: object, status = 200) =>
    (await request(app.getHttpServer()).post('/api/v1/assistant/ask').set('Authorization', `Bearer ${token[who]}`).send(body).expect(status)).body;
  const modules = async (who: string) =>
    (await request(app.getHttpServer()).get('/api/v1/assistant/topics?lang=gu').set('Authorization', `Bearer ${token[who]}`).expect(200)).body.groups.map((g: any) => g.module);

  // The tests ask more than a person may in a minute; the limit itself has its own test at the end
  const free = jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = async (name: string) => (await prisma.departments.create({ data: { name: `${name}_${ts}`, is_active: true } })).dep_id;
    const deps: Record<string, number> = { staff: await dep('Asst'), sales: await dep('Sales Asst') };
    deps.admin = deps.staff;
    for (const who of ['staff', 'sales', 'admin']) {
      const role = await prisma.roles.create({ data: { role_name: `Asst_${who === 'admin' ? 'boss' : who}_${ts}`, dep_id: deps[who], is_admin: who === 'admin', is_active: true } });
      const email = `asst_${who}_${ts}@vernoxy.com`;
      const emp = await prisma.employees.create({
        data: { name: `Asst ${who}`, email, mob: `+9194${Math.floor(10000000 + Math.random() * 90000000)}`, dep_id: deps[who], role_id: role.role_id, status: 'Active', joining_date: new Date('2026-01-01') },
      });
      id[who] = emp.emp_id;
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash: hash } });
      token[who] = (await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200)).body.access_token;
      if (who === 'admin') admin.email = email;
    }
    const category = await prisma.kb_categories.create({ data: { space: 'INTERNAL', name: `Asst ${ts}` } });
    const article = async (title: string, departments: number[], published: boolean) => {
      const a = await prisma.kb_articles.create({
        data: { article_code: `T${String(ts).slice(-8)}${articles.length}`, space: 'INTERNAL', category_id: category.category_id, owner_emp_id: id.admin, created_by: id.admin, audience_scope: departments.length ? 'CUSTOM' : 'ALL', audience_departments: departments },
      });
      articles.push(a.article_id);
      const v = await prisma.kb_article_versions.create({ data: { article_id: a.article_id, version_number: 1, status: published ? 'PUBLISHED' : 'DRAFT', title, summary: 'Test article for the assistant', content: `<p>${word} text</p>`, created_by: id.admin } });
      if (published) await prisma.kb_articles.update({ where: { article_id: a.article_id }, data: { current_published_version_id: v.version_id } });
    };
    await article(`${word} for all`, [], true);
    await article(`${word} for sales`, [deps.sales], true);
    await article(`${word} draft`, [], false);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.kb_articles.updateMany({ where: { article_id: { in: articles } }, data: { is_archived: true } });
      await prisma.employees.updateMany({ where: { emp_id: { in: Object.values(id) } }, data: { status: 'Inactive', deleted_at: new Date() } });
    }
    await app?.close();
  });

  it('needs a signed-in person and a question of a fair length', async () => {
    await request(app.getHttpServer()).post('/api/v1/assistant/ask').send({ question: 'hello' }).expect(401);
    await request(app.getHttpServer()).get('/api/v1/assistant/topics').expect(401);
    for (const question of ['   ', 'x'.repeat(501)]) {
      const res = await request(app.getHttpServer()).post('/api/v1/assistant/ask').set('Authorization', `Bearer ${token.staff}`).send({ question });
      expect([400, 422]).toContain(res.status);
    }
  });

  it('shows each role its own questions', async () => {
    expect(await modules('staff')).toEqual(expect.arrayContaining(['Leave', 'Tasks']));
    for (const m of ['Payroll', 'Sales', 'Recruitment', 'Employees']) expect(await modules('staff')).not.toContain(m);
    expect(await modules('sales')).toContain('Sales');
    expect(await modules('sales')).not.toContain('Payroll');
    expect(await modules('admin')).toEqual(expect.arrayContaining(['Payroll', 'Sales', 'Recruitment', 'Employees']));
  });

  it('answers a guide question in three languages', async () => {
    expect(await ask('staff', { question: 'How do I apply for leave?' })).toMatchObject({ kind: 'guide', lang: 'en', links: [{ path: '/leave' }] });
    expect(await ask('staff', { question: 'leave kaise apply karu' })).toMatchObject({ kind: 'guide', lang: 'hi' });
    expect(await ask('staff', { question: 'રજા માટે કેવી રીતે apply કરવું?' })).toMatchObject({ kind: 'guide', lang: 'gu' });
  });

  it('refuses admin topics to an employee', async () => {
    expect((await ask('staff', { question: 'How do I run payroll and release salary slips?' })).kind).toBe('no_access');
    expect((await ask('sales', { question: 'How do I run payroll and release salary slips?' })).kind).toBe('no_access');
    expect((await ask('admin', { question: 'How do I run payroll and release salary slips?' })).kind).toBe('guide');
  });

  it('shows live data of the signed-in person only, also when the body names somebody else', async () => {
    const code = `AS${String(ts).slice(-7)}`;
    const task = await prisma.tasks.create({ data: { task_code: code, title: 'Only for the sales person', stage: 'assigned', created_by: id.admin, task_assignees: { create: { employee_id: id.sales } } } as never });
    try {
      const mine = await ask('sales', { question: 'What are my tasks today?' });
      expect(mine.kind).toBe('live');
      expect(JSON.stringify(mine.facts)).toContain('Only for the sales person');
      expect(JSON.stringify(await ask('staff', { question: 'What are my tasks today?' }))).not.toContain('Only for the sales person');
      const res = await request(app.getHttpServer()).post('/api/v1/assistant/ask').set('Authorization', `Bearer ${token.staff}`).send({ question: 'What are my tasks today?', emp_id: id.sales });
      expect(JSON.stringify(res.body)).not.toContain('Only for the sales person');
    } finally {
      await prisma.tasks.update({ where: { task_id: task.task_id }, data: { deleted_at: new Date() } });
    }
    for (const question of ['What is my attendance today?', 'How many leaves do I have left?', 'Meri leave approve hui kya?']) expect((await ask('staff', { question })).kind).toBe('live');
  });

  describe('tasks, bugs and projects', () => {
    const tag = String(ts).slice(-6);
    // "Approval" and "High" are also names of filters
    const PROJECT = `High Approval ${tag}`;
    const HIDDEN = `Brightfen ${tag}`;
    const made = { projects: [] as number[], tasks: [] as number[], bugs: [] as number[] };
    const text = async (who: string, question: string) => {
      const a = await ask(who, { question });
      return { a, all: JSON.stringify([a.text, a.facts, a.links]) };
    };

    beforeAll(async () => {
      const project = async (name: string, key: string, members: number[]) => {
        const p = await prisma.projects.create({ data: { project_no: `${key}${tag}`, project_name: name, project_key: `${key}${tag}`, project_type: 'internal', category: 'internal', project_status: 'in_progress', project_manager_id: id.admin, start_date: new Date('2026-01-01'), deadline: new Date('2027-12-31'), created_by: id.admin } as never });
        made.projects.push(p.project_id);
        for (const employee_id of members) await prisma.project_members.create({ data: { project_id: p.project_id, employee_id, created_by: id.admin } as never });
        return p.project_id;
      };
      const bug = async (project_id: number, n: number, title: string, assigned_to: number, extra = {}) => {
        const b = await prisma.project_bugs.create({ data: { bug_code: `BX${tag}-${n}`, project_id, title, description: 'd', steps_to_reproduce: 's', expected_result: 'e', actual_result: 'a', bug_type: 'Functional', assigned_to, reported_by: id.admin, priority: 'low', status: 'ready_for_dev', ...extra } as never });
        made.bugs.push(b.bug_id);
        return b.bug_id;
      };
      const shared = await project(PROJECT, 'Q', [id.staff, id.sales]);
      const hidden = await project(HIDDEN, 'B', [id.sales]);
      await bug(shared, 1, 'Staff login page breaks', id.staff, { status: 'dev_in_progress', priority: 'high', is_timer_running: true, timer_started_at: new Date(Date.now() - 600000), timer_started_by: id.staff });
      await bug(shared, 2, 'Sales only footer bug', id.sales);
      await bug(hidden, 3, 'Secret rocket bug', id.sales);
      const task = async (project_id: number, n: number, title: string, employee_id: number, extra = {}) => {
        const t = await prisma.tasks.create({ data: { task_code: `TX${tag}-${n}`, title, stage: 'assigned', project_id, created_by: id.admin, task_assignees: { create: { employee_id } }, ...extra } as never });
        made.tasks.push(t.task_id);
      };
      await task(shared, 1, 'Staff writes the release notes', id.staff, { due_date: new Date('2026-01-05') });
      await task(shared, 2, 'Sales only brochure task', id.sales);
    });

    afterAll(async () => {
      const gone = { deleted_at: new Date() };
      await prisma.project_bugs.updateMany({ where: { bug_id: { in: made.bugs } }, data: { ...gone, is_timer_running: false } });
      await prisma.tasks.updateMany({ where: { task_id: { in: made.tasks } }, data: gone });
      await prisma.projects.updateMany({ where: { project_id: { in: made.projects } }, data: gone });
    });

    it('names the running bug', async () => {
      const { a, all } = await text('staff', 'which bug is my running bug ?');
      expect(a.kind).toBe('live');
      expect(all).toContain(`BX${tag}-1`);
      expect(all).toContain('Staff login page breaks');
      expect((await text('sales', 'which bug is my running bug ?')).all).not.toContain(`BX${tag}-1`);
    });

    it('lists own bugs and tasks, with a filter', async () => {
      const mine = await text('staff', 'my high priority bugs');
      expect(mine.all).toContain('Staff login page breaks');
      expect(mine.all).not.toContain('Sales only footer bug');
      expect((await text('staff', 'my critical bugs')).a.facts).toEqual([]);
      expect((await text('staff', 'my overdue tasks')).all).toContain('Staff writes the release notes');
      expect((await text('staff', 'my projects')).all).toContain(PROJECT);
      expect((await text('staff', 'my projects')).all).not.toContain(HIDDEN);
    });

    it('answers about one project within the access of the person', async () => {
      const status = await text('staff', `What is the status of ${PROJECT}?`);
      expect(status.a.text).toContain('In progress');
      expect(status.a.links[0].path).toBe(`/projects/${made.projects[0]}`);
      const bugs = async (who: string) => (await text(who, `${PROJECT} bugs`)).all;
      expect(await bugs('staff')).toContain('Staff login page breaks');
      expect(await bugs('staff')).not.toContain('Sales only footer bug');
      expect(await bugs('admin')).toContain('Sales only footer bug');
      const tasks = (await text('staff', `${PROJECT} tasks`)).all;
      expect(tasks).toContain('release notes');
      expect(tasks).not.toContain('brochure');
    });

    it('finds a task or a bug by its key only for somebody who may open it', async () => {
      const own = await text('staff', `bx${tag}-1 ka status kya hai`);
      expect(own.a.text).toContain('In dev');
      expect((await text('staff', `tx${tag}-1 due date`)).all).toContain('5 Jan');
      for (const q of [`BX${tag}-2 status`, `BX${tag}-3 status`, `TX${tag}-2 status`, `${HIDDEN} bugs`, `What is the status of ${HIDDEN}?`]) {
        const { all } = await text('staff', q);
        for (const secret of ['footer', 'rocket', 'brochure']) expect(all).not.toContain(secret);
      }
      expect((await text('sales', `BX${tag}-3 status`)).all).toContain('Secret rocket bug');
      expect((await text('admin', `TX${tag}-2 status`)).all).toContain('brochure');
    });

    it('what the AI may choose keeps to the access too: another person, and words of a title', async () => {
      const read = async (who: string, tool: (typeof LIVE_TOOLS)[number], ...args: string[]) =>
        JSON.stringify(await app.get(LiveDataAdapter).read({ tool, args }, await app.get(PrismaViewerAdapter).load(id[who]), 'en'));
      await prisma.employees.update({ where: { emp_id: id.sales }, data: { name: `Zaranth ${tag}` } });
      expect(await read('admin', 'person_work', `Zaranth ${tag}`)).toContain('Secret rocket bug');
      const staff = await read('staff', 'person_work', `zaranth ${tag}`);
      for (const secret of ['rocket', 'footer', 'brochure']) expect(staff).not.toContain(secret);
      expect(await read('sales', 'find', 'rocket secret')).toContain(`BX${tag}-3`);
      for (const words of ['rocket', 'Secret rocket bug', 'footer bug', 'brochure']) expect(JSON.parse(await read('staff', 'find', words))).not.toMatchObject({ facts: [{ label: expect.stringContaining(tag) }] });
      expect(await read('staff', 'find', 'Secret rocket bug')).toContain('"missing":true');
      expect(await read('staff', 'project', HIDDEN)).toContain('"missing":true');
      // Two people share a first name: the full name or the code in the question decides, also when the AI drops it
      const { employee_code: otherCode } = await prisma.employees.update({ where: { emp_id: id.admin }, data: { name: `Zaranth Other${tag}` } });
      const who = async (question: string) => (await app.get(LiveDataAdapter).read({ tool: 'person_work', args: ['Zaranth'], question }, await app.get(PrismaViewerAdapter).load(id.admin), 'en')).text;
      expect(await who(`what is zaranth ${tag} working on`)).toContain(`**Zaranth ${tag}**`);
      expect(await who(`Tasks of Zaranth Other${tag} (${otherCode})`)).toContain(`**Zaranth Other${tag}**`);
      expect(await who('what is Zaranth working on')).toContain('Which one');
      const details = await read('admin', 'find_employee', `Zaranth ${tag}`);
      expect(details).toContain('Reporting manager');
      expect(details).not.toMatch(/salary|₹/i);
      // Odd input is only searched for
      for (const tool of LIVE_TOOLS) for (const arg of ["%' OR 1=1 --", '%', '']) expect(await read('staff', tool, arg, 'done,overdue')).not.toContain('rocket');
      expect(await read('sales', 'find_company', 'a')).toContain('missing');
    });

    it('a tester by role reads every bug of their own projects, and of no other', async () => {
      const role = await prisma.employees.findUniqueOrThrow({ where: { emp_id: id.staff }, select: { role_id: true } });
      const { role_name } = await prisma.roles.findUniqueOrThrow({ where: { role_id: role.role_id! } });
      await prisma.roles.update({ where: { role_id: role.role_id! }, data: { role_name: `QA Engineer ${ts}` } });
      try {
        expect((await text('staff', `BX${tag}-2 status`)).all).toContain('footer');
        expect((await text('staff', `BX${tag}-3 status`)).all).not.toContain('rocket');
      } finally {
        await prisma.roles.update({ where: { role_id: role.role_id! }, data: { role_name } });
      }
    });
  });

  it('every lookup runs, for the roles that have it', async () => {
    const live: Record<string, string[]> = {
      staff: ['my testing queue', 'my logged hours', 'my absent days and half days', 'When is the next holiday?', 'my meetings today', 'reimbursement pending', 'What happened to my complaint?', 'how many unread messages', 'my joining date', 'my leave balance', 'is my leave approved'],
      sales: ['my follow-ups today'],
      admin: ['company summary today', 'who in my team is late today', 'How are the projects I manage doing?', 'my follow-ups today'],
    };
    for (const [who, questions] of Object.entries(live)) for (const question of questions) expect({ question, kind: (await ask(who, { question })).kind }).toEqual({ question, kind: 'live' });
    for (const question of ['company summary today', 'who in my team is late today', 'How are the projects I manage doing?', 'my follow-ups today']) expect({ question, kind: (await ask('staff', { question })).kind }).toEqual({ question, kind: 'no_access' });
  });

  it('finds only published articles the person may read', async () => {
    const titles = async (who: string) => (await ask(who, { question: `${word}` })).links.map((l: any) => l.label).sort();
    expect(await titles('staff')).toEqual([`${word} for all`]);
    expect(await titles('sales')).toEqual([`${word} for all`, `${word} for sales`]);
  });

  it('says so when it has no answer', async () => {
    expect((await ask('staff', { question: 'what is the capital of france' })).kind).toBe('none');
  });

  it('counts the limit for each person, although they share one address', async () => {
    free.mockRestore();
    const status = async (who: string) => (await request(app.getHttpServer()).post('/api/v1/assistant/ask').set('Authorization', `Bearer ${token[who]}`).send({ question: 'How do I apply for leave?' })).status;
    const staff = [];
    for (let i = 0; i < 21; i++) staff.push(await status('staff'));
    expect(staff.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(staff[20]).toBe(429);
    expect(await status('sales')).toBe(200);
  });
});
