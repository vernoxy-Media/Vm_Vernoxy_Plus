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

describe('Board Settings (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const TEST_PASSWORD = 'Password@123';

  let depId = 0;
  let pmEmpId = 0;
  let memberEmpId = 0;
  let outsiderEmpId = 0;

  let pmToken = '';
  let memberToken = '';
  let outsiderToken = '';

  let projectId = 0;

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
      req.headers['x-forwarded-for'] = `10.97.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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
      data: { name: `BS_E2E_Dep_${ts}`, is_active: true },
    });
    depId = dep.dep_id;

    const staffRole = await prisma.roles.create({
      data: { role_name: `Staff_BS_${ts}`, dep_id: depId, is_admin: false, is_active: true },
    });

    const createUser = async (name: string, email: string) => {
      const emp = await prisma.employees.create({
        data: {
          name,
          email,
          mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`,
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

    const pmEmail = `bs_pm_${ts}@test.local`;
    const memberEmail = `bs_member_${ts}@test.local`;
    const outsiderEmail = `bs_outsider_${ts}@test.local`;

    pmEmpId = await createUser(`BS PM ${ts}`, pmEmail);
    memberEmpId = await createUser(`BS Member ${ts}`, memberEmail);
    outsiderEmpId = await createUser(`BS Outsider ${ts}`, outsiderEmail);

    const project = await prisma.projects.create({
      data: {
        project_no: `BS-${String(ts).slice(-6)}`,
        project_name: `Board Settings E2E ${ts}`,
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
      ],
    });

    pmToken = await loginEmployee(pmEmail);
    memberToken = await loginEmployee(memberEmail);
    outsiderToken = await loginEmployee(outsiderEmail);
  }, 60000);

  afterAll(async () => {
    try {
      if (projectId) {
        await prisma.$executeRaw`
          UPDATE project_board_settings SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE project_id = ${projectId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE project_members SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE project_id = ${projectId} AND deleted_at IS NULL
        `;
        await prisma.$executeRaw`
          UPDATE projects SET deleted_at = clock_timestamp(), deleted_by = ${pmEmpId}
          WHERE project_id = ${projectId} AND deleted_at IS NULL
        `;
      }
      const empIds = [pmEmpId, memberEmpId, outsiderEmpId].filter(Boolean);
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
      await app.close();
    }
  });

  it('returns defaults, enforces PM/Admin RBAC on PUT, validates input, and logs project activity', async () => {
    // 1. Member gets defaults when no row exists
    const defRes = await request(app.getHttpServer())
      .get(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(defRes.body.swimlane).toBe('none');
    expect(defRes.body.wip_limits).toEqual({});
    expect(defRes.body.card_fields).toContain('story_points');
    expect(defRes.body.quick_filters).toEqual([]);

    // 2. Outsider gets 403 on GET
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // 3. Regular member gets 403 on PUT
    await request(app.getHttpServer())
      .put(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ swimlane: 'epic' })
      .expect(403);

    // 4. Validation error on invalid WIP limit
    await request(app.getHttpServer())
      .put(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ swimlane: 'epic', wip_limits: { in_progress: 0 } })
      .expect(400);

    // 5. PM updates board settings
    const putRes = await request(app.getHttpServer())
      .put(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        swimlane: 'epic',
        wip_limits: { in_progress: 2, in_qa: 3 },
        card_fields: ['story_points', 'epic', 'priority', 'assignee'],
        quick_filters: [
          { id: 'qf_high', name: 'High priority', criteria: { priority: 'high' } },
        ],
      })
      .expect(200);

    expect(putRes.body.swimlane).toBe('epic');
    expect(putRes.body.wip_limits).toEqual({ in_progress: 2, in_qa: 3 });
    expect(putRes.body.card_fields).toEqual(['story_points', 'epic', 'priority', 'assignee']);
    expect(putRes.body.quick_filters).toHaveLength(1);
    expect(putRes.body.row_version).toBe(1);

    // 6. Second update increments row_version
    const putRes2 = await request(app.getHttpServer())
      .put(`/projects/${projectId}/board-settings`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        swimlane: 'assignee',
        wip_limits: { in_progress: 2 },
        card_fields: ['story_points', 'epic', 'priority', 'assignee'],
        quick_filters: [],
      })
      .expect(200);
    expect(putRes2.body.row_version).toBe(2);
    expect(putRes2.body.swimlane).toBe('assignee');

    // 7. Activity log was recorded
    const logs = await prisma.activity_logs.findMany({
      where: {
        entity_type: 'PROJECT',
        entity_id: projectId,
        event: 'board_settings_updated',
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  }, 60000);
});
