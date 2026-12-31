import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as path from 'path';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });
}

import { SalesModule } from '../src/modules/sales/sales.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { JwtAuthGuard } from '../src/modules/auth/public-api';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { createValidationException } from '../src/core/filters/validation-exception.factory';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';

describe('Sales - Campaign Management (e2e)', () => {
  jest.setTimeout(90000);

  let app: INestApplication;
  let prisma: PrismaService;
  const run = Date.now().toString(36);
  const C = '/api/v1/sales/campaigns';
  let boss: number, pm: number, otherPm: number, asha: number, ravi: number, dev: number;
  const companies: number[] = [];
  let campaign: number;
  let rows: { campaign_company_id: number; company_id: number }[];
  const as = (id: number) => ({ 'x-emp-id': String(id) });
  const api = () => request(app.getHttpServer());
  const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const body = (name: string, over = {}) => ({ name: `${name} ${run}`, campaign_type: 'Email + Calling', target_cities: ['Vapi'], target_country: 'India', start_date: day(-1), end_date: day(20), status: 'Active', ...over });

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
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
    const developer = await dep('Developer');
    const role = await prisma.roles.create({ data: { role_name: `CampAdmin-${run}`, dep_id: sales.dep_id, is_admin: true } });
    const mk = async (name: string, dep_id: number, role_id: number | null) =>
      (await prisma.employees.create({
        data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id, role_id, joining_date: new Date() } as never,
      })).emp_id;
    boss = await mk('campboss', sales.dep_id, role.role_id);
    pm = await mk('camppm', developer.dep_id, null);
    otherPm = await mk('campotherpm', developer.dep_id, null);
    asha = await mk('campasha', sales.dep_id, null);
    ravi = await mk('campravi', sales.dep_id, null);
    dev = await mk('campdev', developer.dep_id, null);
    const ct = (await prisma.customer_types.findFirst()) ?? (await prisma.customer_types.create({ data: { name: 'Prospect' } }));
    const ind = (await prisma.industries.findFirst()) ?? (await prisma.industries.create({ data: { name: 'Unclassified' } }));
    for (const n of ['One', 'Two', 'Three']) {
      const c = await prisma.companies.create({ data: { name: `Camp ${n} ${run}`, customer_type_id: ct.customer_type_id, industry_id: ind.industry_id, city: 'Vapi' } as never });
      companies.push(c.company_id);
    }
    // The two managers are get the right directly; the Permissions page is tested below
    for (const id of [pm, otherPm]) await prisma.sales_user_rights.create({ data: { emp_id: id, can_manage_campaigns: true } });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('opens only the campaign screens to a manager outside Sales, and nothing to others', async () => {
    await api().get(C).set(as(dev)).expect(403);
    await api().get(C).set(as(pm)).expect(200);
    await api().get('/api/v1/sales/companies').set(as(pm)).expect(403);
    const access = async (id: number) => (await api().get('/api/v1/sales/campaign-access').set(as(id)).expect(200)).body;
    expect(await access(dev)).toEqual({ can_open: false, can_manage: false });
    expect(await access(pm)).toEqual({ can_open: true, can_manage: true });
    expect(await access(asha)).toEqual({ can_open: true, can_manage: false });
    expect(await access(boss)).toEqual({ can_open: true, can_manage: true });
  });

  it('lets only the Admin give the right', async () => {
    await api().put(`/api/v1/sales/rights/${ravi}`).set(as(asha)).send({ can_manage_campaigns: true }).expect(403);
    await api().put(`/api/v1/sales/rights/${dev}`).set(as(boss)).send({ can_manage_campaigns: true }).expect(404); // neither Sales nor a Project Manager
    const list = await api().get('/api/v1/sales/rights').set(as(boss)).expect(200);
    expect(list.body.find((u: { emp_id: number }) => u.emp_id === pm)).toMatchObject({ is_sales: false, can_manage_campaigns: true, can_import: false });
  });

  it('creates a campaign with several channels; its creator manages it', async () => {
    await api().post(C).set(as(asha)).send(body('No right')).expect(403);
    const bad = await api().post(C).set(as(pm)).send(body('Bad', { campaign_type: 'SMS' })).expect(400);
    expect(bad.body.errors[0].field).toBe('campaign_type');
    const made = await api().post(C).set(as(pm)).send(body('Vapi outreach', { manager_id: otherPm })).expect(201);
    expect(made.body).toMatchObject({ campaign_type: 'Calling + Email', target_country: 'India', manager_emp_id: pm }); // manager_id is for the Admin only
    campaign = made.body.campaign_id;
    const all = await api().get(C).query({ q: run, type: 'Email', country: 'india' }).set(as(pm)).expect(200);
    expect(all.body.total).toBe(1);
    expect((await api().get(C).query({ q: run, type: 'WhatsApp' }).set(as(pm)).expect(200)).body.total).toBe(0);
  });

  it('keeps a manager out of campaigns that are not theirs', async () => {
    expect((await api().get(C).query({ q: run }).set(as(otherPm)).expect(200)).body.total).toBe(0);
    await api().get(`${C}/${campaign}`).set(as(otherPm)).expect(404);
    await api().patch(`${C}/${campaign}`).set(as(otherPm)).send({ status: 'Paused' }).expect(403);
    await api().post(`${C}/${campaign}/companies`).set(as(otherPm)).send({ company_ids: companies }).expect(403);
    await api().get(`${C}/${campaign}/activity`).set(as(otherPm)).expect(404);
    await api().get(`${C}/${campaign}/meetings`).set(as(otherPm)).expect(404);
    expect((await api().get(`${C}/dashboard/overview`).set(as(otherPm)).expect(200)).body.kpis.total_campaigns).toBe(0);
    expect((await api().get(`${C}/dashboard/overview`).set(as(pm)).expect(200)).body.kpis.total_campaigns).toBe(1);
  });

  it('assigns, reassigns and remembers every change', async () => {
    await api().post(`${C}/${campaign}/companies`).set(as(pm)).send({ company_ids: companies }).expect(200);
    rows = (await api().get(`${C}/${campaign}/companies`).set(as(pm)).expect(200)).body.items;
    expect(rows).toHaveLength(3);
    const ids = rows.map((r) => r.campaign_company_id);
    const assign = (emp_id: number, list: number[]) => api().post(`${C}/${campaign}/assign`).set(as(pm)).send({ mode: 'manual', emp_id, campaign_company_ids: list }).expect(200);
    expect((await assign(asha, ids)).body.assigned).toBe(3);
    expect((await assign(ravi, [ids[2]])).body.assigned).toBe(1);
    expect((await assign(ravi, [ids[2]])).body.assigned).toBe(0); // nothing changed, nothing recorded
    const history = await api().get(`${C}/${campaign}/activity`).query({ type: 'Assignment' }).set(as(pm)).expect(200);
    expect(history.body.total).toBe(4);
    expect(history.body.items[0]).toMatchObject({ status: 'Reassigned', emp_id: pm, description: `Reassigned from campasha-${run} to campravi-${run}` });
  });

  it('sets daily targets per channel without touching the others', async () => {
    const put = (t: object) => api().put(`${C}/${campaign}/targets`).set(as(pm)).send({ targets: [{ emp_id: asha, ...t }] });
    await put({ daily_target: 15, daily_email_target: 10 }).expect(200);
    const res = await put({ daily_meeting_target: 2 }).expect(200);
    expect(res.body.workload.find((w: { emp_id: number }) => w.emp_id === asha)).toMatchObject({ daily_target: 15, daily_email_target: 10, daily_whatsapp_target: 0, daily_meeting_target: 2 });
    await put({ daily_email_target: 1001 }).expect(400);
  });

  it('schedules a meeting, moves it, completes it and keeps the story', async () => {
    const cc = rows[0].campaign_company_id;
    const url = `${C}/${campaign}/companies/${cc}/meetings`;
    const m = { title: 'ERP demo', meeting_type: 'Online', meeting_at: inHours(24), meeting_link: 'https://meet.example.com/x' };
    await api().post(url).set(as(ravi)).send(m).expect(403); // asha has this company
    expect((await api().post(url).set(as(asha)).send({ ...m, meeting_link: 'javascript:alert(1)' }).expect(400)).body.errors[0].field).toBe('meeting_link');
    expect((await api().post(url).set(as(asha)).send({ ...m, contact_id: 999999999 }).expect(400)).body.errors[0].field).toBe('contact_id');
    const made = await api().post(url).set(as(asha)).send({ ...m, assigned_to: ravi }).expect(201);
    expect(made.body).toMatchObject({ status: 'Scheduled', assigned_to: asha }); // an employee cannot give it to someone else
    const ev = async () => (await prisma.$queryRaw<{ calendar_event_id: number | null }[]>`SELECT calendar_event_id FROM crm_campaign_meetings WHERE meeting_id = ${made.body.meeting_id}`)[0].calendar_event_id;
    expect(await ev()).not.toBeNull();

    const patch = (who: number, b: object) => api().patch(`${C}/${campaign}/meetings/${made.body.meeting_id}`).set(as(who)).send(b);
    await patch(ravi, { action: 'cancel', remarks: 'x' }).expect(403);
    expect((await patch(asha, { action: 'reschedule', meeting_at: inHours(48) }).expect(200)).body.status).toBe('Rescheduled');
    await patch(asha, { action: 'complete' }).expect(400);
    expect((await api().get(`${C}/my/work`).set(as(asha)).expect(200)).body.meetings).toHaveLength(1);
    expect((await patch(asha, { action: 'complete', outcome: 'Wants a quotation' }).expect(200)).body).toMatchObject({ status: 'Completed', actions: [] });
    await patch(asha, { action: 'cancel', remarks: 'late' }).expect(409);
    expect((await api().get(`${C}/my/work`).set(as(asha)).expect(200)).body.meetings).toHaveLength(0);

    const panel = (await api().get(`${C}/${campaign}/companies/${cc}`).set(as(asha)).expect(200)).body;
    expect(panel.activities.filter((a: { type: string }) => a.type === 'Meeting').map((a: { status: string }) => a.status)).toEqual(['Completed', 'Rescheduled', 'Scheduled']);
    expect(panel.meetings).toMatchObject([{ status: 'Completed', outcome: 'Wants a quotation', actions: [] }]);
    expect(panel.other_interactions).toEqual([]); // the meeting of this campaign is not repeated as an outside interaction
    expect(await prisma.crm_communications.count({ where: { company_id: rows[0].company_id, type: 'Meeting' } })).toBe(1);
  });

  it('counts a meeting in its own campaign only, also when the company is in two', async () => {
    const second = (await api().post(C).set(as(pm)).send(body('Second', { start_date: day(0) })).expect(201)).body.campaign_id;
    await api().post(`${C}/${second}/companies`).set(as(pm)).send({ company_ids: [rows[0].company_id] }).expect(200);
    const cc2 = (await api().get(`${C}/${second}/companies`).set(as(pm)).expect(200)).body.items[0].campaign_company_id;
    await api().post(`${C}/${second}/assign`).set(as(pm)).send({ mode: 'manual', emp_id: asha, campaign_company_ids: [cc2] }).expect(200);
    const mine = async (id: number) => (await api().get(`${C}/${id}`).set(as(asha)).expect(200)).body.mine;
    expect(await mine(campaign)).toMatchObject({ meetings_scheduled: 1, meetings_completed: 1, meetings_today: 1 });
    expect(await mine(second)).toMatchObject({ meetings_scheduled: 0, meetings_today: 0 });
    // A Meeting made on the Follow-ups page has no campaign: it counts once, for the campaign that started last
    await prisma.crm_follow_ups.create({ data: { company_id: rows[0].company_id, follow_up_on: new Date(), type: 'Meeting', assigned_to: asha, status: 'Pending', created_by: asha } });
    expect((await mine(campaign)).meetings_scheduled + (await mine(second)).meetings_scheduled).toBe(2);
  });

  it('sets and closes a follow-up, and logs calls into the same history', async () => {
    const cc = rows[1].campaign_company_id;
    const fu = (b: object) => api().post(`${C}/${campaign}/companies/${cc}/follow-up`).set(as(asha)).send(b);
    await fu({ action: 'complete' }).expect(409);
    await fu({ action: 'schedule', follow_up_on: inHours(-5) }).expect(400);
    expect((await fu({ action: 'schedule', follow_up_on: inHours(5), note: 'Send brochure' }).expect(200)).body.company.next_follow_up_on).not.toBeNull();
    expect((await fu({ action: 'complete' }).expect(200)).body.company.next_follow_up_on).toBeNull();
    await api().post(`${C}/${campaign}/companies/${cc}/calls`).set(as(asha)).send({ call_status: 'Received', outcome: 'Interested', what_discussed: 'Liked the ERP' }).expect(201);
    const acts = (await api().get(`${C}/${campaign}/companies/${cc}`).set(as(asha)).expect(200)).body.activities;
    expect(acts.map((a: { type: string }) => a.type)).toEqual(['Call', 'Follow-up', 'Follow-up', 'Assignment']);
    expect(acts[0]).toMatchObject({ status: 'Interested', description: 'Liked the ERP' });
  });

  it('shows an employee only their own companies in the history, and freezes work on a paused campaign', async () => {
    const seen = (await api().get(`${C}/${campaign}/activity`).set(as(ravi)).expect(200)).body.items as { campaign_company_id: number }[];
    expect(new Set(seen.map((a) => a.campaign_company_id))).toEqual(new Set([rows[2].campaign_company_id]));
    await api().get(`${C}/${campaign}/companies/${rows[0].campaign_company_id}`).set(as(ravi)).expect(403);
    await api().patch(`${C}/${campaign}`).set(as(pm)).send({ status: 'Paused' }).expect(200);
    await api().post(`${C}/${campaign}/companies/${rows[1].campaign_company_id}/follow-up`).set(as(asha)).send({ action: 'schedule', follow_up_on: inHours(5) }).expect(409);
    const st = await api().get(`${C}/${campaign}/activity`).query({ type: 'Status' }).set(as(boss)).expect(200);
    expect(st.body.items[0]).toMatchObject({ status: 'Paused', description: 'Campaign status changed from Active to Paused' });
  });

  it('lets the Admin hand a campaign over; the old manager loses it', async () => {
    await api().patch(`${C}/${campaign}`).set(as(boss)).send({ manager_id: asha }).expect(400); // no right
    expect((await api().patch(`${C}/${campaign}`).set(as(boss)).send({ manager_id: otherPm }).expect(200)).body.manager_emp_id).toBe(otherPm);
    await api().patch(`${C}/${campaign}`).set(as(pm)).send({ status: 'Active' }).expect(403);
    await api().patch(`${C}/${campaign}`).set(as(otherPm)).send({ status: 'Active' }).expect(200);
  });
});
