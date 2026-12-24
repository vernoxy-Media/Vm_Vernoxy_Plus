import * as path from 'path';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

import * as fs from 'fs';
import * as os from 'os';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { PrismaService } from '../src/core/prisma/prisma.service';

describe('Issue Attachments (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storageDir = '';
  const TEST_PASSWORD = 'Password@123';

  let depId = 0;
  let pmEmpId = 0;
  let memberEmpId = 0;
  let otherMemberEmpId = 0;
  let outsiderEmpId = 0;

  let pmToken = '';
  let memberToken = '';
  let otherMemberToken = '';
  let outsiderToken = '';

  let projectId = 0;
  let taskId = 0;
  let bugId = 0;

  async function loginEmployee(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return res.body.access_token;
  }

  beforeAll(async () => {
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'att-e2e-'));
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_ROOT = storageDir;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    let ipCounter = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.96.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
      next();
    });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);
    const ts = Date.now();
    const passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const dep = await prisma.departments.create({
      data: { name: `Att_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_ATT_${ts}`, dep_id: depId, is_admin: false, is_active: true },
    });

    const createUser = async (name: string, email: string) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9195${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: depId,
          role_id: staffRole.role_id,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({
        data: { emp_id: emp.emp_id, password_hash: passwordHash },
      });
      return emp.emp_id;
    };

    const pmEmail = `att_pm_${ts}@test.local`;
    const memberEmail = `att_mem_${ts}@test.local`;
    const otherEmail = `att_other_${ts}@test.local`;
    const outsiderEmail = `att_out_${ts}@test.local`;

    pmEmpId = await createUser(`ATT PM ${ts}`, pmEmail);
    memberEmpId = await createUser(`ATT Member ${ts}`, memberEmail);
    otherMemberEmpId = await createUser(`ATT Other ${ts}`, otherEmail);
    outsiderEmpId = await createUser(`ATT Outsider ${ts}`, outsiderEmail);

    const project = await prisma.projects.create({
      data: {
        project_no: `ATT-${String(ts).slice(-6)}`,
        project_name: `Attachments E2E ${ts}`,
        project_type: 'Fixed Price',
        project_manager_id: pmEmpId,
        category: 'Web',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2026-12-31'),
        project_status: 'in_progress',
        created_by: pmEmpId,
      },
    });
    projectId = project.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: pmEmpId, role_in_project: 'Project Manager' },
        { project_id: projectId, employee_id: memberEmpId, role_in_project: 'Developer' },
        { project_id: projectId, employee_id: otherMemberEmpId, role_in_project: 'Developer' },
      ],
    });

    const tt = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });

    const task = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET CONSTRAINTS ALL DEFERRED');
      const t = await tx.tasks.create({
        data: {
          task_code: `ATT-${String(ts).slice(-5)}-1`,
          title: `Attachment Task ${ts}`,
          project_id: projectId,
          source: 'project',
          stage: 'in_progress',
          priority: 'medium',
          task_type_id: tt?.lookup_id ?? 1,
          created_by: pmEmpId,
        },
      });
      await tx.task_assignees.create({
        data: { task_id: t.task_id, employee_id: memberEmpId, created_by: pmEmpId },
      });
      return t;
    });
    taskId = task.task_id;

    const bug = await prisma.project_bugs.create({
      data: {
        project_id: projectId,
        bug_code: `BUG-ATT-${String(ts).slice(-5)}`,
        title: `Legacy Bug ${ts}`,
        description: 'Legacy bug description',
        steps_to_reproduce: '1. Open page',
        expected_result: 'Works',
        actual_result: 'Fails',
        bug_type: 'functional',
        status: 'new',
        assigned_to: memberEmpId,
        reported_by: pmEmpId,
        attachment_url: '/files/legacy/old-screenshot.png',
        created_by: pmEmpId,
      },
    });
    bugId = bug.bug_id;

    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    otherMemberToken = await loginEmployee(otherEmail);
    outsiderToken = await loginEmployee(outsiderEmail);
  }, 60000);

  afterAll(async () => {
    try {
      if (taskId) {
        await prisma.$executeRaw`
          UPDATE attachments SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE entity_type = 'TASK' AND entity_id = ${taskId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE tasks SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE task_id = ${taskId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE task_assignees SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE task_id = ${taskId} AND deleted_at IS NULL
        `;
      }
      if (bugId) {
        await prisma.$executeRaw`
          UPDATE attachments SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE entity_type = 'PROJECT_BUG' AND entity_id = ${bugId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE project_bugs SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE bug_id = ${bugId} AND deleted_at IS NULL
        `;
      }
      if (projectId) {
        await prisma.$executeRaw`
          UPDATE project_members SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE project_id = ${projectId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE projects SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE project_id = ${projectId} AND deleted_at IS NULL
        `;
      }
      const empIds = [pmEmpId, memberEmpId, otherMemberEmpId, outsiderEmpId].filter(Boolean);
      if (empIds.length > 0) {
        await prisma.$executeRaw`
          UPDATE employees SET deleted_at = clock_timestamp()
          WHERE emp_id = ANY(${empIds}::int[]) AND deleted_at IS NULL
        `;
      }
      if (depId) {
        await prisma.$executeRaw`
          UPDATE roles SET deleted_at = clock_timestamp() WHERE dep_id = ${depId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE departments SET deleted_at = clock_timestamp() WHERE dep_id = ${depId} AND deleted_at IS NULL
        `;
      }
    } finally {
      delete process.env.STORAGE_ROOT;
      if (storageDir) fs.rmSync(storageDir, { recursive: true, force: true });
      await app.close();
    }
  });

  it('enforces auth on generic routes, upload/list/download/delete on tasks & bugs, rejects bad types, and keeps legacy URL', async () => {
    // 1. Generic /attachments GET routes require JWT now
    await request(app.getHttpServer())
      .get(`/attachments/TASK/${taskId}`)
      .expect(401);

    // 2. Reject SVG & empty file on task upload
    await request(app.getHttpServer())
      .post(`/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('file', Buffer.from('<svg></svg>'), {
        filename: 'xss.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('file', Buffer.alloc(0), {
        filename: 'empty.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    // 3. Upload valid PNG to task as member
    const upTaskRes = await request(app.getHttpServer())
      .post(`/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('file', Buffer.from('FAKEPNG'), {
        filename: 'spec.png',
        contentType: 'image/png',
      })
      .expect(201);
    const taskAttId = upTaskRes.body.attachment_id;
    expect(taskAttId).toBeGreaterThan(0);

    // 4. Outsider cannot access generic attachment route or task attachment route
    await request(app.getHttpServer())
      .get(`/attachments/TASK/${taskId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/attachments/${taskAttId}/download`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // 5. Member lists and downloads task attachment
    const listTaskRes = await request(app.getHttpServer())
      .get(`/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listTaskRes.body).toHaveLength(1);
    expect(listTaskRes.body[0].file_name).toBe('spec.png');

    const dlTaskRes = await request(app.getHttpServer())
      .get(`/tasks/${taskId}/attachments/${taskAttId}/download`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(dlTaskRes.body.toString()).toBe('FAKEPNG');

    // 6. Another member cannot delete member's attachment (403); PM can (200)
    await request(app.getHttpServer())
      .delete(`/attachments/${taskAttId}`)
      .set('Authorization', `Bearer ${otherMemberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/tasks/${taskId}/attachments/${taskAttId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);

    // 7. Bug attachments: upload PDF, list returns legacy_attachment_url + items, download & delete
    const upBugRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/bugs/${bugId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('file', Buffer.from('%PDF-1.4 test'), {
        filename: 'repro.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const bugAttId = upBugRes.body.attachment_id;

    const listBugRes = await request(app.getHttpServer())
      .get(`/projects/${projectId}/bugs/${bugId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listBugRes.body.legacy_attachment_url).toBe('/files/legacy/old-screenshot.png');
    expect(listBugRes.body.items).toHaveLength(1);
    expect(listBugRes.body.items[0].file_name).toBe('repro.pdf');

    // Other member who is not bug assignee/reporter gets 403
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/bugs/${bugId}/attachments`)
      .set('Authorization', `Bearer ${otherMemberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/projects/${projectId}/bugs/${bugId}/attachments/${bugAttId}/download`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/bugs/${bugId}/attachments/${bugAttId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
  }, 30000);
});
