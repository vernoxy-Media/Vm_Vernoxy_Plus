import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';
const request = require('supertest');

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
// No AI service in a test: nothing may leave this computer
for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN', 'GROQ_API_KEY']) process.env[k] = '';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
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

  it('finds only published articles the person may read', async () => {
    const titles = async (who: string) => (await ask(who, { question: `${word}` })).links.map((l: any) => l.label).sort();
    expect(await titles('staff')).toEqual([`${word} for all`]);
    expect(await titles('sales')).toEqual([`${word} for all`, `${word} for sales`]);
  });

  it('says so when it has no answer', async () => {
    expect((await ask('staff', { question: 'what is the capital of france' })).kind).toBe('none');
  });
});
