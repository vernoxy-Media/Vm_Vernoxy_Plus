import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
const request = require('supertest');
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';

import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { AUTH_TOKENS } from '../src/modules/auth/application/ports/tokens';
import { InMemoryMailAdapter } from '../src/modules/auth/infrastructure/mail/in-memory-mail.adapter';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

describe('Task Comments Collaboration API (e2e)', () => {
  jest.setTimeout(180000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let staff1Token: string;
  let outsiderToken: string;

  let adminEmpId: number;
  let staff1EmpId: number;
  let outsiderEmpId: number;
  let taskId: number;
  let completedTaskId: number;

  async function loginEmployee(email: string): Promise<string> {
    mailAdapter.clear();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    if (res.body.access_token) return res.body.access_token;
    const otp = mailAdapter.getLatestEmailFor(email)?.code || res.body.otp_code;
    const verify = await request(app.getHttpServer())
      .post('/api/v1/auth/login/verify')
      .send({ challenge_id: res.body.challenge_id, code: otp })
      .expect(200);
    return verify.body.access_token;
  }

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);

    mailAdapter = new InMemoryMailAdapter();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AUTH_TOKENS.MailPort)
      .useValue(mailAdapter)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['\\.well-known/(.*)'] });
    app.getHttpAdapter().getInstance().set('trust proxy', true);

    let ipCounter = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.91.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
      next();
    });

    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());

    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    const passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const ts = Date.now();
    let dep = await prisma.departments.findFirst({ where: { name: 'Engineering_E2E', deleted_at: null } });
    if (!dep) {
      dep = await prisma.departments.create({ data: { name: 'Engineering_E2E', is_active: true } });
    }

    let adminRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null },
    });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: `Admin_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }

    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep!.dep_id,
          role_id: roleId,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({
        data: { emp_id: emp.emp_id, password_hash: passwordHash },
      });
      return emp;
    };

    const adminEmail = `tc_admin_${ts}@vernoxy.com`;
    const staff1Email = `tc_staff1_${ts}@vernoxy.com`;
    const outsiderEmail = `tc_outsider_${ts}@vernoxy.com`;

    adminEmpId = (await createUser('TC Admin', adminEmail, adminRole.role_id)).emp_id;
    staff1EmpId = (await createUser('TC Staff One', staff1Email, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('TC Outsider', outsiderEmail, staffRole.role_id)).emp_id;

    adminToken = await loginEmployee(adminEmail);
    staff1Token = await loginEmployee(staff1Email);
    outsiderToken = await loginEmployee(outsiderEmail);

    let taskType = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!taskType) {
      taskType = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_${ts}`, label: 'E2E Task', is_active: true },
      });
    }

    const createdTask = await prisma.tasks.create({
      data: {
        task_code: `TSK-E2E-${ts}`,
        title: 'Task for comments e2e',
        stage: 'assigned',
        priority: 'medium',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 60,
        created_by: adminEmpId,
        task_assignees: {
          create: [{ employee_id: staff1EmpId, created_by: adminEmpId }],
        },
      },
    });
    taskId = createdTask.task_id;

    const doneTask = await prisma.tasks.create({
      data: {
        task_code: `TSK-E2E-DONE-${ts}`,
        title: 'Completed locked task for comments e2e',
        stage: 'assigned',
        priority: 'high',
        task_type_id: taskType.lookup_id,
        allocated_minutes: 60,
        created_by: adminEmpId,
        task_assignees: {
          create: [{ employee_id: staff1EmpId, created_by: adminEmpId }],
        },
      },
    });
    // The DB stage machine only allows assigned -> in_progress -> requested -> completed,
    // and assignees cannot be added once a task is completed, so walk the real flow.
    await prisma.tasks.update({ where: { task_id: doneTask.task_id }, data: { stage: 'in_progress', updated_by: staff1EmpId } });
    await prisma.tasks.update({ where: { task_id: doneTask.task_id }, data: { stage: 'requested', updated_by: staff1EmpId } });
    await prisma.tasks.update({
      where: { task_id: doneTask.task_id },
      data: { stage: 'completed', completed_at: new Date(), completed_by: adminEmpId, updated_by: adminEmpId },
    });
    completedTaskId = doneTask.task_id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated requests with 401 and non-viewers with 403', async () => {
    await request(app.getHttpServer()).get(`/api/v1/tasks/${taskId}/comments`).expect(401);

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ body: 'Cannot post here' })
      .expect(403);
  });

  it('supports comment, 1-level reply, reactions, edit author-only, admin delete, and attachments', async () => {
    const mentionableRes = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/mentionable`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .expect(200);
    expect(Array.isArray(mentionableRes.body)).toBe(true);
    expect(mentionableRes.body.some((e: any) => e.emp_id === adminEmpId)).toBe(true);

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${staff1Token}`)
      .field('entity_type', 'task_comment')
      .field('entity_id', '0')
      .attach('file', Buffer.from('hello comment file'), {
        filename: 'note.txt',
        contentType: 'text/plain',
      })
      .expect(201);
    const attachmentId = uploadRes.body.attachment_id;

    const topRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        body: 'Initial comment @TC Admin <script>alert(1)</script>',
        mentioned_emp_ids: [adminEmpId],
        attachment_ids: [attachmentId],
      })
      .expect(201);
    const topCommentId = topRes.body.comment_id;
    expect(topRes.body.attachments).toHaveLength(1);
    expect(topRes.body.mentioned_emp_ids).toEqual([adminEmpId]);

    const replyRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ body: 'Reply depth 1', parent_comment_id: topCommentId })
      .expect(201);
    const replyId = replyRes.body.comment_id;

    // 2-level reply must be rejected
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ body: 'Depth 2 not allowed', parent_comment_id: replyId })
      .expect(400);

    // Toggle emoji reaction on and off
    const reactOn = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments/${topCommentId}/reactions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ emoji: '👍' })
      .expect(200);
    expect(reactOn.body.added).toBe(true);
    expect(reactOn.body.reactions).toEqual([
      expect.objectContaining({ emoji: '👍', count: 1, reacted_by_me: true }),
    ]);

    const reactOff = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/comments/${topCommentId}/reactions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ emoji: '👍' })
      .expect(200);
    expect(reactOff.body.added).toBe(false);
    expect(reactOff.body.reactions).toEqual([]);

    // Non-author (even admin) cannot edit another author's comment
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/comments/${topCommentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ body: 'Admin edit attempt' })
      .expect(403);

    // Author can edit
    const edited = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/comments/${topCommentId}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ body: 'Edited body', mentioned_emp_ids: [adminEmpId] })
      .expect(200);
    expect(edited.body.is_edited).toBe(true);
    expect(edited.body.body).toBe('Edited body');

    // Author deletes parent comment: must preserve other user's reply under a deleted placeholder
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${taskId}/comments/${topCommentId}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .expect(200);

    const afterParentDelete = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(afterParentDelete.body).toHaveLength(1);
    expect(afterParentDelete.body[0]).toMatchObject({
      comment_id: topCommentId,
      is_deleted: true,
      body: 'This comment was deleted',
    });
    expect(afterParentDelete.body[0].replies).toHaveLength(1);
    expect(afterParentDelete.body[0].replies[0].comment_id).toBe(replyId);

    // Admin can delete reply
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${taskId}/comments/${replyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('comments and reacts on a COMPLETED task without modifying tasks.updated_at or row_version', async () => {
    const before = await prisma.tasks.findUniqueOrThrow({
      where: { task_id: completedTaskId },
      select: { updated_at: true, row_version: true },
    });

    const created = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${completedTaskId}/comments`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ body: 'Follow-up after task completion' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${completedTaskId}/comments/${created.body.comment_id}/reactions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ emoji: '🎉' })
      .expect(200);

    const after = await prisma.tasks.findUniqueOrThrow({
      where: { task_id: completedTaskId },
      select: { updated_at: true, row_version: true },
    });

    expect(after.row_version).toBe(before.row_version);
    expect(after.updated_at?.toISOString() ?? null).toBe(
      before.updated_at?.toISOString() ?? null,
    );
  });
});
