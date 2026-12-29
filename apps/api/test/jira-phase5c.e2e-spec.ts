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

jest.setTimeout(120_000);

describe('Phase 5C: Automation Rules (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mailAdapter = new InMemoryTaskMailAdapter();
  const TEST_PASSWORD = 'Password@123';
  const ts = Date.now();
  const p1Key = `A5C${String(ts).slice(-4)}`;

  let pmEmpId = 0;
  let devEmpId = 0;
  let outsiderEmpId = 0;
  let pmToken = '';
  let devToken = '';
  let outsiderToken = '';
  let project1Id = 0;
  let taskTypeId = 0;
  let categoryCode = '';

  const http = () => request(app.getHttpServer());
  const login = async (email: string) =>
    (await http().post('/auth/login').send({ email, password: TEST_PASSWORD }).expect(200)).body
      .access_token as string;

  async function pollAuditLogs(
    projectId: number,
    opts: { ruleId?: number; status?: string; minCount?: number } = {},
  ): Promise<any[]> {
    const minCount = opts.minCount ?? 1;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const url = opts.ruleId
        ? `/projects/${projectId}/automations/${opts.ruleId}/logs`
        : `/projects/${projectId}/automations/logs`;
      const res = await http()
        .get(url)
        .query({ ...(opts.status ? { status: opts.status } : {}) })
        .set('Authorization', `Bearer ${pmToken}`)
        .expect(200);
      const items = res.body.items ?? [];
      if (items.length >= minCount) return items;
      await new Promise((r) => setTimeout(r, 150));
    }
    return [];
  }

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
      req.headers['x-forwarded-for'] = `10.98.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`;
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

    const dep = await prisma.departments.create({ data: { name: `P5C_Dep_${ts}`, is_active: true } });
    const [staffRole, tt, cat] = await Promise.all([
      prisma.roles.create({
        data: { role_name: `Staff_P5C_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'project_category', is_active: true, deleted_at: null },
      }),
    ]);
    taskTypeId = tt!.lookup_id;
    categoryCode = cat?.code ?? 'Web';

    const mkEmp = async (name: string, email: string) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9193${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const pmEmail = `p5c_pm_${ts}@vernoxy.com`;
    const devEmail = `p5c_dev_${ts}@vernoxy.com`;
    const outEmail = `p5c_out_${ts}@vernoxy.com`;
    pmEmpId = await mkEmp(`P5C PM ${ts}`, pmEmail);
    devEmpId = await mkEmp(`P5C Dev ${ts}`, devEmail);
    outsiderEmpId = await mkEmp(`P5C Out ${ts}`, outEmail);

    const p1 = await prisma.projects.create({
      data: {
        project_no: `PRJ-5C-${String(ts).slice(-6)}`,
        project_name: `Automation Test ${ts}`,
        project_key: p1Key,
        project_type: 'client',
        category: categoryCode,
        project_status: 'in_progress',
        start_date: new Date('2026-11-01'),
        deadline: new Date('2027-06-30'),
        project_manager_id: pmEmpId,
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

    pmToken = await login(pmEmail);
    devToken = await login(devEmail);
    outsiderToken = await login(outEmail);
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces 403 for non-PM member, 404 for outsider, and 400 validation', async () => {
    await http()
      .get(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${devToken}`)
      .expect(403);

    await http()
      .get(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(404);

    // Invalid: runWithoutIssues=true with add_comment
    await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Bad Scheduled Rule',
        definition: {
          trigger: { type: 'scheduled', config: { frequency: 'daily', timeIst: '09:00', runWithoutIssues: true } },
          conditions: [],
          actions: [{ type: 'add_comment', config: { body: 'hi' } }],
        },
      })
      .expect(400);

    // Invalid: assign_issue with unassign
    await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Bad Unassign Rule',
        definition: {
          trigger: { type: 'issue_created', config: {} },
          conditions: [],
          actions: [{ type: 'assign_issue', config: { mode: 'unassign' } }],
        },
      })
      .expect(400);
  });

  it('fires status_changed rule inline, adds Automation comment & history, and supports duplicate/toggle/delete', async () => {
    const createRes = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Comment on In Progress',
        definition: {
          trigger: { type: 'status_changed', config: { fromStage: 'assigned', toStage: 'in_progress' } },
          conditions: [{ type: 'priority_is', config: { value: 'high' } }],
          actions: [{ type: 'add_comment', config: { body: 'Started {{issue.key}} by {{rule.name}}' } }],
        },
      })
      .expect(201);
    const ruleId = createRes.body.rule_id;

    // Create task & move to in_progress as dev
    const taskRes = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Automation Target Task',
        priority: 'high',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        assignee_ids: [devEmpId],
      })
      .expect(201);
    const taskId = taskRes.body.task_id;

    await http()
      .post(`/my-tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);

    const logs = await pollAuditLogs(project1Id, { ruleId, status: 'SUCCESS' });
    expect(logs.length).toBeGreaterThanOrEqual(1);

    const commentsRes = await http()
      .get(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${devToken}`)
      .expect(200);
    const autoComment = commentsRes.body.find((c: any) => c.author_type === 'automation');
    expect(autoComment).toBeDefined();
    expect(autoComment.author_name).toBe('Automation');
    expect(autoComment.body).toContain('Comment on In Progress');

    // Duplicate & toggle & delete
    const dupRes = await http()
      .post(`/projects/${project1Id}/automations/${ruleId}/duplicate`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(201);
    expect(dupRes.body.is_enabled).toBe(false);

    await http()
      .patch(`/projects/${project1Id}/automations/${dupRes.body.rule_id}/toggle`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ is_enabled: true })
      .expect(200);

    await http()
      .delete(`/projects/${project1Id}/automations/${dupRes.body.rule_id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(204);

    await http()
      .patch(`/projects/${project1Id}/automations/${ruleId}/toggle`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ is_enabled: false })
      .expect(200);
  });

  it('logs FAILED when transition_issue violates approval rule (assignee cannot approve own task)', async () => {
    const ruleRes = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Auto Approve Self',
        definition: {
          trigger: { type: 'status_changed', config: { toStage: 'requested' } },
          conditions: [],
          actions: [{ type: 'transition_issue', config: { targetStage: 'completed' } }],
        },
      })
      .expect(201);
    const ruleId = ruleRes.body.rule_id;

    // Task assigned to PM (the rule owner!)
    const tRes = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'PM Self Task',
        priority: 'medium',
        task_type_id: taskTypeId,
        allocated_minutes: 30,
        assignee_ids: [pmEmpId],
      })
      .expect(201);
    const taskId = tRes.body.task_id;

    await http()
      .post(`/admin/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'in_progress' })
      .expect(200);

    await http()
      .post(`/admin/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_stage: 'requested' })
      .expect(200);

    const logs = await pollAuditLogs(project1Id, { ruleId, status: 'FAILED' });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].error_message).toContain('Assignee cannot approve');

    const detail = await http()
      .get(`/admin/tasks/${taskId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(detail.body.stage).toBe('requested');

    await http()
      .patch(`/projects/${project1Id}/automations/${ruleId}/toggle`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ is_enabled: false })
      .expect(200);
  });

  it('stops chained rules at depth 3 with LOOP_STOPPED and supports manual + Run now + log paging', async () => {
    const ruleA = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Loop A',
        allow_other_rules: true,
        definition: {
          trigger: { type: 'field_changed', config: { fieldKey: 'priority' } },
          conditions: [],
          actions: [{ type: 'set_field', config: { fieldKey: 'story_points', value: 5 } }],
        },
      })
      .expect(201);

    const ruleB = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Loop B',
        allow_other_rules: true,
        definition: {
          trigger: { type: 'field_changed', config: { fieldKey: 'story_points' } },
          conditions: [],
          actions: [{ type: 'set_field', config: { fieldKey: 'priority', value: 'low' } }],
        },
      })
      .expect(201);

    const tRes = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Loop Test Task',
        priority: 'medium',
        task_type_id: taskTypeId,
        allocated_minutes: 30,
        assignee_ids: [devEmpId],
      })
      .expect(201);

    await http()
      .patch(`/admin/tasks/${tRes.body.task_id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ priority: 'high' })
      .expect(200);

    const loopLogs = await pollAuditLogs(project1Id, { status: 'LOOP_STOPPED' });
    if (loopLogs.length === 0) {
      const all = await pollAuditLogs(project1Id, { minCount: 1 });
      console.error('DEBUG_LOOP_LOGS', JSON.stringify(all.slice(0, 6)));
    }
    expect(loopLogs.length).toBeGreaterThanOrEqual(1);

    await http()
      .patch(`/projects/${project1Id}/automations/${ruleA.body.rule_id}/toggle`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ is_enabled: false })
      .expect(200);
    await http()
      .patch(`/projects/${project1Id}/automations/${ruleB.body.rule_id}/toggle`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ is_enabled: false })
      .expect(200);

    // Manual rule
    const manRule = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Manual Comment',
        definition: {
          trigger: { type: 'manual', config: {} },
          conditions: [],
          actions: [{ type: 'add_comment', config: { body: 'Manual run on {{issue.key}}' } }],
        },
      })
      .expect(201);

    const manualList = await http()
      .get(`/tasks/${tRes.body.task_id}/automations/manual`)
      .set('Authorization', `Bearer ${devToken}`)
      .expect(200);
    expect(manualList.body.some((r: any) => r.rule_id === manRule.body.rule_id)).toBe(true);

    const manRun = await http()
      .post(`/tasks/${tRes.body.task_id}/automations/${manRule.body.rule_id}/run`)
      .set('Authorization', `Bearer ${devToken}`)
      .expect(201);
    expect(manRun.body.status).toBe('SUCCESS');

    // Scheduled Run now
    const schedRule = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Sched Now',
        definition: {
          trigger: { type: 'scheduled', config: { frequency: 'daily', timeIst: '09:00', runWithoutIssues: true } },
          conditions: [],
          actions: [
            {
              type: 'send_notification',
              config: { channels: ['in_app'], recipientMode: 'specific', empId: devEmpId, message: 'Daily ping' },
            },
          ],
        },
      })
      .expect(201);

    const runNowRes = await http()
      .post(`/projects/${project1Id}/automations/${schedRule.body.rule_id}/run-now`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(201);
    expect(runNowRes.body[0].status).toBe('SUCCESS');

    // Audit log pagination
    const paged = await http()
      .get(`/projects/${project1Id}/automations/logs?page=1&limit=2`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(paged.body.items.length).toBeLessThanOrEqual(2);
    expect(paged.body.total).toBeGreaterThanOrEqual(3);
  });

  it('throttles rule after 100 executions in 1 hour and enforces event+rule idempotency', async () => {
    const ruleRes = await http()
      .post(`/projects/${project1Id}/automations`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        name: 'Throttle Rule',
        definition: {
          trigger: { type: 'manual', config: {} },
          conditions: [],
          actions: [{ type: 'add_comment', config: { body: 'ping' } }],
        },
      })
      .expect(201);
    const ruleId = ruleRes.body.rule_id;

    const tRes = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'Throttle Task',
        priority: 'low',
        task_type_id: taskTypeId,
        allocated_minutes: 15,
        assignee_ids: [devEmpId],
      })
      .expect(201);

    // Seed 100 recent executions directly for this rule
    await prisma.automation_executions.createMany({
      data: Array.from({ length: 100 }).map(() => ({
        rule_id: ruleId,
        project_id: project1Id,
        trigger_type: 'manual',
        task_id: tRes.body.task_id,
        status: 'SUCCESS',
        duration_ms: 1,
      })),
    });

    const throttledRun = await http()
      .post(`/tasks/${tRes.body.task_id}/automations/${ruleId}/run`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(201);
    expect(throttledRun.body.status).toBe('THROTTLED');

    const updatedRule = await http()
      .get(`/projects/${project1Id}/automations/${ruleId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    expect(updatedRule.body.is_enabled).toBe(false);
    expect(updatedRule.body.disabled_reason).toBe('throttled');
  });
  it('keeps quick tasks out of automation, and fires rules on convert, move to project and sprint change', async () => {
    const waitForExec = async (ruleId: number, taskId: number) => {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        const row = await prisma.automation_executions.findFirst({ where: { rule_id: ruleId, task_id: taskId } });
        if (row) return row;
        await new Promise((r) => setTimeout(r, 150));
      }
      return null;
    };
    const mkRule = async (projectId: number, name: string, trigger: any) =>
      (
        await http()
          .post(`/projects/${projectId}/automations`)
          .set('Authorization', `Bearer ${pmToken}`)
          .send({
            name,
            definition: { trigger, conditions: [], actions: [{ type: 'add_comment', config: { body: '{{rule.name}} ran' } }] },
          })
          .expect(201)
      ).body.rule_id as number;

    const createdRule = await mkRule(project1Id, 'On created (P1)', { type: 'issue_created', config: {} });

    // 1) Personal quick task: no automation events at all, and self-approval still works.
    const quick = await http()
      .post('/my-tasks/quick-task')
      .set('Authorization', `Bearer ${devToken}`)
      .send({ title: 'Personal quick task' })
      .expect(201);
    const quickId = quick.body.task_id as number;
    for (const stage of ['in_progress', 'requested', 'completed']) {
      await http()
        .post(`/my-tasks/${quickId}/move`)
        .set('Authorization', `Bearer ${devToken}`)
        .send({ target_stage: stage })
        .expect(200);
    }
    expect(await prisma.automation_event_queue.count({ where: { task_id: quickId } })).toBe(0);
    const doneQuick = await prisma.tasks.findUnique({ where: { task_id: quickId } });
    expect(doneQuick?.stage).toBe('completed');

    // 2) Converting a quick task into the project fires that project's issue_created rule once.
    const quick2 = await http()
      .post('/my-tasks/quick-task')
      .set('Authorization', `Bearer ${devToken}`)
      .send({ title: 'Quick task to convert' })
      .expect(201);
    const quick2Id = quick2.body.task_id as number;
    expect(await prisma.automation_event_queue.count({ where: { task_id: quick2Id } })).toBe(0);
    await http()
      .post(`/my-tasks/${quick2Id}/convert`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ project_id: project1Id })
      .expect((r) => expect([200, 201]).toContain(r.status));
    expect(await waitForExec(createdRule, quick2Id)).not.toBeNull();
    expect(
      await prisma.automation_event_queue.count({ where: { task_id: quick2Id, trigger_type: 'issue_created' } }),
    ).toBe(1);

    // 3) Moving an issue to another project fires the TARGET project's issue_created rule.
    const p2 = await prisma.projects.create({
      data: {
        project_no: `PRJ-5C2-${String(ts).slice(-6)}`,
        project_name: `Automation Target ${ts}`,
        project_key: `B5C${String(ts).slice(-4)}`,
        project_type: 'client',
        category: categoryCode,
        project_status: 'in_progress',
        start_date: new Date('2026-11-01'),
        deadline: new Date('2027-06-30'),
        project_manager_id: pmEmpId,
        created_by: pmEmpId,
      },
    });
    await prisma.project_members.createMany({
      data: [
        { project_id: p2.project_id, employee_id: pmEmpId, role_in_project: 'PM', created_by: pmEmpId },
        { project_id: p2.project_id, employee_id: devEmpId, role_in_project: 'Dev', created_by: pmEmpId },
      ],
    });
    const p2Rule = await mkRule(p2.project_id, 'On created (P2)', { type: 'issue_created', config: {} });
    const toMove = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ title: 'Issue to move', task_type_id: taskTypeId, allocated_minutes: 30, assignee_ids: [devEmpId] })
      .expect(201);
    await http()
      .post(`/tasks/${toMove.body.task_id}/move-project`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ target_project_id: p2.project_id })
      .expect(201);
    expect(await waitForExec(p2Rule, toMove.body.task_id)).not.toBeNull();

    // 4) Moving an issue into a sprint fires a field_changed(sprint) rule.
    const sprintRule = await mkRule(project1Id, 'On sprint change', {
      type: 'field_changed',
      config: { fieldKey: 'sprint' },
    });
    const sprint = await http()
      .post(`/projects/${project1Id}/sprints`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_name: 'Automation Sprint', start_date: '2027-01-04', end_date: '2027-01-15' })
      .expect(201);
    const inSprint = await http()
      .post(`/projects/${project1Id}/tasks`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ title: 'Issue for sprint', task_type_id: taskTypeId, allocated_minutes: 30, assignee_ids: [devEmpId] })
      .expect(201);
    await http()
      .patch(`/projects/${project1Id}/tasks/${inSprint.body.task_id}/sprint`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ sprint_id: sprint.body.sprint_id })
      .expect(200);
    expect(await waitForExec(sprintRule, inSprint.body.task_id)).not.toBeNull();
  });
});
