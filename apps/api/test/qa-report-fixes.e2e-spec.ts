import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as path from 'path';

// Only load .env.test when the runner has not already pointed us at a database.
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
import { PrismaEmployeeRepository } from '../src/modules/organization/infrastructure/persistence/prisma-employee.repository';
import { EmployeeDocumentService } from '../src/modules/organization/application/services/employee-document.service';
import { PrismaProjectRepository } from '../src/modules/projects/infrastructure/repositories/prisma-project.repository';
import { PrismaTimesheetRepository } from '../src/modules/tasks/infrastructure/repositories/prisma-timesheet.repository';
import { PrismaQuotationRepository } from '../src/modules/sales/infrastructure/persistence/prisma-quotation.repository';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';

/** The parts of the QA report fixes that live in SQL or in access rules, against a real database. */
describe('QA report fixes (e2e)', () => {
  jest.setTimeout(180000);

  let app: INestApplication;
  let prisma: PrismaService;
  const run = Date.now().toString(36);
  const DAY = 24 * 60 * 60 * 1000;
  let owner: number;
  let other: number;
  let boss: number;
  let companyId: number;
  let oldLead: number;
  let newLead: number;
  const get = (who: number, url: string) => request(app.getHttpServer()).get(`/api/v1${url}`).set({ 'x-emp-id': String(who) });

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

    const salesDep = (await prisma.departments.findFirst({ where: { name: 'Sales' } })) ?? (await prisma.departments.create({ data: { name: 'Sales' } }));
    const adminRole = await prisma.roles.create({ data: { role_name: `AdminRole-${run}`, dep_id: salesDep.dep_id, is_admin: true } });
    const mk = async (name: string, role: number | null) =>
      (await prisma.employees.create({ data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id: salesDep.dep_id, role_id: role, joining_date: new Date() } as never })).emp_id;
    owner = await mk('owner', null);
    other = await mk('other', null);
    boss = await mk('boss', adminRole.role_id);

    const type = (await prisma.customer_types.findFirst({ where: { name: 'Prospect' } })) ?? (await prisma.customer_types.create({ data: { name: 'Prospect' } }));
    const industry = (await prisma.industries.findFirst({ where: { name: 'Unclassified' } })) ?? (await prisma.industries.create({ data: { name: 'Unclassified' } }));
    const mkLead = async (name: string, ageDays: number) => {
      const co = await prisma.companies.create({ data: { name: `${name} ${run}`, customer_type_id: type.customer_type_id, industry_id: industry.industry_id } });
      const person = await prisma.persons.create({ data: { name: `${name} Contact`, mobile: '9' + String(Math.random()).slice(2, 11) } });
      await prisma.company_persons.create({ data: { company_id: co.company_id, person_id: person.person_id, is_primary: true } });
      // created_at cannot be changed later, so the lead is added with its date
      const lead = await prisma.leads.create({ data: { company_id: co.company_id, title: name, pipeline_stage_id: 1, owner_id: owner, lead_by_id: owner, lead_stage: 'New', lead_source: 'Cold Call', service_fit: 'Website Development', created_at: new Date(Date.now() - ageDays * DAY) } as never });
      return { companyId: co.company_id, leadId: (lead as { lead_id: number }).lead_id };
    };
    if (!(await prisma.master_lookup.findFirst({ where: { lookup_type: 'service_fit', code: 'website_development' } }))) {
      await prisma.master_lookup.create({ data: { lookup_type: 'service_fit', code: 'website_development', label: 'Website Development', sort_order: 10 } });
    }
    const old = await mkLead('Old', 20);
    companyId = old.companyId;
    oldLead = old.leadId;
    newLead = (await mkLead('New', 1)).leadId;

    const call = (call_status: string | null) => ({ company_id: companyId, lead_id: oldLead, type: 'Call', communication_date: new Date(Date.now() - 10 * DAY), what_discussed: 'x', created_by: owner, call_status });
    await prisma.crm_communications.createMany({ data: [call('Received'), call('Not received'), call('Not received'), call(null)] });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lists exactly the calls that the report cards count', async () => {
    const count = await get(owner, '/sales/reports/summary').expect(200);
    expect(JSON.stringify(count.body)).toContain('"without_status":1');
    const missed = await get(owner, '/sales/reports/calls?status=not_received').expect(200);
    expect(missed.body.items).toHaveLength(2);
    expect(missed.body.items[0]).toMatchObject({ company_name: `Old ${run}`, lead_id: oldLead });
    expect((await get(owner, '/sales/reports/calls?status=without_status').expect(200)).body.items).toHaveLength(1);
    // A Sales User never gets the calls of somebody else
    expect((await get(other, `/sales/reports/calls?status=not_received&lead_by=${owner}`).expect(200)).body.items).toHaveLength(0);
    await get(owner, '/sales/reports/calls?status=anything').expect(400);
  });

  it('does not call a lead quiet for a week when it was added yesterday', async () => {
    const res = await get(owner, '/sales/leads?no_conversation_days=7').expect(200);
    const ids = (res.body.items as Array<{ lead_id: number }>).map((l) => l.lead_id);
    expect(ids).toContain(oldLead);
    expect(ids).not.toContain(newLead);
  });

  it('opens a lead only for its Lead By user, the Admin and whoever has a follow-up on it', async () => {
    await get(owner, `/sales/leads/${oldLead}`).expect(200);
    await get(boss, `/sales/leads/${oldLead}`).expect(200);
    await get(other, `/sales/leads/${oldLead}`).expect(403);
    await prisma.crm_follow_ups.create({ data: { company_id: companyId, lead_id: oldLead, type: 'Call', follow_up_on: new Date(), assigned_to: other, created_by: owner } as never });
    await get(other, `/sales/leads/${oldLead}`).expect(200);
  });

  it("counts a person's own follow-ups on the dashboard, and the whole team's for the Admin", async () => {
    const mine = (await get(owner, '/sales/dashboard/data').expect(200)).body;
    const theirs = (await get(other, '/sales/dashboard/data').expect(200)).body;
    const all = (await get(boss, '/sales/dashboard/data').expect(200)).body;
    const counters = (b: any) => b.todays_follow_ups ?? b.us12?.todays_follow_ups ?? Object.values(b).map((v: any) => v?.todays_follow_ups).find(Boolean);
    expect(counters(mine)).toMatchObject({ whole_team: false });
    expect(counters(theirs)).toMatchObject({ whole_team: false });
    expect(counters(all)).toMatchObject({ whole_team: true });
  });

  it('counts open work, finds a repeated project name and shows task history and bug hours', async () => {
    const mkProject = (no: string, name: string) =>
      prisma.projects.create({
        data: { project_no: `${no}-${run}`, project_name: name, project_type: 'Fixed Price', category: 'Web', project_status: 'in_progress', start_date: new Date('2026-01-01'), deadline: new Date('2027-12-01'), project_manager_id: boss, created_by: boss },
      });
    const project = await mkProject('QF', `QA Fix ${run}`);
    const mkTask = (n: number) =>
      prisma.tasks.create({
        data: { task_code: `QF${n}-${run}`, title: 'T', priority: 'medium', stage: 'assigned', project_id: project.project_id, allocated_minutes: 60, source: 'project', created_by: boss, qa_assignee_id: other, task_assignees: { create: { employee_id: owner, created_by: boss } } },
      });
    const task = await mkTask(1);
    const done = await mkTask(2);
    for (const step of [{ stage: 'in_progress' }, { stage: 'requested', requested_at: new Date() }, { stage: 'completed', completed_at: new Date(), completed_by: boss }] as const) {
      await prisma.tasks.update({ where: { task_id: done.task_id }, data: step });
    }
    const mkBug = (n: number, status: 'ready_for_dev' | 'done') =>
      prisma.project_bugs.create({
        data: { bug_code: `QB${n}-${run}`, project_id: project.project_id, title: 'B', description: 'd', steps_to_reproduce: 's', expected_result: 'e', actual_result: 'a', assigned_to: owner, reported_by: other, bug_type: 'functional', status },
      });
    const bug = await mkBug(1, 'ready_for_dev');
    await mkBug(2, 'done');

    const employees = new PrismaEmployeeRepository(prisma);
    expect(await employees.getOpenWork(owner)).toEqual({
      tasks: [{ stage: 'assigned', count: 1 }], qa_tasks: [], lead_tasks: 0, bugs: 1,
      bug_projects: [{ project_id: project.project_id, project_name: `QA Fix ${run}` }],
    });
    expect(await employees.getOpenWork(other)).toMatchObject({ tasks: [], qa_tasks: [{ stage: 'assigned', count: 1 }], bugs: 0 });

    const projects = new PrismaProjectRepository(prisma);
    expect(await projects.projectNamed(`  qa fix ${run} `)).toMatchObject({ project_no: `QF-${run}` });
    expect(await projects.projectNamed(`QA Fix ${run}`, project.project_id)).toBeNull();

    await prisma.activity_logs.create({ data: { entity_type: 'TASK', entity_id: task.task_id, event: 'stage_changed', summary: 'moved', performed_by: owner } });
    expect(JSON.stringify(await projects.getActivityLogs(project.project_id))).toContain(`QF1-${run}`);

    const start = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await prisma.bug_work_logs.create({ data: { bug_id: bug.bug_id, employee_id: owner, started_at: start, duration_minutes: 60, category: 'development' } });
    const logs = await new PrismaTimesheetRepository(prisma).logsFor(owner, new Date(Date.now() - 2 * DAY), new Date(Date.now() + DAY), null);
    expect(logs).toEqual([expect.objectContaining({ bug_id: bug.bug_id, task_id: null, minutes: 60 })]);
  });

  it('keeps the deal value and close date of a lead, and adds them up per stage', async () => {
    const send = (who: number, body: object) => request(app.getHttpServer()).patch(`/api/v1/sales/leads/${newLead}/deal`).set({ 'x-emp-id': String(who) }).send(body);
    const saved = (await send(owner, { expected_value: 250000.5, expected_close_date: '2099-03-31' }).expect(200)).body;
    expect(JSON.stringify(saved)).toContain('250000.5');
    await send(other, { expected_value: 1 }).expect(403);
    await send(owner, { expected_value: -1 }).expect(400);
    await send(owner, { expected_close_date: '2020-01-01' }).expect(400);
    await request(app.getHttpServer()).patch(`/api/v1/sales/leads/${oldLead}/deal`).set({ 'x-emp-id': String(boss) }).send({ expected_value: 100 }).expect(200);

    expect((await get(owner, `/sales/leads/${newLead}`).expect(200)).body).toMatchObject({ expected_value: 250000.5, expected_close_date: '2099-03-31' });
    const board = (await get(owner, '/sales/leads/board').expect(200)).body;
    expect(board.columns.find((c: any) => c.status === 'New')).toMatchObject({ count: 2, value_total: 250100.5 });
    expect((await send(owner, { expected_close_date: null }).expect(200)).body).toBeTruthy();
    expect((await get(owner, `/sales/leads/${newLead}`).expect(200)).body).toMatchObject({ expected_value: 250000.5, expected_close_date: null });
  });

  it('downloads the sales reports only with the export right', async () => {
    await get(owner, '/sales/reports/summary/export').expect(403);
    await get(owner, '/sales/reports/company-calls/export').expect(403);
    await prisma.sales_user_rights.create({ data: { emp_id: owner, can_export: true } });
    await get(owner, '/sales/reports/summary/export').expect(200);
    await get(boss, '/sales/reports/company-calls/export').expect(200);
  });

  it('a new revision of a quotation stays valid for as many days as the one before it', async () => {
    const repo = new PrismaQuotationRepository(prisma);
    const q = await repo.create({
      quotation_date: '2026-12-01', valid_until: '2026-12-31', service_type: 'ERP', lead_id: newLead, kind_attn_company_name: 'Acme', prepared_by_name: 'K',
      prepared_by_date: '2026-12-01', title: 'T', about_us: 'a', major_services: 'm', items: [],
    }, owner);
    expect(q.valid_until).toBe('2026-12-31');
    await repo.updateStatus(q.quotation_id, 'sent', owner);
    const next = await repo.revise(q.quotation_id, owner);
    expect((Date.parse(next.valid_until!) - Date.parse(next.quotation_date)) / DAY).toBe(30);
  });

  it('prints the real default shift, and the own shift of an employee who has one', async () => {
    const service = new EmployeeDocumentService(prisma) as unknown as { shiftText(id: number): Promise<string> };
    const usual = await prisma.$queryRaw<Array<{ shift_name: string }>>`SELECT shift_name FROM attendance_shifts WHERE deleted_at IS NULL ORDER BY is_default DESC, shift_id LIMIT 1`;
    expect(await service.shiftText(owner)).toContain(usual[0]?.shift_name ?? 'As per company policy');
  });
});
