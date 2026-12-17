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

describe('Time Tracking Settings & Duration API (e2e)', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';

  let adminToken: string;
  let staffToken: string;
  let adminEmpId: number;
  let staffEmpId: number;
  let taskTypeId: number;

  let prevHours = '8';
  let prevDays = '5';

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
      req.headers['x-forwarded-for'] = `10.96.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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

    const existing = await prisma.app_settings.findMany({
      where: {
        deleted_at: null,
        setting_key: {
          in: ['time_tracking_working_hours_per_day', 'time_tracking_working_days_per_week'],
        },
      },
    });
    for (const r of existing) {
      if (r.setting_key === 'time_tracking_working_hours_per_day') prevHours = r.setting_value;
      if (r.setting_key === 'time_tracking_working_days_per_week') prevDays = r.setting_value;
    }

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
        data: { role_name: `Admin_TTS_${ts}`, dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }
    let staffRole = await prisma.roles.findFirst({
      where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null },
    });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_TTS_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const adminEmail = `tts_admin_${ts}@vernoxy.com`;
    const staffEmail = `tts_staff_${ts}@vernoxy.com`;
    const a = await prisma.employees.create({
      data: {
        name: 'TTS Admin',
        email: adminEmail,
        mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`,
        dep_id: dep.dep_id,
        role_id: adminRole.role_id,
        status: 'Active',
        joining_date: new Date('2026-01-01'),
      },
    });
    await prisma.employee_credentials.create({ data: { emp_id: a.emp_id, password_hash: passwordHash } });
    adminEmpId = a.emp_id;

    const s = await prisma.employees.create({
      data: {
        name: 'TTS Staff',
        email: staffEmail,
        mob: `+9196${Math.floor(10000000 + Math.random() * 90000000)}`,
        dep_id: dep.dep_id,
        role_id: staffRole.role_id,
        status: 'Active',
        joining_date: new Date('2026-01-01'),
      },
    });
    await prisma.employee_credentials.create({ data: { emp_id: s.emp_id, password_hash: passwordHash } });
    staffEmpId = s.emp_id;

    adminToken = await loginEmployee(adminEmail);
    staffToken = await loginEmployee(staffEmail);

    let tt = await prisma.master_lookup.findFirst({
      where: { lookup_type: 'task_type', is_active: true, deleted_at: null },
    });
    if (!tt) {
      tt = await prisma.master_lookup.create({
        data: { lookup_type: 'task_type', code: `e2e_tts_${ts}`, label: 'TTS Task', is_active: true },
      });
    }
    taskTypeId = tt.lookup_id;
  });

  afterAll(async () => {
    // Restore original settings cleanly
    if (prisma) {
      await prisma.app_settings.updateMany({
        where: { setting_key: 'time_tracking_working_hours_per_day', deleted_at: null },
        data: { setting_value: prevHours },
      });
      await prisma.app_settings.updateMany({
        where: { setting_key: 'time_tracking_working_days_per_week', deleted_at: null },
        data: { setting_value: prevDays },
      });
    }
    if (app) await app.close();
  });

  it('reads working hours for any user, restricts updates & history to Admin, and applies conversion on duration strings', async () => {
    // Any employee can read
    const initial = await request(app.getHttpServer())
      .get('/api/v1/settings/time-tracking')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(initial.body.working_hours_per_day).toBeDefined();
    expect(initial.body.working_days_per_week).toBeDefined();

    // Non-admin gets 403 on update and history
    await request(app.getHttpServer())
      .patch('/api/v1/settings/time-tracking')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ working_hours_per_day: 6, working_days_per_week: 5 })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/settings/time-tracking/history')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Admin updates settings to 6h/day, 4d/week
    const updated = await request(app.getHttpServer())
      .patch('/api/v1/settings/time-tracking')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ working_hours_per_day: 6, working_days_per_week: 4 })
      .expect(200);
    expect(updated.body.working_hours_per_day).toBe(6);
    expect(updated.body.working_days_per_week).toBe(4);

    // Change log records the update
    const history = await request(app.getHttpServer())
      .get('/api/v1/settings/time-tracking/history')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Array.isArray(history.body)).toBe(true);
    expect(history.body.some((h: any) => String(h.summary).includes('6h/day × 4d/week'))).toBe(true);

    // Duration string parsing on PATCH /tasks/:id/estimates uses the configured 6h/day!
    const taskRes = await request(app.getHttpServer())
      .post('/api/v1/admin/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Custom duration test task',
        priority: 'medium',
        allocated_duration: '1d 30m',
        assignee_ids: [staffEmpId],
        task_type_id: taskTypeId,
      })
      .expect(201);
    expect(taskRes.body.allocated_minutes).toBe(6 * 60 + 30);

    const estRes = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskRes.body.task_id}/estimates`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ allocated_duration: '1w' })
      .expect(200);
    expect(estRes.body.allocated_minutes).toBe(4 * 6 * 60);
  });
});
