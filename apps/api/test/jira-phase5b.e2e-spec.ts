import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { TASK_TOKENS } from '../src/modules/tasks/domain/ports/tokens';
import { InMemoryTaskMailAdapter } from '../src/modules/tasks/infrastructure/mail/smtp-task-mail.adapter';
import { ProcessTaskRecurrencesUseCase } from '../src/modules/tasks/application/use-cases/task-recurrence.use-cases';
import { ProcessEmailOutboxUseCase } from '../src/modules/tasks/application/use-cases/process-email-outbox.use-case';

jest.setTimeout(120_000);

describe('Phase 5B: Custom fields, Recurring tasks, Email notifications (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mailAdapter = new InMemoryTaskMailAdapter();
  const TEST_PASSWORD = 'Password@123';
  const ts = Date.now();
  const p1Key = `P5B${String(ts).slice(-4)}`;
  const p2Key = `M5B${String(ts).slice(-4)}`;

  let pmEmpId = 0;
  let devEmpId = 0;
  let pmToken = '';
  let devToken = '';
  let project1Id = 0;
  let project2Id = 0;
  let taskTypeId = 0;
  let categoryCode = '';
  let legacyTaskId = 0;

  const http = () => request(app.getHttpServer());
  const login = async (email: string) =>
    (await http().post('/auth/login').send({ email, password: TEST_PASSWORD }).expect(200)).body
      .access_token as string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(TASK_TOKENS.TaskMailPort)
      .useValue(mailAdapter)
      .compile();

    app = moduleFixture.createNestApplication();
    let ip = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.99.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    const hash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const dep = await prisma.departments.create({ data: { name: `P5B_Dep_${ts}`, is_active: true } });
    const [staffRole, tt, cat] = await Promise.all([
      prisma.roles.create({
        data: { role_name: `Staff_P5B_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'service_fit', is_active: true, deleted_at: null },
      }),
    ]);
    taskTypeId = tt!.lookup_id;
    categoryCode = cat!.code;

    const mkEmp = async (name: string, email: string) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          office_email: email,
          mob: `+9194${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep.dep_id,
          role_id: staffRole.role_id,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({
        data: { emp_id: emp.emp_id, password_hash: hash },
      });
      return emp.emp_id;
    };

    const pmEmail = `pm_p5b_${ts}@test.local`;
    const devEmail = `dev_p5b_${ts}@test.local`;
    pmEmpId = await mkEmp('PM Phase5B', pmEmail);
    devEmpId = await mkEmp('Dev Phase5B', devEmail);

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-5B1-${ts}`,
        project_key: p1Key,
        project_name: `Phase5B Source ${ts}`,
        project_type: 'internal',
        category: categoryCode,
        project_manager_id: pmEmpId,
        start_date: new Date('2026-01-01'),
        deadline: new Date('2028-12-31'),
        created_by: pmEmpId,
      },
    });
    project1Id = p1.project_id;
    await prisma.project_members.createMany({
      data: [
        { project_id: project1Id, employee_id: pmEmpId, role_in_project: 'PM', created_by: pmEmpId },
        { project_id: project1Id, employee_id: devEmpId, role_in_project: 'Dev', created_by: pmEmpId },
      ],
    });

    const p2 = await prisma.projects.create({
      data: {
        project_no: `PRJ-5B2-${ts}`,
        project_key: p2Key,
        project_name: `Phase5B Target ${ts}`,
        project_type: 'internal',
        category: categoryCode,
        project_manager_id: pmEmpId,
        start_date: new Date('2026-01-01'),
        deadline: new Date('2028-12-31'),
        created_by: pmEmpId,
      },
    });
    project2Id = p2.project_id;
    await prisma.project_members.createMany({
      data: [
        { project_id: project2Id, employee_id: pmEmpId, role_in_project: 'PM', created_by: pmEmpId },
        { project_id: project2Id, employee_id: devEmpId, role_in_project: 'Dev', created_by: pmEmpId },
      ],
    });

    pmToken = await login(pmEmail);
    devToken = await login(devEmail);

    // Create an "older" issue before required custom fields exist
    const legacyRes = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Legacy issue before custom fields',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [devEmpId],
      })
      .expect(201);
    legacyTaskId = legacyRes.body.task_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Custom fields: CRUD, permissions, non-retroactive requiredness, filters, Clone & Move', async () => {
    // Dev cannot create custom field
    await http()
      .post(`/projects/${project1Id}/custom-fields`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ name: 'Nope', field_type: 'short_text' })
      .expect(403);

    // PM creates required single_select + optional multi_select + optional short_text
    const envField = (
      await http()
        .post(`/projects/${project1Id}/custom-fields`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          name: 'Environment',
          field_type: 'single_select',
          is_required: true,
          options: [{ label: 'Staging' }, { label: 'Prod' }],
        })
        .expect(201)
    ).body;

    const tagsField = (
      await http()
        .post(`/projects/${project1Id}/custom-fields`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          name: 'Platforms',
          field_type: 'multi_select',
          is_required: false,
          options: [{ label: 'Web' }, { label: 'iOS' }, { label: 'Android' }],
        })
        .expect(201)
    ).body;

    const notesField = (
      await http()
        .post(`/projects/${project1Id}/custom-fields`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ name: 'Release Notes', field_type: 'short_text', is_required: false })
        .expect(201)
    ).body;

    const prodOptId = envField.options.find((o: any) => o.label === 'Prod').option_id;
    const webOptId = tagsField.options.find((o: any) => o.label === 'Web').option_id;
    const iosOptId = tagsField.options.find((o: any) => o.label === 'iOS').option_id;

    // Creating a task without required Environment fails (400)
    await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Missing required CF',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [devEmpId],
      })
      .expect(400);

    // Creating with Environment + Platforms succeeds
    const created = (
      await http()
        .post(`/projects/${project1Id}/tasks`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          title: 'With custom fields',
          task_type_id: taskTypeId,
          allocated_minutes: 60,
          assignee_ids: [devEmpId],
          custom_fields: {
            [String(envField.field_id)]: prodOptId,
            [String(tagsField.field_id)]: [webOptId],
          },
        })
        .expect(201)
    ).body;

    // Legacy issue: editing optional Release Notes succeeds even though required Environment is empty
    await http()
      .put(`/tasks/${legacyTaskId}/custom-fields`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ values: { [String(notesField.field_id)]: 'Updated note' } })
      .expect(200);

    // Clearing required Environment on `created` fails (400)
    await http()
      .put(`/tasks/${created.task_id}/custom-fields`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ values: { [String(envField.field_id)]: null } })
      .expect(400);

    // Multi-select filter matches "any of" [Web, iOS]
    const searchRes = await http()
      .get('/issues')
      .query({
        project_id: String(project1Id),
        cf: JSON.stringify([{ field_id: tagsField.field_id, ids: [webOptId, iosOptId] }]),
      })
      .set('Authorization', `Bearer ${devToken}`)
      .expect(200);
    expect(searchRes.body.items.map((i: any) => i.task_id)).toContain(created.task_id);
    expect(searchRes.body.items.map((i: any) => i.task_id)).not.toContain(legacyTaskId);

    // Deleting a field with values returns 409 Conflict
    await http()
      .delete(`/projects/${project1Id}/custom-fields/${envField.field_id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(409);

    // Clone copies custom field values
    const cloned = (
      await http()
        .post(`/tasks/${created.task_id}/clone`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ include_subtasks: false, include_links: false, include_labels_components: true })
        .expect(201)
    ).body;
    const clonedCfs = (
      await http()
        .get(`/tasks/${cloned.task_id}/custom-fields`)
        .set('Authorization', `Bearer ${pmToken}`)
        .expect(200)
    ).body;
    expect(clonedCfs.find((f: any) => f.field_id === envField.field_id).value).toBe(prodOptId);

    // Move preview lists cleared_custom_fields and Move clears them
    const preview = (
      await http()
        .get(`/tasks/${cloned.task_id}/move-preview`)
        .query({ targetProjectId: String(project2Id) })
        .set('Authorization', `Bearer ${pmToken}`)
        .expect(200)
    ).body;
    expect(preview.cleared_custom_fields.length).toBeGreaterThanOrEqual(2);

    await http()
      .post(`/tasks/${cloned.task_id}/move-project`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_project_id: project2Id })
      .expect(201);

    const movedRemaining = await prisma.task_custom_field_values.count({
      where: { task_id: cloned.task_id, deleted_at: null },
    });
    expect(movedRemaining).toBe(0);
  });

  it('2. Recurring tasks: create rule, idempotent job run, pause, and move template', async () => {
    const startIso = '2027-01-10';
    await http()
      .post(`/tasks/${legacyTaskId}/recurrence`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        frequency: 'daily',
        interval_count: 1,
        start_date: startIso,
        end_type: 'never',
        due_offset_days: 2,
      })
      .expect(201);

    const processor = app.get(ProcessTaskRecurrencesUseCase);
    const fixedNow = new Date('2027-01-10T06:00:00.000Z'); // 11:30 IST on 2027-01-10

    const run1 = await processor.execute(fixedNow);
    expect(run1.createdTaskIds.length).toBeGreaterThanOrEqual(1);

    // Running again with the same fixedNow creates 0 duplicates
    const run2 = await processor.execute(fixedNow);
    expect(run2.createdTaskIds).toEqual([]);

    // Pause rule
    const paused = (
      await http()
        .patch(`/tasks/${legacyTaskId}/recurrence`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ status: 'paused', pause_reason: 'Holiday' })
        .expect(200)
    ).body;
    expect(paused.status).toBe('paused');

    // Moving template issue updates task_recurrences.project_id
    const preview = (
      await http()
        .get(`/tasks/${legacyTaskId}/move-preview`)
        .query({ targetProjectId: String(project2Id) })
        .set('Authorization', `Bearer ${pmToken}`)
        .expect(200)
    ).body;
    expect(preview.has_recurring_rule).toBe(true);

    await http()
      .post(`/tasks/${legacyTaskId}/move-project`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_project_id: project2Id })
      .expect(201);

    const rec = await prisma.task_recurrences.findFirst({
      where: { template_task_id: legacyTaskId, deleted_at: null },
    });
    expect(rec?.project_id).toBe(project2Id);
  });

  it('3. Email notifications & preferences: outbox enqueue + in-memory delivery + preferences API', async () => {
    mailAdapter.clear();

    // Check defaults
    const prefs = (
      await http()
        .get('/me/notifications/preferences')
        .set('Authorization', `Bearer ${devToken}`)
        .expect(200)
    ).body;
    expect(prefs.email_digest_mode).toBe('instant');
    expect(prefs.preferences.find((p: any) => p.event_key === 'issue_assigned').email).toBe(true);
    expect(prefs.preferences.find((p: any) => p.event_key === 'issue_commented').email).toBe(false);

    // Update digest mode
    await http()
      .put('/me/notifications/preferences')
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        email_digest_mode: 'instant',
        preferences: prefs.preferences.map((p: any) => ({
          event_key: p.event_key,
          in_app: p.in_app,
          email: p.event_key === 'issue_commented' ? true : p.email,
        })),
      })
      .expect(200);

    // PM creates task assigned to Dev -> enqueues issue_assigned in email_outbox
    const assignedTask = (
      await http()
        .post(`/projects/${project2Id}/tasks`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({
          title: 'Email notification test',
          task_type_id: taskTypeId,
          allocated_minutes: 60,
          assignee_ids: [devEmpId],
        })
        .expect(201)
    ).body;

    // PM comments mentioning Dev -> enqueues issue_mentioned
    await http()
      .post(`/tasks/${assignedTask.task_id}/comments`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ body: `Hello @[Dev Phase5B](${devEmpId}) please check` })
      .expect(201);

    const outboxRows = await prisma.email_outbox.findMany({
      where: { recipient_id: devEmpId, task_id: assignedTask.task_id, status: 'pending' },
    });
    expect(outboxRows.length).toBeGreaterThanOrEqual(1);

    // Fast-forward send_after past the 2-minute grouping window and run ProcessEmailOutboxUseCase
    await prisma.email_outbox.updateMany({
      where: { recipient_id: devEmpId, task_id: assignedTask.task_id },
      data: { send_after: new Date(Date.now() - 5000) },
    });

    const outboxProcessor = app.get(ProcessEmailOutboxUseCase);
    const res = await outboxProcessor.execute(new Date());
    expect(res.sentGroups).toBeGreaterThanOrEqual(1);
    expect(mailAdapter.sentEmails.length).toBeGreaterThanOrEqual(1);
    expect(
      mailAdapter.sentEmails.some((e) => e.subject.includes(assignedTask.task_code)),
    ).toBe(true);
  });
});
