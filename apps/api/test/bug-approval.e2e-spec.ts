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

describe('Bug approval (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';

  let depId = 0;
  let adminEmpId = 0;
  let pmEmpId = 0;
  let memberEmpId = 0;
  let testerEmpId = 0;
  let outsiderEmpId = 0;

  let pmToken = '';
  let testerToken = '';
  let memberToken = '';
  let outsiderToken = '';

  let projectId = 0;
  let bugId = 0;
  const createdBugIds: number[] = [];

  async function loginEmployee(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return res.body.access_token;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    let ipCounter = 1;
    app.use((req: any, _res: any, next: any) => {
      req.headers['x-forwarded-for'] = `10.98.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
      data: { name: `BugAppr_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const adminRole = await prisma.roles.create({
      data: { role_name: `Admin_BGA_${ts}`, dep_id: depId, is_admin: true, is_active: true },
    });
    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_BGA_${ts}`, dep_id: depId, is_admin: false, is_active: true },
    });

    const createUser = async (name: string, email: string, roleId: number) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: depId,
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

    const emails = {
      admin: `bga_admin_${ts}@vernoxy.com`,
      pm: `bga_pm_${ts}@vernoxy.com`,
      member: `bga_mem_${ts}@vernoxy.com`,
      tester: `bga_tst_${ts}@vernoxy.com`,
      outsider: `bga_out_${ts}@vernoxy.com`,
    };

    adminEmpId = (await createUser('BGA Admin', emails.admin, adminRole.role_id)).emp_id;
    pmEmpId = (await createUser('BGA PM', emails.pm, staffRole.role_id)).emp_id;
    memberEmpId = (await createUser('BGA Member', emails.member, staffRole.role_id)).emp_id;
    testerEmpId = (await createUser('BGA Tester', emails.tester, staffRole.role_id)).emp_id;
    outsiderEmpId = (await createUser('BGA Outsider', emails.outsider, staffRole.role_id)).emp_id;

    pmToken = await loginEmployee(emails.pm);
    memberToken = await loginEmployee(emails.member);
    testerToken = await loginEmployee(emails.tester);
    outsiderToken = await loginEmployee(emails.outsider);

    const p = await prisma.projects.create({
      data: {
        project_no: `PRJ-BGA-${ts.toString().slice(-6)}`,
        project_name: 'Bug Approval Project',
        project_type: 'Fixed Price',
        category: 'Web',
        project_status: 'in_progress',
        start_date: new Date('2026-01-01'),
        deadline: new Date('2027-01-01'),
        project_manager_id: pmEmpId,
        created_by: adminEmpId,
      },
    });
    projectId = p.project_id;

    await prisma.project_members.createMany({
      data: [
        { project_id: projectId, employee_id: memberEmpId, role_in_project: 'Developer' },
        { project_id: projectId, employee_id: testerEmpId, role_in_project: 'QA' },
      ],
    });
  }, 60000);

  afterAll(async () => {
    try {
      const now = new Date();
      const testEmpIds = [adminEmpId, pmEmpId, memberEmpId, testerEmpId, outsiderEmpId].filter(Boolean);
      if (createdBugIds.length) {
        await prisma.notifications.updateMany({
          where: { entity_type: 'bug', entity_id: { in: createdBugIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
        await prisma.project_bugs.updateMany({
          where: { bug_id: { in: createdBugIds }, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
      if (testEmpIds.length) {
        // The test admin must not go on receiving the notifications of other suites
        await prisma.employees.updateMany({ where: { emp_id: { in: testEmpIds } }, data: { status: 'Inactive' } });
      }
      if (projectId) {
        await prisma.project_members.updateMany({
          where: { project_id: projectId, deleted_at: null },
          data: { deleted_at: now },
        });
        await prisma.projects.updateMany({
          where: { project_id: projectId, deleted_at: null },
          data: { deleted_at: now, deleted_by: adminEmpId },
        });
      }
    } finally {
      if (app) await app.close();
    }
  });

  const moveBug = (token: string, status: string, note?: string) =>
    request(app.getHttpServer())
      .patch(`/projects/${projectId}/bugs/${bugId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status, note });
  const kindsOf = async (empId: number) =>
    (await prisma.notifications.findMany({ where: { recipient_id: empId, entity_type: 'bug', entity_id: bugId }, orderBy: { notification_id: 'asc' } })).map((n) => n.kind);

  const reportBug = async (title: string) => {
    const bugType = await prisma.master_lookup.findFirstOrThrow({
      where: { lookup_type: 'bug_type', code: { not: 'other' }, is_active: true, deleted_at: null },
    });
    const created = await request(app.getHttpServer())
      .post(`/projects/${projectId}/bugs`)
      .set('Authorization', `Bearer ${testerToken}`)
      .send({
        title,
        description: 'd',
        steps_to_reproduce: 's',
        expected_result: 'e',
        actual_result: 'a',
        assigned_to: memberEmpId,
        bug_type: bugType.code,
      })
      .expect(201);
    bugId = created.body.bug_id;
    createdBugIds.push(bugId);
  };

  it('asks the project manager and the admin to accept a new bug, and blocks development until they do', async () => {
    // The longest title allowed: the notification text must still fit its column
    await reportBug('T'.repeat(200));

    expect(await kindsOf(pmEmpId)).toEqual(['bug_review_requested']);
    expect(await kindsOf(adminEmpId)).toEqual(['bug_review_requested']);
    expect(await kindsOf(memberEmpId)).toEqual(['bug_assigned']);
    expect(await kindsOf(testerEmpId)).toEqual([]);

    // The link in the notification opens for the project manager, who neither reported the bug nor is assigned to it
    const location = (token: string) =>
      request(app.getHttpServer()).get(`/projects/bug-location/${bugId}`).set('Authorization', `Bearer ${token}`);
    expect((await location(pmToken).expect(200)).body).toEqual({ bug_id: bugId, project_id: projectId });
    await location(outsiderToken).expect(403);

    // Neither the developer nor the tester can accept it or start work
    await moveBug(memberToken, 'open').expect(403);
    await moveBug(memberToken, 'dev_in_progress').expect(403);
    await moveBug(testerToken, 'open').expect(403);

    await moveBug(pmToken, 'open').expect(200);
    await moveBug(memberToken, 'dev_in_progress').expect(403);
    await moveBug(pmToken, 'ready_for_dev').expect(200);
    expect(await kindsOf(memberEmpId)).toEqual(['bug_assigned', 'bug_assigned']);
    await moveBug(memberToken, 'dev_in_progress').expect(200);
  }, 60000);

  it('tells the reporter when their bug is closed as not a bug', async () => {
    await reportBug('R'.repeat(200));
    await moveBug(pmToken, 'open').expect(200);
    expect(await kindsOf(testerEmpId)).toEqual([]);
    // A reason is needed, and the longest one still fits the notification and the history
    await moveBug(pmToken, 'not_a_bug').expect(400);
    await moveBug(pmToken, 'not_a_bug', '   ').expect(400);
    await moveBug(pmToken, 'not_a_bug', 'x'.repeat(201)).expect(400);
    const reason = `Works as designed ${'x'.repeat(182)}`;
    const closed = await moveBug(pmToken, 'not_a_bug', reason).expect(200);
    expect(closed.body.history.find((h: any) => h.to_status === 'not_a_bug').note).toBe(reason);
    const told = await prisma.notifications.findFirstOrThrow({ where: { recipient_id: testerEmpId, entity_type: 'bug', entity_id: bugId } });
    expect(told.body).toContain('Reason: Works as designed');
    expect(await kindsOf(testerEmpId)).toEqual(['bug_rejected']);
    expect(await kindsOf(memberEmpId)).toEqual(['bug_assigned']);
  }, 60000);
});
