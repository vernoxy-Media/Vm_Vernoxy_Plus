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

jest.setTimeout(120_000);

describe('Task Clone, Move Project & Convert Type (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';
  const ts = Date.now();
  const srcKey = `S${String(ts).slice(-6)}`;
  const dstKey = `D${String(ts).slice(-6)}`;

  let adminEmpId = 0;
  let pmBothEmpId = 0;
  let devEmpId = 0;
  let adminToken = '';
  let pmBothToken = '';
  let devToken = '';
  let srcProjectId = 0;
  let dstProjectId = 0;
  let otherPmProjectId = 0;
  let taskTypeId = 0;
  let categoryCode = '';
  let storyTypeId = 0;

  const http = () => request(app.getHttpServer());
  const login = async (email: string) =>
    (await http().post('/auth/login').send({ email, password: TEST_PASSWORD }).expect(200)).body
      .access_token as string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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

    const dep = await prisma.departments.create({ data: { name: `P5A_Dep_${ts}`, is_active: true } });
    const [adminRole, empRole, tt, cat, storyType] = await Promise.all([
      prisma.roles.create({ data: { role_name: `Admin_P5A_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true } }),
      prisma.roles.create({ data: { role_name: `Staff_P5A_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'service_fit', is_active: true, deleted_at: null },
      }),
      prisma.master_lookup.findFirst({
        where: { lookup_type: 'issue_type', code: 'story', is_active: true, deleted_at: null },
      }),
    ]);

    taskTypeId = tt!.lookup_id;
    categoryCode = cat!.code;
    storyTypeId = storyType!.lookup_id;

    const mkUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9195${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep.dep_id,
          role_id: roleId,
          status: 'Active',
          joining_date: new Date('2025-01-01'),
        },
      });
      await prisma.employee_credentials.create({
        data: { emp_id: emp.emp_id, password_hash: hash },
      });
      return emp.emp_id;
    };

    const adminEmail = `p5a_adm_${ts}@test.local`;
    const pmEmail = `p5a_pm_${ts}@test.local`;
    const devEmail = `p5a_dev_${ts}@test.local`;

    adminEmpId = await mkUser('P5A Admin', adminEmail, adminRole.role_id);
    pmBothEmpId = await mkUser('P5A PM', pmEmail, empRole.role_id);
    devEmpId = await mkUser('P5A Dev', devEmail, empRole.role_id);

    adminToken = await login(adminEmail);
    pmBothToken = await login(pmEmail);
    devToken = await login(devEmail);

    const p1 = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        project_name: `Src ${ts}`,
        project_key: srcKey,
        project_type: 'client',
        category: categoryCode,
        start_date: '2026-01-01',
        deadline: '2027-01-01',
        project_manager_id: pmBothEmpId,
        member_ids: [devEmpId],
      })
      .expect(201);
    srcProjectId = p1.body.project_id;

    const p2 = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        project_name: `Dst ${ts}`,
        project_key: dstKey,
        project_type: 'client',
        category: categoryCode,
        start_date: '2026-01-01',
        deadline: '2027-01-01',
        project_manager_id: pmBothEmpId,
        member_ids: [],
      })
      .expect(201);
    dstProjectId = p2.body.project_id;

    const p3 = await http()
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        project_name: `Other ${ts}`,
        project_key: `O${String(ts).slice(-6)}`,
        project_type: 'client',
        category: categoryCode,
        start_date: '2026-01-01',
        deadline: '2027-01-01',
        project_manager_id: adminEmpId,
        member_ids: [],
      })
      .expect(201);
    otherPmProjectId = p3.body.project_id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('clones an issue with sub-tasks and creates clones link', async () => {
    const created = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({
        title: 'Original feature',
        task_type_id: taskTypeId,
        allocated_minutes: 120,
        priority: 'high',
        assignee_ids: [devEmpId],
      })
      .expect(201);
    const origId = created.body.task_id;

    const subCreated = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({
        title: 'Sub one',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        priority: 'medium',
        assignee_ids: [devEmpId],
      })
      .expect(201);
    await http()
      .patch(`/tasks/${subCreated.body.task_id}/issue-type`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ convert_to_subtask: true, parent_task_id: origId })
      .expect(200);
    const cloned = await http()
      .post(`/tasks/${origId}/clone`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ include_subtasks: true, include_links: true, include_labels_components: true })
      .expect(201);

    expect(cloned.body.title).toBe(`CLONE - Original feature`);
    expect(cloned.body.stage).toBe('assigned');
    expect(cloned.body.sprint_id).toBeNull();
    expect(cloned.body.task_code).toMatch(new RegExp(`^${srcKey}-\\d+$`));
    const clonedSubCount = await prisma.tasks.count({
      where: { parent_task_id: cloned.body.task_id, deleted_at: null },
    });
    expect(clonedSubCount).toBe(1);

    const links = await http()
      .get(`/tasks/${cloned.body.task_id}/links`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .expect(200);
    expect(JSON.stringify(links.body)).toContain('clones');
  });

  it('moves an issue with completed sub-task and linked bug, records task_key_history & bug history, and resolves old key', async () => {
    const created = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({
        title: 'Movable issue',
        task_type_id: taskTypeId,
        allocated_minutes: 120,
        priority: 'medium',
        assignee_ids: [devEmpId],
      })
      .expect(201);

    const taskId = created.body.task_id;
    const oldCode = created.body.task_code as string;
    const subCreated = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({
        title: 'Done child',
        task_type_id: taskTypeId,
        allocated_minutes: 60,
        priority: 'medium',
        assignee_ids: [devEmpId],
      })
      .expect(201);
    await http()
      .patch(`/tasks/${subCreated.body.task_id}/issue-type`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ convert_to_subtask: true, parent_task_id: taskId })
      .expect(200);
    const subId = subCreated.body.task_id as number;
    const oldSubCode = subCreated.body.task_code as string;

    // Mark sub-task completed through valid transitions to verify completed sub-task moves with parent
    await prisma.tasks.update({ where: { task_id: subId }, data: { stage: 'in_progress', updated_by: devEmpId } });
    await prisma.tasks.update({ where: { task_id: subId }, data: { stage: 'requested', updated_by: devEmpId } });
    await prisma.tasks.update({
      where: { task_id: subId },
      data: {
        stage: 'completed',
        completed_at: new Date(),
        completed_by: pmBothEmpId,
        self_approved: true,
      },
    });

    // Attach a bug assigned to devEmpId (not a member of dstProjectId)
    const bugCreated = await prisma.project_bugs.create({
      data: {
        project_id: srcProjectId,
        task_id: taskId,
        bug_code: `BUG-P5A-${String(ts).slice(-5)}`,
        title: 'Linked bug',
        description: 'Bug desc',
        steps_to_reproduce: 'Step 1',
        expected_result: 'Works',
        actual_result: 'Fails',
        bug_type: 'functional',
        status: 'new',
        assigned_to: devEmpId,
        reported_by: pmBothEmpId,
        priority: 'medium',
        created_by: pmBothEmpId,
      },
    });
    const bugId = bugCreated.bug_id;
    const bugCode = bugCreated.bug_code;

    // PM of source only cannot move to otherPmProjectId
    await http()
      .post(`/tasks/${taskId}/move-project`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ target_project_id: otherPmProjectId })
      .expect(403);

    // Preview shows cleared assignee & moved bug
    const preview = await http()
      .get(`/tasks/${taskId}/move-preview?targetProjectId=${dstProjectId}`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .expect(200);
    expect(preview.body.target_project_key).toBe(dstKey);
    expect(preview.body.moved_bugs).toContain(bugCode);
    expect(preview.body.cleared_bug_assignees.length).toBe(1);

    // Execute move
    const moved = await http()
      .post(`/tasks/${taskId}/move-project`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ target_project_id: dstProjectId })
      .expect(201);

    expect(moved.body.old_task_code).toBe(oldCode);
    expect(moved.body.new_task_code).toMatch(new RegExp(`^${dstKey}-\\d+$`));
    expect(moved.body.moved_subtask_count).toBe(1);

    // Resolve old key & old sub-task key
    const resolved = await http()
      .get(`/issues/resolve/${oldCode}`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .expect(200);
    expect(resolved.body.task_id).toBe(taskId);
    expect(resolved.body.project_id).toBe(dstProjectId);

    const resolvedSub = await http()
      .get(`/issues/resolve/${oldSubCode}`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .expect(200);
    expect(resolvedSub.body.task_id).toBe(subId);

    // Bug moved + assignee reassigned to target PM + bug history written
    const movedBug = await prisma.project_bugs.findUnique({ where: { bug_id: bugId } });
    expect(movedBug?.project_id).toBe(dstProjectId);
    expect(movedBug?.assigned_to).toBe(pmBothEmpId);
    const bugHist = await prisma.activity_logs.findFirst({
      where: { entity_type: 'BUG', entity_id: bugId, event: 'moved_project' },
    });
    expect(bugHist).not.toBeNull();
  });

  it('converts Task -> Sub-task -> Story via PATCH /tasks/:id/issue-type', async () => {
    const parent = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ title: 'Parent issue', task_type_id: taskTypeId, allocated_minutes: 120, assignee_ids: [pmBothEmpId], priority: 'medium' })
      .expect(201);
    const child = await http()
      .post(`/projects/${srcProjectId}/tasks`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ title: 'Convertible issue', task_type_id: taskTypeId, allocated_minutes: 120, assignee_ids: [pmBothEmpId], priority: 'medium' })
      .expect(201);

    const toSub = await http()
      .patch(`/tasks/${child.body.task_id}/issue-type`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ convert_to_subtask: true, parent_task_id: parent.body.task_id })
      .expect(200);
    expect(toSub.body.parent_task_id).toBe(parent.body.task_id);
    expect(toSub.body.issue_type_code).toBe('subtask');

    const toStory = await http()
      .patch(`/tasks/${child.body.task_id}/issue-type`)
      .set('Authorization', `Bearer ${pmBothToken}`)
      .send({ convert_to_subtask: false, issue_type_id: storyTypeId })
      .expect(200);
    expect(toStory.body.parent_task_id).toBeNull();
    expect(toStory.body.issue_type_code).toBe('story');

    // Non-member / unauthorized dev cannot convert if not assignee
    await http()
      .patch(`/tasks/${child.body.task_id}/issue-type`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ convert_to_subtask: true, parent_task_id: parent.body.task_id })
      .expect(403);
  });
});
