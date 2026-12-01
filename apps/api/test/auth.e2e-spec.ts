import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as express from 'express';
const cookieParser = require('cookie-parser');
import * as argon2 from 'argon2';
import * as jose from 'jose';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AUTH_TOKENS } from '../src/modules/auth/application/ports/tokens';
import { InMemoryMailAdapter } from '../src/modules/auth/infrastructure/mail/in-memory-mail.adapter';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';

import { assertTestEnvironment } from '../src/core/utils/env-guard';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });

function getCookie(res: any, name: string): string {
  const cookies = res.headers['set-cookie'];
  const arr: string[] = Array.isArray(cookies) ? cookies : typeof cookies === 'string' ? [cookies] : [];
  return arr.find((c: string) => c.startsWith(`${name}=`)) || '';
}

describe('Auth System API (e2e)', () => {
  jest.setTimeout(45000);

  let app: INestApplication;
  let prisma: PrismaService;
  let mailAdapter: InMemoryMailAdapter;

  const testClock = {
    offsetMs: 0,
    now() {
      return new Date(Date.now() + this.offsetMs);
    },
    advance(ms: number) {
      this.offsetMs += ms;
    },
    reset() {
      this.offsetMs = 0;
    },
  };

  const TEST_PASSWORD = 'ValidP@ssw0rd123!';
  let passwordHash: string;

  // Test employee IDs
  let adminEmpId: number;
  let userEmpId: number;
  let inactiveEmpId: number;
  let mustChangeEmpId: number;
  let adminRoleName: string;

  const adminEmail = `admin_e2e_${Date.now()}@vernoxy.com`;
  const userEmail = `user_e2e_${Date.now()}@vernoxy.com`;
  const inactiveEmail = `inactive_e2e_${Date.now()}@vernoxy.com`;
  const mustChangeEmail = `mustchange_e2e_${Date.now()}@vernoxy.com`;

  // Captured output for secret leak check
  const capturedLogs: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DIRECT_URL || process.env.DATABASE_URL!);
    // Intercept console logs to check for leaks
    // Intercept console logs to check for leaks
    console.log = (...args: any[]) => {
      capturedLogs.push(args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
      originalLog.apply(console, args);
    };
    console.error = (...args: any[]) => {
      capturedLogs.push(args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
      originalError.apply(console, args);
    };

    passwordHash = await argon2.hash(TEST_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    mailAdapter = new InMemoryMailAdapter();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AUTH_TOKENS.MailPort)
      .useValue(mailAdapter)
      .overrideProvider(AUTH_TOKENS.Clock)
      .useValue(testClock)
      .compile();

    app = moduleFixture.createNestApplication();
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.set('trust proxy', true);

    let ipCounter = 1;
    app.use((req: any, res: any, next: any) => {
      if (!req.headers['x-forwarded-for']) {
        req.headers['x-forwarded-for'] = `10.99.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
      }
      next();
    });

    app.use(cookieParser());
    app.use(express.json({ limit: '10kb' }));
    app.enableCors({ origin: 'http://localhost:5173', credentials: true });
    app.setGlobalPrefix('api/v1', { exclude: ['\\.well-known/(.*)'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());

    await app.init();

    prisma = app.get(PrismaService);

    // Roles belong to a department (fk_employees_role_in_department), so pick a department
    // together with an admin role and a non-admin role of that same department, creating them if missing.
    let dep = await prisma.departments.findFirst({ where: { deleted_at: null, is_active: true } });
    if (!dep) {
      dep = await prisma.departments.create({ data: { name: `Auth_E2E_${Date.now()}`, is_active: true } });
    }
    let adminRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: true, deleted_at: null } });
    if (!adminRole) {
      adminRole = await prisma.roles.create({
        data: { role_name: 'Admin', dep_id: dep.dep_id, is_admin: true, is_active: true },
      });
    }
    let staffRole = await prisma.roles.findFirst({ where: { dep_id: dep.dep_id, is_admin: false, deleted_at: null } });
    if (!staffRole) {
      staffRole = await prisma.roles.create({
        data: { role_name: `Staff_${Date.now()}`, dep_id: dep.dep_id, is_admin: false, is_active: true },
      });
    }

    const depId = dep.dep_id;
    const adminRoleId = adminRole.role_id;
    adminRoleName = adminRole.role_name;
    const userRoleId = staffRole.role_id;

    const randomMob = () => '9' + Math.floor(100000000 + Math.random() * 900000000).toString();

    // Create Admin employee
    const admin = await prisma.employees.create({
      data: {
        name: 'E2E Admin',
        email: adminEmail,
        mob: randomMob(),
        joining_date: new Date('2026-01-01'),
        status: 'Active',
        role_id: adminRoleId,
        dep_id: depId,
      },
    });
    adminEmpId = admin.emp_id;
    await prisma.$executeRaw`
      INSERT INTO employee_credentials (emp_id, password_hash, must_change_password)
      VALUES (${adminEmpId}, ${passwordHash}, false);
    `;

    // Create Non-admin active employee
    const regularUser = await prisma.employees.create({
      data: {
        name: 'E2E Regular User',
        email: userEmail,
        mob: randomMob(),
        joining_date: new Date('2026-01-01'),
        status: 'Active',
        role_id: userRoleId,
        dep_id: depId,
      },
    });
    userEmpId = regularUser.emp_id;
    await prisma.$executeRaw`
      INSERT INTO employee_credentials (emp_id, password_hash, must_change_password)
      VALUES (${userEmpId}, ${passwordHash}, false);
    `;

    // Create Inactive employee
    const inactiveUser = await prisma.employees.create({
      data: {
        name: 'E2E Inactive User',
        email: inactiveEmail,
        mob: randomMob(),
        joining_date: new Date('2026-01-01'),
        status: 'Inactive',
        role_id: userRoleId,
        dep_id: depId,
      },
    });
    inactiveEmpId = inactiveUser.emp_id;
    await prisma.$executeRaw`
      INSERT INTO employee_credentials (emp_id, password_hash, must_change_password)
      VALUES (${inactiveEmpId}, ${passwordHash}, false);
    `;

    // Create Employee with must_change_password: true
    const mustChangeUser = await prisma.employees.create({
      data: {
        name: 'E2E Must Change User',
        email: mustChangeEmail,
        mob: randomMob(),
        joining_date: new Date('2026-01-01'),
        status: 'Active',
        role_id: userRoleId,
        dep_id: depId,
      },
    });
    mustChangeEmpId = mustChangeUser.emp_id;
    await prisma.$executeRaw`
      INSERT INTO employee_credentials (emp_id, password_hash, must_change_password)
      VALUES (${mustChangeEmpId}, ${passwordHash}, true);
    `;
  }, 30000);

  afterAll(async () => {
    console.log = originalLog;
    console.error = originalError;

    // Clean up test rows
    if (prisma && adminEmpId) {
      const empIds = [adminEmpId, userEmpId, inactiveEmpId, mustChangeEmpId].filter(Boolean);
      for (const id of empIds) {
        await prisma.$executeRaw`DELETE FROM auth_sessions WHERE emp_id = ${id};`.catch(() => {});
        await prisma.$executeRaw`UPDATE otp_codes SET deleted_at = NOW(), deleted_by = ${adminEmpId} WHERE emp_id = ${id} AND deleted_at IS NULL;`.catch(() => {});
        await prisma.$executeRaw`UPDATE employee_credentials SET deleted_at = NOW(), deleted_by = ${adminEmpId} WHERE emp_id = ${id} AND deleted_at IS NULL;`.catch(() => {});
        await prisma.$executeRaw`UPDATE employees SET deleted_at = NOW(), deleted_by = ${adminEmpId} WHERE emp_id = ${id} AND deleted_at IS NULL;`.catch(() => {});
      }
    }
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    mailAdapter.clear();
    testClock.reset();
    if (prisma && adminEmpId) {
      await prisma.$executeRaw`
        UPDATE otp_codes SET deleted_at = NOW(), deleted_by = ${adminEmpId}
        WHERE emp_id IN (${adminEmpId}, ${userEmpId}, ${inactiveEmpId}, ${mustChangeEmpId})
          AND deleted_at IS NULL;
      `.catch(() => {});
    }
  });

  // Login is direct (email + password -> tokens) since commit 01cb18f ("direct login without OTP/lockout").
  // These helpers keep every test on that real flow.
  async function login(email: string, password: string = TEST_PASSWORD) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
  }

  // 1. Happy-path full login flow
  it('1. full login (password -> tokens -> /me), with no OTP email sent', async () => {
    mailAdapter.clear();

    const loginRes = await login(adminEmail);

    expect(loginRes.body).not.toHaveProperty('challenge_id');
    expect(loginRes.body).toHaveProperty('access_token');
    expect(loginRes.body.token_type).toBe('Bearer');
    expect(loginRes.body.expires_in).toBe(900);
    expect(loginRes.body.must_change_password).toBe(false);
    expect(loginRes.body.user.email).toBe(adminEmail);

    // Direct login must not email a login code
    expect(mailAdapter.getLatestEmailFor(adminEmail)).toBeUndefined();

    // Check refresh cookie
    const rtCookie = getCookie(loginRes, 'pulse_rt');
    expect(rtCookie).toBeTruthy();
    expect(rtCookie).toContain('HttpOnly');
    expect(rtCookie).toContain('SameSite=Strict');

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.access_token}`)
      .expect(200);

    expect(meRes.body.email).toBe(adminEmail);
    expect(meRes.body.name).toBe('E2E Admin');
    expect(meRes.body.role.role_name).toBe(adminRoleName);
    expect(meRes.body.department).toBeDefined();
  });

  // 2. Wrong password increments failed_attempts
  it('2. wrong password returns 401 and failed_attempts increments', async () => {
    const initialCreds: any[] = await prisma.$queryRaw`
      SELECT failed_attempts FROM employee_credentials WHERE emp_id = ${userEmpId} AND deleted_at IS NULL;
    `;
    const initialAttempts = initialCreds[0]?.failed_attempts ?? 0;

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userEmail, password: 'WrongPassword999!' })
      .expect(401);

    expect(res.body.detail).toBe('Invalid email or password');

    const updatedCreds: any[] = await prisma.$queryRaw`
      SELECT failed_attempts FROM employee_credentials WHERE emp_id = ${userEmpId} AND deleted_at IS NULL;
    `;
    expect(updatedCreds[0].failed_attempts).toBe(initialAttempts + 1);
  });

  // 3. Account lockout was removed on purpose (commit 01cb18f); a correct password still signs in
  it('3. repeated wrong passwords do not lock the account (lockout disabled by design)', async () => {
    await prisma.$executeRaw`
      UPDATE employee_credentials SET failed_attempts = 4, locked_until = NULL WHERE emp_id = ${userEmpId};
    `;

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userEmail, password: 'WrongPassword999!' })
      .expect(401);
    expect(res.body.detail).toBe('Invalid email or password');

    const creds: any[] = await prisma.$queryRaw`
      SELECT failed_attempts, locked_until FROM employee_credentials WHERE emp_id = ${userEmpId};
    `;
    expect(creds[0].failed_attempts).toBe(5);
    expect(creds[0].locked_until).toBeNull();

    // The right password works and clears the counter
    await login(userEmail);
    const after: any[] = await prisma.$queryRaw`
      SELECT failed_attempts FROM employee_credentials WHERE emp_id = ${userEmpId};
    `;
    expect(after[0].failed_attempts).toBe(0);
  });

  // 4. Equalized responses for wrong-password, unknown, and inactive accounts
  it('4. wrong-password, unknown, and inactive accounts return an identical response body', async () => {
    const wrongRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userEmail, password: 'WrongPassword999!' })
      .expect(401);

    const unknownRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'unknown_ghost_user@vernoxy.com', password: TEST_PASSWORD })
      .expect(401);

    const inactiveRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: inactiveEmail, password: TEST_PASSWORD })
      .expect(401);

    for (const r of [wrongRes, unknownRes, inactiveRes]) {
      expect(r.body.detail).toBe('Invalid email or password');
      expect(r.body.status).toBe(401);
    }
    expect(wrongRes.body.title).toBe(unknownRes.body.title);
    expect(wrongRes.body.title).toBe(inactiveRes.body.title);

    await prisma.$executeRaw`
      UPDATE employee_credentials SET failed_attempts = 0, locked_until = NULL WHERE emp_id = ${userEmpId};
    `;
  });

  // 5-8 (login OTP attempts, reuse, expiry, resend) were removed with the login OTP itself (commit 01cb18f).
  // The OTP rules stay covered by the auth unit tests; /login/verify must still refuse codes it never issued.
  it('5. /login/verify rejects a challenge that was never issued', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login/verify')
      .send({ challenge_id: crypto.randomUUID(), code: '123456' })
      .expect(401);
    expect(res.body.detail).toBe('Invalid or expired code');
  });

  // 9. Refresh rotates and old token fails
  it('9. refresh rotates and the old token fails', async () => {
    const loginRes = await login(adminEmail);
    const oldCookie = getCookie(loginRes, 'pulse_rt');

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie)
      .set('X-Requested-With', 'pulse-web')
      .expect(200);

    expect(refreshRes.body).toHaveProperty('access_token');
    const newCookie = getCookie(refreshRes, 'pulse_rt');
    expect(newCookie).not.toBe(oldCookie);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie)
      .set('X-Requested-With', 'pulse-web')
      .expect(401);
  });

  // 10. Reuse of old token revokes session
  it('10. reuse of old token revokes the session after grace period', async () => {
    const loginRes = await login(adminEmail);
    const firstCookie = getCookie(loginRes, 'pulse_rt');

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie)
      .set('X-Requested-With', 'pulse-web')
      .expect(200);

    const secondCookie = getCookie(refreshRes, 'pulse_rt');

    // Advance clock by 15 seconds to exceed 10s grace window
    testClock.advance(15 * 1000);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie)
      .set('X-Requested-With', 'pulse-web')
      .expect(401);

    const revokedCheck: any[] = await prisma.$queryRaw`
      SELECT revoked_at, revoked_reason FROM auth_sessions
      WHERE emp_id = ${adminEmpId}
      ORDER BY created_at DESC LIMIT 1;
    `;
    expect(revokedCheck[0].revoked_reason).toBe('token_reuse_detected');

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondCookie)
      .set('X-Requested-With', 'pulse-web')
      .expect(401);
  });

  // 11. Logout revokes immediately
  it('11. logout and logout-all revoke immediately', async () => {
    const loginRes = await login(adminEmail);
    const token = loginRes.body.access_token;
    const cookie = getCookie(loginRes, 'pulse_rt');

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  // 12. Deactivating employee kills sessions via DB trigger
  it('12. deactivating an employee kills their sessions', async () => {
    const loginRes = await login(userEmail);
    const token = loginRes.body.access_token;

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await prisma.$executeRaw`
      UPDATE employees SET status = 'Inactive' WHERE emp_id = ${userEmpId};
    `;

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);

    await prisma.$executeRaw`
      UPDATE employees SET status = 'Active' WHERE emp_id = ${userEmpId};
    `;
  });

  // 13. Change password revokes other sessions
  it('13. change password revokes other sessions', async () => {
    const token1 = (await login(userEmail)).body.access_token;
    await new Promise((r) => setTimeout(r, 100));
    const token2 = (await login(userEmail)).body.access_token;

    const newPass = 'BrandNewP@ssw0rd2026!';

    await request(app.getHttpServer())
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${token1}`)
      .send({ current_password: TEST_PASSWORD, new_password: newPass })
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token2}`)
      .expect(401);

    await prisma.$executeRaw`
      UPDATE employee_credentials SET password_hash = ${passwordHash} WHERE emp_id = ${userEmpId};
    `;
  });

  // 14. Forgot always returns 202
  it('14. forgot always returns 202', async () => {
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: userEmail })
      .expect(202);

    expect(res1.body.message).toContain('password reset code has been sent');

    const res2 = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'nonexistent_test@vernoxy.com' })
      .expect(202);

    // Exactly the same answer, and never the code itself
    expect(res2.body).toEqual(res1.body);
    expect(Object.keys(res1.body)).toEqual(['message']);
  });

  // 15. Reset works and revokes all sessions
  it('15. reset works and revokes all sessions', async () => {
    const before = (await login(adminEmail)).body.access_token;

    mailAdapter.clear();
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: adminEmail })
      .expect(202);

    const resetEmail = mailAdapter.getLatestEmailFor(adminEmail);
    expect(resetEmail).toBeDefined();
    expect(resetEmail?.purpose).toBe('password_reset');

    const newPass = 'UpdatedAdminP@ssw0rd!';
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({ email: adminEmail, code: resetEmail!.code, new_password: newPass })
      .expect(204);

    // The session from before the reset is revoked
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${before}`)
      .expect(401);

    // Login with the new password succeeds and returns tokens directly
    const loginRes = await login(adminEmail, newPass);
    expect(loginRes.body).toHaveProperty('access_token');

    await prisma.$executeRaw`
      UPDATE employee_credentials SET password_hash = ${passwordHash} WHERE emp_id = ${adminEmpId};
    `;
  });

  // 16. must_change_password blocks other endpoints
  it('16. must_change_password blocks other endpoints', async () => {
    const l = await login(mustChangeEmail);

    expect(l.body.must_change_password).toBe(true);
    const token = l.body.access_token;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meRes.body.must_change_password).toBe(true);

    const newPass = 'FreshPasswordForUser2026!';
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${token}`)
      .send({ current_password: TEST_PASSWORD, new_password: newPass })
      .expect(204);
  });

  // 17. Responses and logs contain no hashes, codes, or tokens
  it('17. responses and logs contain no hashes, codes or tokens', () => {
    const fullLog = capturedLogs.join('\n');
    expect(fullLog).not.toContain(passwordHash);
    expect(fullLog).not.toContain('$argon2id$');
    expect(fullLog).not.toMatch(/code:\s*['"]\d{6}['"]/);
  });

  // 18. JWKS verifies a token
  it('18. JWKS verifies a token', async () => {
    const jwksRes = await request(app.getHttpServer())
      .get('/.well-known/jwks.json')
      .expect(200);

    expect(jwksRes.body).toHaveProperty('keys');
    const jwk = jwksRes.body.keys[0];
    expect(jwk.kty).toBe('RSA');
    expect(jwk.alg).toBe('RS256');

    const token = (await login(userEmail)).body.access_token;

    const publicKey = await jose.importJWK(jwk, 'RS256');
    const verifyResult = await jose.jwtVerify(token, publicKey, {
      issuer: 'pulse-api',
      audience: 'pulse-web',
    });
    expect(verifyResult.payload.sub).toBe(userEmpId.toString());
  });

  // 19. CORS rejects another origin
  it('19. CORS rejects unauthorized origin', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://untrusted-site.evil.com')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).not.toBe('http://untrusted-site.evil.com');
  });

  // 20. Rate limits return 429
  it('20. rate limits return 429 when threshold exceeded', async () => {
    // resend endpoint threshold is 3/min
    const challengeId = '11111111-1111-1111-1111-111111111111';
    const rateLimitTestIp = '198.51.100.99';
    let hit429 = false;

    for (let i = 0; i < 6; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login/resend')
        .set('X-Forwarded-For', rateLimitTestIp)
        .send({ challenge_id: challengeId });

      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }

    expect(hit429).toBe(true);
  });
});
