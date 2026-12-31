import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });
}
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-emails-'));
Object.assign(process.env, { STORAGE_DRIVER: 'local', STORAGE_ROOT: storage, MAILBOX_SECRET: 'only-for-this-test-0123456789-abcdef', MAILBOX_IMAP_HOST: '', MAILBOX_SMTP_HOST: '127.0.0.1', MAILBOX_DAILY_LIMIT: '6' });

import { SalesModule } from '../src/modules/sales/sales.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { JwtAuthGuard } from '../src/modules/auth/public-api';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { createValidationException } from '../src/core/filters/validation-exception.factory';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';
const { startFakeSmtp } = require('./helpers/fake-smtp.cjs');

describe('Sales - Campaign emails (e2e)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  let smtp: { port: number; messages: { user: string; from: string; to: string[]; raw: string }[]; close: () => void };
  const run = Date.now().toString(36);
  const T = '/api/v1/sales/email-templates';
  const BOX = '/api/v1/my-mailbox';
  let boss: number, asha: number, ravi: number, dev: number, contact: number, campaign: number, document: number, template: number;
  let E: string;
  let other: string;
  const as = (id: number) => ({ 'x-emp-id': String(id) });
  const api = () => request(app.getHttpServer());
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const mail = (over = {}) => ({ request_key: randomUUID(), to: 'ravi@client.in', subject: 'Hello', body_html: '<p>Hello</p>', ...over });
  const fields = (res: { body: { errors: { field: string }[] } }) => res.body.errors.map((e) => e.field);

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    smtp = await startFakeSmtp();
    process.env.MAILBOX_SMTP_PORT = String(smtp.port);
    const moduleRef = await Test.createTestingModule({ imports: [SalesModule, FakeEventsModule] })
      .overrideModule(AuthModule).useModule(FakeAuthModule)
      .overrideGuard(JwtAuthGuard).useClass(HeaderAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: createValidationException }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const dep = async (name: string) => (await prisma.departments.findFirst({ where: { name } })) ?? (await prisma.departments.create({ data: { name } }));
    const sales = await dep('Sales');
    const role = await prisma.roles.create({ data: { role_name: `MailAdmin-${run}`, dep_id: sales.dep_id, is_admin: true } });
    const mk = async (name: string, dep_id: number, role_id: number | null) =>
      (await prisma.employees.create({
        data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id, role_id, joining_date: new Date() } as never,
      })).emp_id;
    boss = await mk('mailboss', sales.dep_id, role.role_id);
    asha = await mk('mailasha', sales.dep_id, null);
    ravi = await mk('mailravi', sales.dep_id, null);
    dev = await mk('maildev', (await dep('Developer')).dep_id, null);
    const ct = (await prisma.customer_types.findFirst()) ?? (await prisma.customer_types.create({ data: { name: 'Prospect' } }));
    const ind = (await prisma.industries.findFirst()) ?? (await prisma.industries.create({ data: { name: 'Unclassified' } }));
    const company = async (name: string) =>
      (await prisma.companies.create({ data: { name: `${name} ${run}`, customer_type_id: ct.customer_type_id, industry_id: ind.industry_id, city: 'Vapi', mobile: '98' + String(Math.random()).slice(2, 10) } as never })).company_id;
    const ids = [await company('Mail & One'), await company('Mail Two')];
    contact = (await prisma.persons.create({ data: { name: 'Ravi Patel', email: 'ravi@client.in', mobile: '97' + String(Math.random()).slice(2, 10) } as never })).person_id;
    await prisma.company_persons.create({ data: { company_id: ids[0], person_id: contact, is_primary: true } as never });

    const C = '/api/v1/sales/campaigns';
    campaign = (await api().post(C).set(as(boss)).send({ name: `Mail ${run}`, campaign_type: 'Email', start_date: day(-1), end_date: day(9), status: 'Active' }).expect(201)).body.campaign_id;
    await prisma.crm_campaign_companies.createMany({ data: [{ campaign_id: campaign, company_id: ids[0], assigned_to: asha }, { campaign_id: campaign, company_id: ids[1], assigned_to: ravi }] });
    const rows = await prisma.crm_campaign_companies.findMany({ where: { campaign_id: campaign }, orderBy: { company_id: 'asc' } });
    [E, other] = rows.map((r) => `${C}/${campaign}/companies/${r.campaign_company_id}/emails`);
    const D = '/api/v1/sales/documents';
    const category = (await api().get(`${D}/masters`).set(as(boss)).expect(200)).body.categories[0].id;
    document = (await api().post(D).set(as(boss)).field('name', `Mail brochure ${run}`).field('category_id', String(category)).attach('file', Buffer.from('%PDF-1.4\nbrochure'), 'brochure.pdf').expect(201)).body.document_id;
  });

  afterAll(async () => {
    await app?.close();
    smtp?.close();
    fs.rmSync(storage, { recursive: true, force: true });
  });

  it('keeps templates for managers, and checks the fields in them', async () => {
    const good = { name: `Intro ${run}`, category: 'Introduction', subject: 'For {{CompanyName}}', body_html: '<p onclick="x()">Dear {{ContactPersonName}},</p><p>{{EmployeeName}}</p>', document_ids: [document] };
    await api().get(T).set(as(asha)).expect(403);
    await api().post(T).set(as(asha)).send(good).expect(403);
    expect(fields(await api().post(T).set(as(boss)).send({}).expect(400)).sort()).toEqual(['body_html', 'category', 'name', 'subject']);
    expect(fields(await api().post(T).set(as(boss)).send({ ...good, subject: '{{Compny}}', document_ids: [999999999] }).expect(400)).sort()).toEqual(['document_ids', 'subject']);
    const made = await api().post(T).set(as(boss)).send(good).expect(201);
    template = made.body.template_id;
    expect(made.body).toMatchObject({ is_active: true, body_html: '<p>Dear {{ContactPersonName}},</p><p>{{EmployeeName}}</p>', documents: [{ document_id: document, problem: null }] });
    expect(fields(await api().post(T).set(as(boss)).send({ ...good, name: good.name.toUpperCase() }).expect(400))).toEqual(['name']);
    expect((await api().post(`${T}/preview`).set(as(boss)).send(good).expect(200)).body.subject).toBe('For Shree Industries');
  });

  it('connects a mailbox only with the right password, and never gives it back', async () => {
    expect((await api().get(BOX).set(as(asha)).expect(200)).body).toMatchObject({ available: true, status: 'Disconnected', email: null });
    expect(fields(await api().put(BOX).set(as(asha)).send({ email: 'deep.vernoxy.com', password: '' }).expect(400))).toEqual(['email', 'password']);
    expect(fields(await api().put(BOX).set(as(asha)).send({ email: 'asha@vernoxy.com', password: 'wrong' }).expect(400))).toEqual(['password']);
    await api().post(E).set(as(asha)).send(mail()).expect(409); // not connected
    const res = await api().put(BOX).set(as(asha)).send({ email: 'Asha@Vernoxy.com', password: 'right-password' }).expect(200);
    expect(res.body).toMatchObject({ status: 'Connected', email: 'asha@vernoxy.com' });
    expect(JSON.stringify(res.body)).not.toContain('password');
    const [row] = await prisma.$queryRaw<{ secret_enc: string }[]>`SELECT secret_enc FROM employee_mailboxes WHERE emp_id = ${asha}`;
    expect(row.secret_enc).toMatch(/^v1\./);
    expect(row.secret_enc).not.toContain('right-password');
    expect((await api().get(BOX).set(as(ravi)).expect(200)).body.status).toBe('Disconnected');
  });

  it('fills a template with the real details', async () => {
    const res = await api().get(`${E}/compose`).query({ template_id: template }).set(as(asha)).expect(200);
    expect(res.body.draft).toMatchObject({
      contact_id: contact, to: 'ravi@client.in', subject: `For Mail & One ${run}`, body_html: `<p>Dear Ravi Patel,</p><p>mailasha-${run}</p>`, documents: [{ document_id: document }], left_out: [],
    });
    expect(res.body.templates.some((t: { template_id: number }) => t.template_id === template)).toBe(true);
    await api().get(`${E}/compose`).set(as(ravi)).expect(403); // the company of somebody else
    await api().get(`${E}/compose`).set(as(dev)).expect(403);
  });

  it('checks an email before it is sent', async () => {
    const bad = await api().post(E).set(as(asha)).send(mail({ to: 'a@b.in, c@d.in', cc: ['nobody'], subject: 'Hi {{CompanyWebsite}}', body_html: '<p></p>', document_ids: [999999999] })).expect(400);
    expect(fields(bad).sort()).toEqual(['body_html', 'cc', 'document_ids', 'subject', 'to']);
    await api().post(E).set(as(ravi)).send(mail()).expect(403);
    expect(smtp.messages).toHaveLength(0);
  });

  it('sends from the own mailbox, once, and keeps the history', async () => {
    const body = mail({ contact_id: contact, cc: ['boss@vernoxy.com', 'RAVI@client.in'], bcc: ['secret@vernoxy.com'], template_id: template, subject: 'ERP – नमस्ते', body_html: '<p>Dear Ravi</p><script>x</script>', document_ids: [document] });
    const [one, two] = await Promise.all([api().post(E).set(as(asha)).send(body), api().post(E).set(as(asha)).send(body)]);
    expect([one.status, two.status]).toEqual([201, 201]);
    const again = await api().post(E).set(as(asha)).send(body).expect(201);
    expect(again.body).toMatchObject({ status: 'Sent', error: null, from_email: 'asha@vernoxy.com', to_email: 'ravi@client.in', cc: ['boss@vernoxy.com'], template_name: `Intro ${run}`, contact_name: 'Ravi Patel', body_html: '<p>Dear Ravi</p>', documents: [{ document_id: document, version_no: 1 }] });
    expect(smtp.messages).toHaveLength(1);
    const got = smtp.messages[0];
    expect(got).toMatchObject({ user: 'asha@vernoxy.com', from: 'asha@vernoxy.com', to: ['ravi@client.in', 'boss@vernoxy.com', 'secret@vernoxy.com'] });
    expect(got.raw).not.toContain('secret@vernoxy.com');
    expect(got.raw).toContain('filename=brochure.pdf');
    expect(got.raw).toContain(Buffer.from('%PDF-1.4\nbrochure').toString('base64'));

    const list = await api().get(E).set(as(asha)).expect(200);
    expect(list.body.items).toHaveLength(1);
    await api().get(`${other}/${again.body.email_id}`).set(as(boss)).expect(404);
    const [comm] = await prisma.crm_communications.findMany({ where: { created_by: asha, type: 'Email' } });
    expect(comm.what_discussed).toBe('Email to ravi@client.in: ERP – नमस्ते');
  });

  it('keeps a failed email in the history, but does not count it', async () => {
    const res = await api().post(E).set(as(asha)).send(mail({ to: 'refused@client.in' })).expect(201);
    expect(res.body.status).toBe('Failed');
    expect(res.body.error).toContain('no such mailbox');
    const detail = await api().get(`/api/v1/sales/campaigns/${campaign}`).set(as(asha)).expect(200);
    expect(detail.body.mine.emails_today).toBe(1);
    const activity = await api().get(`/api/v1/sales/campaigns/${campaign}/activity`).query({ type: 'Email' }).set(as(asha)).expect(200);
    expect(activity.body.items.map((a: { status: string }) => a.status)).toEqual(['Failed', 'Sent']);
    const panel = await api().get(E.replace('/emails', '')).set(as(asha)).expect(200);
    expect(panel.body.other_interactions).toEqual([]);
  });

  it('stops at the daily limit, and after the password changed', async () => {
    for (let i = 0; i < 5; i++) await api().post(E).set(as(asha)).send(mail()).expect(201);
    expect((await api().post(E).set(as(asha)).send(mail()).expect(409)).body.code).toBe('EMAIL_DAILY_LIMIT');

    await api().put(BOX).set(as(ravi)).send({ email: 'ravi@vernoxy.com', password: 'right-password' }).expect(200);
    // As if the password of the mailbox was changed at the mail company: the saved one is no longer right
    const { AesMailboxSecretAdapter } = require('../src/modules/sales/infrastructure/adapters/aes-mailbox-secret.adapter');
    await prisma.$executeRaw`UPDATE employee_mailboxes SET secret_enc = ${new AesMailboxSecretAdapter().seal('old', ravi)} WHERE emp_id = ${ravi}`;
    expect((await api().post(other).set(as(ravi)).send(mail()).expect(201)).body.status).toBe('Failed');
    expect((await api().get(BOX).set(as(ravi)).expect(200)).body).toMatchObject({ status: 'Reconnect needed' });
    expect((await api().post(other).set(as(ravi)).send(mail()).expect(409)).body.code).toBe('MAILBOX_NOT_CONNECTED');
    // A seal copied from somebody else does not open
    await prisma.$executeRaw`UPDATE employee_mailboxes SET status = 'Connected', secret_enc = (SELECT secret_enc FROM employee_mailboxes WHERE emp_id = ${asha}) WHERE emp_id = ${ravi}`;
    await api().post(other).set(as(ravi)).send(mail()).expect(409);
  });

  it('removes the password on disconnect, and hides inactive templates', async () => {
    expect((await api().delete(BOX).set(as(asha)).expect(200)).body.status).toBe('Disconnected');
    const [row] = await prisma.$queryRaw<{ secret_enc: string | null }[]>`SELECT secret_enc FROM employee_mailboxes WHERE emp_id = ${asha}`;
    expect(row.secret_enc).toBeNull();
    await api().patch(`${T}/${template}`).set(as(boss)).send({ is_active: false }).expect(200);
    await api().get(`${E}/compose`).query({ template_id: template }).set(as(asha)).expect(404);
    await api().patch(`/api/v1/sales/campaigns/${campaign}`).set(as(boss)).send({ status: 'Paused' }).expect(200);
    await api().post(E).set(as(asha)).send(mail()).expect(409);
  });
});
