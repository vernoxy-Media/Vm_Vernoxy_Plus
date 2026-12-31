import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { json } from 'express';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });
}
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-whatsapp-'));
Object.assign(process.env, { STORAGE_DRIVER: 'local', STORAGE_ROOT: storage, MAILBOX_SECRET: 'only-for-this-test-0123456789-abcdef' });

import { SalesModule } from '../src/modules/sales/sales.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { JwtAuthGuard } from '../src/modules/auth/public-api';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { createValidationException } from '../src/core/filters/validation-exception.factory';
import { whatsappWebhookBody } from '../src/app-setup';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';
const { startFakeWhatsApp, sign, change, PHONE, WABA, APP } = require('./helpers/fake-whatsapp.cjs');

describe('Sales - Campaign WhatsApp (e2e)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  let meta: { port: number; calls: { method: string; path: string; json: any; raw: string | null }[]; close: () => void };
  const run = Date.now().toString(36);
  const T = '/api/v1/sales/whatsapp-templates';
  const ACCOUNT = '/api/v1/sales/whatsapp-account';
  const HOOK = '/api/v1/whatsapp/webhook';
  const KEYS = { phone_number_id: PHONE, waba_id: WABA, app_id: APP, app_secret: 'good-secret', access_token: 'good-token' };
  const digits = () => String(Math.random()).slice(2, 7).padEnd(5, '3');
  const mobile = `98${digits()}777`;
  let boss: number, asha: number, ravi: number, dev: number, contact: number, campaign: number, document: number, word: number, template: number, plain: number;
  let E: string;
  let other: string;
  const as = (id: number) => ({ 'x-emp-id': String(id) });
  const api = () => request(app.getHttpServer());
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const message = (over = {}) => ({ request_key: randomUUID(), to: mobile, template_id: plain, values: { ContactPersonName: 'Ravi' }, ...over });
  const sent = () => meta.calls.filter((c) => c.path.endsWith('/messages'));
  const hook = (field: string, value: object, o: { secret?: string; waba?: string } = {}) => {
    const body = JSON.stringify(change(field, value, o.waba));
    return api().post(HOOK).set('content-type', 'application/json').set('x-hub-signature-256', sign(body, o.secret)).send(body);
  };
  const seconds = (ago = 0) => String(Math.floor(Date.now() / 1000) - ago);
  const status = (id: string, s: string, over = {}) => hook('messages', { statuses: [{ id, status: s, timestamp: seconds(), recipient_id: `91${mobile}`, ...over }] });
  const reply = (text: string, over = {}, contacts: object[] = [{ profile: { name: 'Ravi P' }, wa_id: `91${mobile}`, user_id: `IN.${run}` }]) =>
    hook('messages', { contacts, messages: [{ from: `91${mobile}`, from_user_id: `IN.${run}`, id: `wamid.in${randomUUID()}`, timestamp: seconds(), type: 'text', text: { body: text }, ...over }] });
  const fields = (res: { body: { errors: { field: string }[] } }) => res.body.errors.map((e) => e.field);

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    meta = await startFakeWhatsApp();
    process.env.WHATSAPP_API_URL = `http://127.0.0.1:${meta.port}`;
    const moduleRef = await Test.createTestingModule({ imports: [SalesModule, FakeEventsModule] })
      .overrideModule(AuthModule).useModule(FakeAuthModule)
      .overrideGuard(JwtAuthGuard).useClass(HeaderAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.use(HOOK, whatsappWebhookBody);
    app.use(json()); // Nest leaves out its own when it finds one
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: createValidationException }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const dep = async (name: string) => (await prisma.departments.findFirst({ where: { name } })) ?? (await prisma.departments.create({ data: { name } }));
    const sales = await dep('Sales');
    const role = await prisma.roles.create({ data: { role_name: `WaAdmin-${run}`, dep_id: sales.dep_id, is_admin: true } });
    const mk = async (name: string, dep_id: number, role_id: number | null) =>
      (await prisma.employees.create({
        data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id, role_id, joining_date: new Date() } as never,
      })).emp_id;
    boss = await mk('waboss', sales.dep_id, role.role_id);
    asha = await mk('waasha', sales.dep_id, null);
    ravi = await mk('waravi', sales.dep_id, null);
    dev = await mk('wadev', (await dep('Developer')).dep_id, null);
    const ct = (await prisma.customer_types.findFirst()) ?? (await prisma.customer_types.create({ data: { name: 'Prospect' } }));
    const ind = (await prisma.industries.findFirst()) ?? (await prisma.industries.create({ data: { name: 'Unclassified' } }));
    const company = async (name: string) =>
      (await prisma.companies.create({ data: { name: `${name} ${run}`, customer_type_id: ct.customer_type_id, industry_id: ind.industry_id, city: 'Vapi', mobile: '98' + String(Math.random()).slice(2, 10) } as never })).company_id;
    const ids = [await company('Wa & One'), await company('Wa Two')];
    contact = (await prisma.persons.create({ data: { name: 'Ravi Patel', email: 'ravi@client.in', mobile } as never })).person_id;
    await prisma.company_persons.create({ data: { company_id: ids[0], person_id: contact, is_primary: true } as never });

    const C = '/api/v1/sales/campaigns';
    campaign = (await api().post(C).set(as(boss)).send({ name: `Wa ${run}`, campaign_type: 'WhatsApp', start_date: day(-1), end_date: day(9), status: 'Active' }).expect(201)).body.campaign_id;
    await prisma.crm_campaign_companies.createMany({ data: [{ campaign_id: campaign, company_id: ids[0], assigned_to: asha }, { campaign_id: campaign, company_id: ids[1], assigned_to: ravi }] });
    const rows = await prisma.crm_campaign_companies.findMany({ where: { campaign_id: campaign }, orderBy: { company_id: 'asc' } });
    [E, other] = rows.map((r) => `${C}/${campaign}/companies/${r.campaign_company_id}/whatsapp`);
    const D = '/api/v1/sales/documents';
    const category = (await api().get(`${D}/masters`).set(as(boss)).expect(200)).body.categories[0].id;
    document = (await api().post(D).set(as(boss)).field('name', `Wa brochure ${run}`).field('category_id', String(category)).attach('file', Buffer.from('%PDF-1.4\nbrochure'), 'brochure.pdf').expect(201)).body.document_id;
    word = (await api().post(D).set(as(boss)).field('name', `Wa word ${run}`).field('category_id', String(category)).attach('file', Buffer.from('PK\x03\x04word', 'latin1'), 'offer.docx').expect(201)).body.document_id;
    await prisma.$executeRaw`UPDATE sales_whatsapp_contacts SET opted_out_at = NULL WHERE phone LIKE '9198%'`;
  });

  afterAll(async () => {
    await app?.close();
    meta?.close();
    fs.rmSync(storage, { recursive: true, force: true });
  });

  it('lets only the Admin connect, and never gives the keys back', async () => {
    await api().get(ACCOUNT).set(as(asha)).expect(403);
    await api().put(ACCOUNT).set(as(asha)).send(KEYS).expect(403);
    expect(fields(await api().put(ACCOUNT).set(as(boss)).send({ phone_number_id: 'x' }).expect(400)).sort()).toEqual(['access_token', 'app_id', 'app_secret', 'phone_number_id', 'waba_id']);
    expect(fields(await api().put(ACCOUNT).set(as(boss)).send({ ...KEYS, app_secret: 'no' }).expect(400))).toEqual(['app_secret']);
    expect(fields(await api().put(ACCOUNT).set(as(boss)).send({ ...KEYS, access_token: 'old' }).expect(400))).toEqual(['access_token']);
    expect((await api().put(ACCOUNT).set(as(boss)).send({ ...KEYS, access_token: 'good-token-less' }).expect(400)).body.errors[0].message).toContain('whatsapp_business_management');
    expect(fields(await api().put(ACCOUNT).set(as(boss)).send({ ...KEYS, phone_number_id: '99999999' }).expect(400))).toEqual(['phone_number_id']);
    const res = await api().put(ACCOUNT).set(as(boss)).send(KEYS).expect(200);
    expect(res.body).toMatchObject({ status: 'Connected', display_phone: '+91 90000 11111', verified_name: 'Shree Test Co' });
    expect(JSON.stringify(res.body)).not.toMatch(/good-/);
    const [row] = await prisma.$queryRaw<{ token_enc: string; app_secret_enc: string }[]>`SELECT token_enc, app_secret_enc FROM sales_whatsapp_account`;
    expect(row.token_enc + row.app_secret_enc).not.toMatch(/good-/);
    expect(meta.calls.some((c) => c.path.endsWith('/subscribed_apps') && c.method === 'POST')).toBe(true);
  });

  it('answers the check of Meta only with the right word', async () => {
    const { verify_token } = (await api().get(ACCOUNT).set(as(boss)).expect(200)).body;
    const q = { 'hub.mode': 'subscribe', 'hub.verify_token': verify_token, 'hub.challenge': '12345' };
    const ok = await api().get(HOOK).query(q).expect(200);
    expect([ok.text, ok.headers['content-type']]).toEqual(['12345', expect.stringContaining('text/plain')]);
    await api().get(HOOK).query({ ...q, 'hub.verify_token': 'x' }).expect(403);
    await api().post(HOOK).send({ entry: [] }).expect(403);
    await hook('messages', {}, { secret: 'wrong' }).expect(403);
  });

  it('keeps templates for managers, and has them approved by Meta', async () => {
    const good = { name: `Wa intro ${run}`, category: 'Introduction', language: 'en', body: 'Dear {{ContactPersonName}} of {{CompanyName}}, see our brochure.\r\nThank you', document_id: document };
    await api().get(T).set(as(asha)).expect(403);
    await api().post(T).set(as(asha)).send(good).expect(403);
    expect(fields(await api().post(T).set(as(boss)).send({ language: 'xx' }).expect(400)).sort()).toEqual(['body', 'category', 'language', 'name']);
    expect(fields(await api().post(T).set(as(boss)).send({ ...good, body: '{{CompanyName}} hello', document_id: word }).expect(400)).sort()).toEqual(['body', 'document_id']);
    const made = (await api().post(T).set(as(boss)).send(good).expect(201)).body;
    template = made.template_id;
    expect(made).toMatchObject({ approval_status: 'Draft', media_kind: 'document', body: 'Dear {{ContactPersonName}} of {{CompanyName}}, see our brochure.\nThank you', preview: expect.stringContaining('Dear Ravi Patel of Shree Industries') });

    const both = await Promise.all([api().post(`${T}/${template}/submit`).set(as(boss)), api().post(`${T}/${template}/submit`).set(as(boss))]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const asked = meta.calls.filter((c) => c.path.endsWith('/message_templates'));
    expect(asked).toHaveLength(1);
    expect(asked[0].json).toMatchObject({ language: 'en', category: 'MARKETING', components: [{ type: 'HEADER', format: 'DOCUMENT', example: { header_handle: ['4::handle'] } }, { type: 'BODY', text: 'Dear {{1}} of {{2}}, see our brochure.\nThank you', example: { body_text: [['Ravi Patel', 'Shree Industries']] } }] });
    expect((await api().patch(`${T}/${template}`).set(as(boss)).send({ body: 'Other text' }).expect(409)).body.code).toBe('WHATSAPP_TEMPLATE_LOCKED');
    const pending = (await api().get(`${T}/${template}`).set(as(boss)).expect(200)).body;
    expect(pending.approval_status).toBe('Pending');
    const compose = async () => (await api().get(`${E}/compose`).set(as(asha)).expect(200)).body;
    expect((await compose()).templates.some((t: { template_id: number }) => t.template_id === template)).toBe(false);

    await hook('message_template_status_update', { event: 'APPROVED', message_template_id: Number(pending.provider_id), reason: 'NONE' }).expect(200);
    expect((await compose()).templates.some((t: { template_id: number }) => t.template_id === template)).toBe(true);
    expect(await prisma.notifications.count({ where: { recipient_id: boss, kind: 'whatsapp_template' } })).toBe(1);

    // Refused at once: back to a draft with the reason, and it can be corrected
    const bad = (await api().post(T).set(as(boss)).send({ ...good, name: `Wa plain ${run}`, body: 'Hello, refuse me', document_id: null }).expect(201)).body;
    plain = bad.template_id;
    await api().post(`${T}/${plain}/submit`).set(as(boss)).expect(409);
    expect((await api().get(`${T}/${plain}`).set(as(boss)).expect(200)).body).toMatchObject({ approval_status: 'Draft', approval_reason: expect.stringContaining('Invalid parameter') });
    await api().patch(`${T}/${plain}`).set(as(boss)).send({ body: 'Hello {{ContactPersonName}}, how are you?' }).expect(200);
    await api().post(`${T}/${plain}/submit`).set(as(boss)).expect(200);
    expect((await api().post(`${T}/${plain}/refresh`).set(as(boss)).expect(200)).body.approval_status).toBe('Approved');
  });

  it('fills a template, and checks a message before it is sent', async () => {
    const res = await api().get(`${E}/compose`).query({ template_id: template }).set(as(asha)).expect(200);
    expect(res.body).toMatchObject({
      from: '+91 90000 11111',
      draft: { contact_id: contact, to: mobile, window_until: null, opted_out: false, template: { media_kind: 'document', document: { document_id: document }, fields: [{ key: 'ContactPersonName', value: 'Ravi Patel' }, { key: 'CompanyName', value: `Wa & One ${run}` }] } },
    });
    await api().get(`${E}/compose`).set(as(ravi)).expect(403);
    await api().get(`${E}/compose`).set(as(dev)).expect(403);
    expect(fields(await api().post(E).set(as(asha)).send(message({ to: '123', template_id: template, values: { CompanyName: ' ' } })).expect(400)).sort()).toEqual(['document_id', 'to', 'values.CompanyName', 'values.ContactPersonName']);
    expect(fields(await api().post(E).set(as(asha)).send(message({ document_id: document })).expect(400))).toEqual(['document_id']); // no place for a file
    expect(fields(await api().post(E).set(as(asha)).send(message({ template_id: template, values: { CompanyName: 'A', ContactPersonName: 'B' }, document_id: word })).expect(400))).toEqual(['document_id']); // PDF only
    expect(fields(await api().post(E).set(as(asha)).send(message({ template_id: undefined, text: 'Hi' })).expect(400))).toEqual(['template_id']); // nobody wrote to us
    await api().post(E).set(as(ravi)).send(message()).expect(403);
    expect(sent()).toHaveLength(0);
  });

  let first: { message_id: number; provider_message_id: string };
  it('sends once, and follows the status in any order', async () => {
    const body = message({ contact_id: contact, template_id: template, values: { ContactPersonName: 'Ravi\n  bhai', CompanyName: '{{EmployeeName}}' }, document_id: document });
    const [one, two] = await Promise.all([api().post(E).set(as(asha)).send(body), api().post(E).set(as(asha)).send(body)]);
    expect([one.status, two.status]).toEqual([201, 201]);
    first = (await api().post(E).set(as(asha)).send(body).expect(201)).body;
    expect(first).toMatchObject({ status: 'Sent', error: null, to_phone: `91${mobile}`, contact_name: 'Ravi Patel', body: 'Dear Ravi bhai of {{EmployeeName}}, see our brochure.\nThank you', document: { document_id: document, version_no: 1 }, replies: [] });
    expect(sent()).toHaveLength(1);
    expect(sent()[0].json).toMatchObject({
      messaging_product: 'whatsapp', to: `91${mobile}`, type: 'template', biz_opaque_callback_data: `${first.message_id}:${body.request_key}`,
      template: { language: { code: 'en' }, components: [{ type: 'header', parameters: [{ type: 'document', document: { filename: 'brochure.pdf' } }] }, { type: 'body', parameters: [{ type: 'text', text: 'Ravi bhai' }, { type: 'text', text: '{{EmployeeName}}' }] }] },
    });
    expect(meta.calls.find((c) => c.path.endsWith('/media'))!.raw).toContain('%PDF-1.4');

    const now = async () => (await api().get(`${E}/${first.message_id}`).set(as(asha)).expect(200)).body;
    await status(first.provider_message_id, 'read').expect(200);
    await status(first.provider_message_id, 'delivered').expect(200);
    await status(first.provider_message_id, 'failed', { errors: [{ code: 131026 }] }).expect(200);
    expect(await now()).toMatchObject({ status: 'Read', error: null, delivered_at: expect.any(String), read_at: expect.any(String) });
    await status('wamid.unknown', 'read').expect(200);
    await api().get(`${other}/${first.message_id}`).set(as(boss)).expect(404);
    const comm = await prisma.crm_communications.findMany({ where: { created_by: asha, type: 'WhatsApp', deleted_at: null } });
    expect(comm.map((c) => c.what_discussed)).toEqual([expect.stringMatching(/^WhatsApp to \+91 98.*Dear Ravi bhai/)]);
  });

  it('keeps failed messages in the history, but never counts them', async () => {
    const refused = (await api().post(E).set(as(asha)).send(message({ to: `98${digits()}000` })).expect(201)).body;
    expect(refused).toMatchObject({ status: 'Failed', error: expect.stringContaining('may not be on WhatsApp') });
    // Accepted first, and failed a moment later
    const late = (await api().post(E).set(as(asha)).send(message()).expect(201)).body;
    expect(late.status).toBe('Sent');
    const mine = async () => (await api().get(`/api/v1/sales/campaigns/${campaign}`).set(as(asha)).expect(200)).body.mine.whatsapp_today;
    expect(await mine()).toBe(2);
    await status(late.provider_message_id, 'failed', { errors: [{ code: 131049, title: 'x' }] }).expect(200);
    expect(await mine()).toBe(1);
    expect(await prisma.crm_communications.count({ where: { created_by: asha, type: 'WhatsApp', deleted_at: null } })).toBe(1);
    const activity = await api().get(`/api/v1/sales/campaigns/${campaign}/activity`).query({ type: 'WhatsApp' }).set(as(asha)).expect(200);
    expect(activity.body.items.map((a: { status: string }) => a.status)).toEqual(['Failed', 'Failed', 'Read']);
    expect((await api().get(E.replace('/whatsapp', '')).set(as(asha)).expect(200)).body.other_interactions).toEqual([]);
    expect((await api().get(`${T}/${plain}/messages`).set(as(boss)).expect(200)).body.items).toHaveLength(2);
  });

  it('waits for the update when the connection broke, and matches it without the id', async () => {
    const body = message({ to: `98${digits()}002` });
    const m = (await api().post(E).set(as(asha)).send(body).expect(201)).body;
    expect(m).toMatchObject({ status: 'Sending', provider_message_id: null, error: expect.stringContaining('do not send it again') });
    await prisma.$executeRaw`UPDATE crm_campaign_whatsapp SET created_at = now() - interval '11 minutes' WHERE message_id = ${m.message_id}`;
    const now = async () => (await api().get(`${E}/${m.message_id}`).set(as(asha)).expect(200)).body;
    expect((await now()).status).toBe('Failed');
    await status(`wamid.late${run}`, 'delivered', { biz_opaque_callback_data: `${m.message_id}:${randomUUID()}` }).expect(200); // not the right key
    expect((await now()).status).toBe('Failed');
    await status(`wamid.late${run}`, 'delivered', { biz_opaque_callback_data: `${m.message_id}:${body.request_key}` }).expect(200);
    expect(await now()).toMatchObject({ status: 'Delivered', provider_message_id: `wamid.late${run}`, error: null });
  });

  it('saves a reply once, tells the employee, and opens 24 hours of free text', async () => {
    const id = `wamid.reply${run}`;
    await reply('Please call me', { id, context: { id: first.provider_message_id } }).expect(200);
    await reply('Please call me', { id, context: { id: first.provider_message_id } }).expect(200);
    await hook('messages', { contacts: [], messages: [{ from: `91${mobile}`, id: 'x', type: 'text', text: { body: 'other account' } }] }, { waba: '1' }).expect(200);
    const m = (await api().get(`${E}/${first.message_id}`).set(as(asha)).expect(200)).body;
    expect(m.replies.map((r: { body: string }) => r.body)).toEqual(['Please call me']);
    const notices = await prisma.notifications.findMany({ where: { recipient_id: asha, kind: 'whatsapp_reply' } });
    expect(notices.map((n) => [n.title, n.body, n.entity_id])).toEqual([[`Wa & One ${run} replied on WhatsApp`, 'Please call me', campaign]]);
    // The phone number can be missing: the id of the person is known from before
    await reply('Second', { from: undefined }, [{ profile: { name: 'Ravi P' }, user_id: `IN.${run}` }]).expect(200);
    const compose = (await api().get(`${E}/compose`).set(as(asha)).expect(200)).body.draft;
    expect(compose.window_until).not.toBeNull();
    expect(compose.replies.map((r: { body: string }) => r.body).sort()).toEqual(['Please call me', 'Second']);
    const activity = await api().get(E.replace('/whatsapp', '')).set(as(asha)).expect(200);
    expect(activity.body.activities.filter((a: { status: string }) => a.status === 'Replied')).toHaveLength(2);

    const free = (await api().post(E).set(as(asha)).send(message({ template_id: undefined, values: undefined, text: ' Sure! ', document_id: word })).expect(201)).body;
    expect(free).toMatchObject({ status: 'Sent', body: 'Sure!', template_name: null });
    expect(sent().at(-1)!.json).toMatchObject({ type: 'document', document: { caption: 'Sure!', filename: 'offer.docx' } });
    expect(fields(await api().post(E).set(as(asha)).send(message({ template_id: undefined, text: ' ' })).expect(400))).toEqual(['text']);
  });

  it('respects stop and start', async () => {
    const send = () => api().post(E).set(as(asha)).send(message());
    await reply('STOP').expect(200);
    expect((await send().expect(409)).body.code).toBe('WHATSAPP_OPTED_OUT');
    expect((await api().get(`${E}/compose`).set(as(asha)).expect(200)).body.draft.opted_out).toBe(true);
    await reply('Start').expect(200);
    expect((await send().expect(201)).body.status).toBe('Sent');
    const prefer = (value: string) => hook('user_preferences', { user_preferences: [{ user_id: `IN.${run}`, category: 'marketing_messages', value, timestamp: Number(seconds()) }] });
    await prefer('stop').expect(200);
    await send().expect(409);
    await prefer('resume').expect(200);
    expect((await send().expect(201)).body.status).toBe('Sent');
    // WhatsApp itself says that this person stopped
    const to = `98${digits()}001`;
    expect((await api().post(E).set(as(asha)).send(message({ to })).expect(201)).body.status).toBe('Failed');
    expect((await api().post(E).set(as(asha)).send(message({ to })).expect(409)).body.code).toBe('WHATSAPP_OPTED_OUT');
  });

  it('stops when the template is paused, the token ends, the campaign rests, or the number is disconnected', async () => {
    const { provider_id } = (await api().get(`${T}/${plain}`).set(as(boss)).expect(200)).body;
    await hook('message_template_status_update', { event: 'PAUSED', message_template_id: provider_id }).expect(200);
    expect(fields(await api().post(E).set(as(asha)).send(message()).expect(400))).toEqual(['template_id']);
    await hook('message_template_status_update', { event: 'APPROVED', message_template_id: provider_id }).expect(200);
    await api().patch(`${T}/${plain}`).set(as(boss)).send({ is_active: false }).expect(200);
    await api().get(`${E}/compose`).query({ template_id: plain }).set(as(asha)).expect(404);
    await api().patch(`${T}/${plain}`).set(as(boss)).send({ is_active: true }).expect(200);

    const { AesMailboxSecretAdapter } = require('../src/modules/sales/infrastructure/adapters/aes-mailbox-secret.adapter');
    await prisma.$executeRaw`UPDATE sales_whatsapp_account SET token_enc = ${new AesMailboxSecretAdapter().seal('expired', 'whatsapp')}`;
    expect((await api().post(E).set(as(asha)).send(message()).expect(201)).body).toMatchObject({ status: 'Failed' });
    expect((await api().get(ACCOUNT).set(as(boss)).expect(200)).body).toMatchObject({ status: 'Reconnect needed', problem: expect.stringContaining('token') });
    expect((await api().post(E).set(as(asha)).send(message()).expect(409)).body.code).toBe('WHATSAPP_NOT_CONNECTED');
    await status(first.provider_message_id, 'read').expect(200); // updates still come in
    await api().put(ACCOUNT).set(as(boss)).send(KEYS).expect(200);

    await api().patch(`/api/v1/sales/campaigns/${campaign}`).set(as(boss)).send({ status: 'Paused' }).expect(200);
    await api().post(E).set(as(asha)).send(message()).expect(409);
    expect((await api().delete(ACCOUNT).set(as(boss)).expect(200)).body).toMatchObject({ status: 'Disconnected', verify_token: null });
    const [row] = await prisma.$queryRaw<{ token_enc: string | null; app_secret_enc: string | null }[]>`SELECT token_enc, app_secret_enc FROM sales_whatsapp_account`;
    expect(row).toEqual({ token_enc: null, app_secret_enc: null });
    await status(first.provider_message_id, 'read').expect(403);
    expect((await api().get(`${E}/compose`).set(as(asha)).expect(200)).body.from).toBeNull();
  });
});
