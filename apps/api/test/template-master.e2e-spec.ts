import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as path from 'path';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AUTH_TOKENS } from '../src/modules/auth/application/ports/tokens';
import { InMemoryMailAdapter } from '../src/modules/auth/infrastructure/mail/in-memory-mail.adapter';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { assertTestEnvironment } from '../src/core/utils/env-guard';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

describe('Template Master & Self-Service Salary Slips (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let nonAdminToken: string;
  let createdTemplateId: number;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);

    const mailAdapter = new InMemoryMailAdapter();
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
      req.headers['x-forwarded-for'] = `10.89.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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

    let adminDep = await prisma.departments.findFirst({ where: { name: 'Admin', deleted_at: null } });
    if (!adminDep) {
      adminDep = await prisma.departments.create({ data: { name: 'Admin', is_active: true } });
    }
    let adminRole = await prisma.roles.findFirst({
      where: { dep_id: adminDep.dep_id, is_admin: true, deleted_at: null },
    });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: 'Admin', dep_id: adminDep.dep_id, is_admin: true, is_active: true },
      });
    }
    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: adminDep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: 'Staff', dep_id: adminDep.dep_id, is_admin: false, is_active: true },
      });
    }

    const ensureUser = async (email: string, code: string, name: string, roleId: number) => {
      let emp = await prisma.employees.findFirst({ where: { email, deleted_at: null } });
      if (!emp) {
        emp = await prisma.employees.create({
          data: {
            employee_code: code,
            name,
            email,
            mob: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
            dep_id: adminDep!.dep_id,
            role_id: roleId,
            status: 'Active',
            joining_date: new Date('2026-01-01'),
          },
        });
      }
      const existingCred = await prisma.employee_credentials.findFirst({ where: { emp_id: emp.emp_id } });
      if (existingCred) {
        await prisma.employee_credentials.update({
          where: { credential_id: existingCred.credential_id },
          data: { password_hash: passwordHash },
        });
      } else {
        await prisma.employee_credentials.create({
          data: {
            emp_id: emp.emp_id,
            password_hash: passwordHash,
          },
        });
      }
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: TEST_PASSWORD });
      return loginRes.body.access_token as string;
    };

    adminToken = await ensureUser('tpl-admin@test.local', 'EMP-TPL-ADM', 'Template Admin', adminRole.role_id);
    nonAdminToken = await ensureUser('tpl-staff@test.local', 'EMP-TPL-STF', 'Template Staff', staffRole.role_id);
  });

  afterAll(async () => {
    if (createdTemplateId) {
      await prisma.document_templates.deleteMany({ where: { template_id: createdTemplateId } });
    }
    await app.close();
  });

  it('rejects non-admin access to /api/v1/admin/templates', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/templates')
      .set('Authorization', `Bearer ${nonAdminToken}`);
    expect(res.status).toBe(403);
  });

  it('allows admin to create, list, sanitize, toggle, and soft-delete a template', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/admin/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Intern Confirmation',
        category: 'internship_confirmation',
        purpose: 'E2E verification template',
        content_html: '<div><script>alert(1)</script><p>Welcome {{employee_name}}</p></div>',
        is_active: true,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.content_html).not.toContain('<script');
    createdTemplateId = createRes.body.template_id;

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/admin/templates?category=internship_confirmation&status=active&search=E2E')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.some((t: any) => t.template_id === createdTemplateId)).toBe(true);

    const deactivateRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/templates/${createdTemplateId}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.is_active).toBe(false);

    const activateRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/templates/${createdTemplateId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.is_active).toBe(true);

    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/admin/templates/${createdTemplateId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(204);
  });

  it('allows employee to list own released slips and returns 404 for unreleased period', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/payroll/my-slips')
      .set('Authorization', `Bearer ${nonAdminToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);

    const detailRes = await request(app.getHttpServer())
      .get('/api/v1/payroll/my-slips/2099/12')
      .set('Authorization', `Bearer ${nonAdminToken}`);
    expect(detailRes.status).toBe(404);
  });
});
