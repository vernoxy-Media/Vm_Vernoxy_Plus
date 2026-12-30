import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as path from 'path';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });
}

import { SalesModule } from '../src/modules/sales/sales.module';
import { MasterDataModule } from '../src/modules/master-data/master-data.module';
import { MASTER_DATA_ACCESS_POLICY_PORT_TOKEN } from '../src/modules/master-data/application/ports/access-policy.port';
import { AuthModule } from '../src/modules/auth/auth.module';
import { JwtAuthGuard } from '../src/modules/auth/public-api';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { createValidationException } from '../src/core/filters/validation-exception.factory';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';

describe('Sales - Company notes, and Nature of Business by Industry (e2e)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  const run = Date.now().toString(36);
  let boss: number, asha: number, ravi: number, company: number, textile: number, chemicals: number;
  const as = (id: number) => ({ 'x-emp-id': String(id) });
  const api = () => request(app.getHttpServer());
  const notes = () => `/api/v1/sales/companies/${company}/notes`;

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [SalesModule, MasterDataModule, FakeEventsModule] })
      .overrideModule(AuthModule).useModule(FakeAuthModule)
      .overrideProvider(MASTER_DATA_ACCESS_POLICY_PORT_TOKEN).useValue({ canManageOrganization: async (empId: number) => empId === boss })
      .overrideGuard(JwtAuthGuard).useClass(HeaderAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: createValidationException }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const sales = (await prisma.departments.findFirst({ where: { name: 'Sales' } })) ?? (await prisma.departments.create({ data: { name: 'Sales' } }));
    const role = await prisma.roles.create({ data: { role_name: `NoteAdmin-${run}`, dep_id: sales.dep_id, is_admin: true } });
    const mk = async (name: string, role_id: number | null) =>
      (await prisma.employees.create({
        data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id: sales.dep_id, role_id, joining_date: new Date() } as never,
      })).emp_id;
    boss = await mk('noteboss', role.role_id);
    asha = await mk('noteasha', null);
    ravi = await mk('noteravi', null);
    const ct = (await prisma.customer_types.findFirst()) ?? (await prisma.customer_types.create({ data: { name: 'Prospect' } }));
    textile = (await prisma.industries.create({ data: { name: `Textile ${run}` } })).industry_id;
    chemicals = (await prisma.industries.create({ data: { name: `Chemicals ${run}` } })).industry_id;
    company = (await prisma.companies.create({ data: { name: `Notes Co ${run}`, customer_type_id: ct.customer_type_id, industry_id: textile, city: 'Vapi' } as never })).company_id;
  });

  afterAll(async () => {
    await app?.close();
  });

  let first = 0;

  it('keeps a note on a company that has no lead', async () => {
    await api().post(notes()).set(as(asha)).send({ note_type: 'General', note: '  ' }).expect(400);
    const made = await api().post(notes()).set(as(asha)).send({ note_type: 'General', note: 'Owner prefers calls after 5' }).expect(201);
    expect(made.body).toMatchObject({ lead_id: null, company_id: company, note: 'Owner prefers calls after 5', editable: true });
    first = made.body.note_id;
    const history = await api().get(`/api/v1/sales/companies/${company}/history`).set(as(asha)).expect(200);
    expect(history.body.items[0]).toMatchObject({ event: 'NOTE_ADDED' });
    await api().get('/api/v1/sales/companies/999999999/notes').set(as(asha)).expect(404);
  });

  it('lets the author and the Admin edit it, and anybody in Sales pin it', async () => {
    const note = `/api/v1/sales/notes/${first}`;
    await api().patch(note).set(as(ravi)).send({ note: 'changed by somebody else' }).expect(403);
    await api().patch(note).set(as(asha)).send({ note: 'Owner prefers calls after 6' }).expect(200);
    await api().patch(note).set(as(boss)).send({ note_type: 'Readiness' }).expect(200);
    const pinned = await api().patch(note).set(as(ravi)).send({ is_pinned: true }).expect(200);
    expect(pinned.body).toMatchObject({ is_pinned: true, note: 'Owner prefers calls after 6', note_type: 'Readiness', editable: false });
  });

  it('puts a new note on the open lead of the person who works it, and shows everything on the company', async () => {
    const lead = await api().post(`/api/v1/sales/companies/${company}/convert-to-lead`).set(as(asha)).send({ service_fit: ['Website Development'] }).expect(201);
    const leadId = lead.body.lead_id ?? lead.body.lead?.lead_id;
    const onLead = await api().post(notes()).set(as(asha)).send({ note_type: 'Budget', note: 'Two lakh' }).expect(201);
    expect(onLead.body.lead_id).toBe(leadId);
    // Somebody else's lead is not touched: the note stays on the company
    const other = await api().post(notes()).set(as(ravi)).send({ note_type: 'General', note: 'Met them at the expo' }).expect(201);
    expect(other.body.lead_id).toBeNull();
    const list = await api().get(notes()).set(as(ravi)).expect(200);
    expect(list.body.map((n: { note: string }) => n.note)).toEqual(['Owner prefers calls after 6', 'Met them at the expo', 'Two lakh']);
    expect(list.body[2].lead_code).toBeTruthy();
    const leadNotes = await api().get(`/api/v1/sales/leads/${leadId}/notes`).set(as(asha)).expect(200);
    expect(leadNotes.body.map((n: { note: string }) => n.note)).toEqual(['Two lakh']);
  });

  it('links a Nature of Business to an industry', async () => {
    const url = '/api/v1/lookups?type=nature_of_business';
    const add = (label: string, industry_id?: number) => api().post(url).set(as(boss)).send({ label: `${label} ${run}`, industry_id });
    const mill = await add('Mill', textile).expect(201);
    expect(mill.body).toMatchObject({ industry_id: textile, industry_name: `Textile ${run}` });
    await add('Mill', textile).expect(409);
    await add('Mill', chemicals).expect(201);
    const trader = await add('Trader').expect(201);
    await add('Bad', 999999999).expect(400);
    await api().post('/api/v1/lookups?type=designation').set(as(boss)).send({ label: `Head ${run}`, industry_id: textile }).expect(400);

    const masters = async () => (await api().get('/api/v1/sales/companies/masters').set(as(asha)).expect(200)).body;
    let m = await masters();
    expect(m.nature_of_business.filter((n: string) => n === `Mill ${run}`)).toHaveLength(1);
    expect(m.nature_industry_map[`Mill ${run}`].sort()).toEqual([`Chemicals ${run}`, `Textile ${run}`]);
    expect(m.nature_industry_map[`Trader ${run}`]).toBeUndefined();

    await api().patch(`/api/v1/lookups/${trader.body.id}`).set(as(boss)).send({ industry_id: chemicals }).expect(200);
    m = await masters();
    expect(m.nature_industry_map[`Trader ${run}`]).toEqual([`Chemicals ${run}`]);
    const cleared = await api().patch(`/api/v1/lookups/${trader.body.id}`).set(as(boss)).send({ industry_id: null }).expect(200);
    expect(cleared.body.industry_id).toBeNull();
  });
});
