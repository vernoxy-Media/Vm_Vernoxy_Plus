import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
const SECRET = 'e2e-proxy-secret-0123456789-0123456789';
process.env.WEB_PROXY_SECRET = SECRET;
process.env.STORAGE_DRIVER = 'local';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../src/modules/storage/public-api';
import { AUTH_TOKENS } from '../src/modules/auth/application/ports/tokens';
import { InMemoryMailAdapter } from '../src/modules/auth/infrastructure/mail/in-memory-mail.adapter';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { io } = require(require.resolve('socket.io-client', { paths: [path.resolve(__dirname, '../../web')] }));

jest.setTimeout(120_000);

const OFFICE = '203.0.113.7';
const HOME = '198.51.100.20';
const PASSWORD = 'Password@123';
const CODE = 'NETWORK_ACCESS_BLOCKED';
const ts = Date.now();

describe('Office network access (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let port = 0;
  let adminId = 0;
  let staffId = 0;
  const mail = new InMemoryMailAdapter();
  const email = { admin: `na_admin_${ts}@vernoxy.com`, staff: `na_staff_${ts}@vernoxy.com` };
  const storageDir = path.resolve(process.cwd(), 'storage');
  const madeStorage = !fs.existsSync(storageDir);
  const testDir = path.join(storageDir, 'attachments', `NA_${ts}`);

  /** A request as the web app's host passes it on: with the secret and the visitor's address. */
  const via = (ip: string, r: request.Test) => r.set('x-pulse-proxy-secret', SECRET).set('x-forwarded-for', ip);
  const http = () => request(app.getHttpServer());
  const login = (who: 'admin' | 'staff', ip: string) => via(ip, http().post('/api/v1/auth/login')).send({ email: email[who], password: PASSWORD });
  const cookies = (res: request.Response) => ((res.headers['set-cookie'] as unknown as string[]) ?? []).map((c) => c.split(';')[0]!);
  const settings = (body: object) =>
    via(OFFICE, http().put('/api/v1/admin/network-access/settings')).set('Authorization', `Bearer ${adminToken}`).send(body);
  const base = { mode: 'enforce', allowed_networks: [{ network: OFFICE, label: 'Main office' }], admin_otp_outside: false };
  const remote = `/api/v1/admin/network-access/employees/`;
  let adminToken = '';

  beforeAll(async () => {
    fs.mkdirSync(testDir, { recursive: true });
    fs.writeFileSync(path.join(testDir, 'a.txt'), 'private file');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AUTH_TOKENS.MailPort).useValue(mail).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as AddressInfo).port;
    prisma = app.get(PrismaService);

    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const dep = await prisma.departments.create({ data: { name: `NA_Dept_${ts}`, is_active: true } });
    const person = async (who: 'admin' | 'staff', n: number) => {
      const role = await prisma.roles.create({ data: { role_name: `NA_${who}_${ts}`, dep_id: dep.dep_id, is_admin: who === 'admin', is_active: true } });
      const emp = await prisma.employees.create({
        data: { name: `NA ${who} ${ts}`, email: email[who], mob: `+9193${String(ts).slice(-7)}${n}`, dep_id: dep.dep_id, role_id: role.role_id, status: 'Active', joining_date: new Date('2026-01-01') } as never,
      });
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash: hash } as never });
      return emp.emp_id;
    };
    adminId = await person('admin', 1);
    staffId = await person('staff', 2);
    adminToken = (await login('admin', OFFICE).expect(200)).body.access_token;
    await settings(base).expect(200);
  });

  afterAll(async () => {
    await prisma.$executeRaw`UPDATE network_access_settings SET mode = 'off', allowed_networks = '[]'::jsonb, admin_otp_outside = false, updated_by = NULL`;
    fs.rmSync(madeStorage ? storageDir : testDir, { recursive: true, force: true });
    await app.close();
  });

  it('lets staff sign in from the office only, and does not clock in a blocked person', async () => {
    const blocked = await login('staff', HOME).expect(403);
    expect(blocked.body.code).toBe(CODE);
    expect(blocked.body.access_token).toBeUndefined();
    expect(cookies(blocked)).toEqual([]);
    expect(await prisma.attendance_days.count({ where: { emp_id: staffId } })).toBe(0);
    expect(await prisma.auth_sessions.count({ where: { emp_id: staffId } })).toBe(0);
    await login('staff', OFFICE).expect(200);
    await via(HOME, http().post('/api/v1/auth/login')).send({ email: email.staff, password: 'wrong' }).expect(401);
  });

  it('lets an Admin sign in from anywhere', async () => {
    await login('admin', HOME).expect(200);
  });

  it('is not fooled by a made-up address sent straight to the API', async () => {
    const forged = http().post('/api/v1/auth/login').set('x-forwarded-for', OFFICE).set('x-vercel-forwarded-for', OFFICE).set('cf-connecting-ip', OFFICE);
    expect((await forged.send({ email: email.staff, password: PASSWORD }).expect(403)).body.code).toBe(CODE);
  });

  it('blocks the next request, refresh and file after leaving the office, and goes on when back', async () => {
    const res = await login('staff', OFFICE).expect(200);
    const token = `Bearer ${res.body.access_token}`;
    const jar = cookies(res);
    const me = (ip: string) => via(ip, http().get('/api/v1/auth/me')).set('Authorization', token);
    const file = (ip: string, url = `/files/attachments/NA_${ts}/a.txt`) => via(ip, http().get(url)).set('Cookie', jar);
    const refresh = (ip: string) => via(ip, http().post('/api/v1/auth/refresh')).set('Cookie', jar).set('X-Requested-With', 'pulse-web');

    await me(OFFICE).expect(200);
    expect((await file(OFFICE).expect(200)).text).toBe('private file');
    await file(OFFICE, `/api/v1/files/attachments/NA_${ts}/a.txt`).expect(200);

    expect((await me(HOME).expect(403)).body.code).toBe(CODE);
    expect((await file(HOME).expect(403)).body.code).toBe(CODE);
    const refused = await refresh(HOME).expect(403);
    expect(refused.body.code).toBe(CODE);
    expect(cookies(refused)).toEqual([]);

    await me(OFFICE).expect(200);
    await refresh(OFFICE).expect(200);
  });

  it('never serves uploaded files without a sign-in', async () => {
    const url = `/files/attachments/NA_${ts}/a.txt`;
    await via(OFFICE, http().get(url)).expect(401);
    await via(OFFICE, http().get(url)).set('Cookie', 'pulse_files=11111111-1111-4111-8111-111111111111.deadbeef').expect(401);
    const res = await login('staff', OFFICE).expect(200);
    await http().post('/api/v1/auth/logout').set('Cookie', cookies(res)).expect(204);
    await via(OFFICE, http().get(url)).set('Cookie', cookies(res)).expect(401);
  });

  it('shows a profile photo only through its signed link', async () => {
    const storage = app.get<FileStoragePort>(STORAGE_TOKENS.FileStoragePort, { strict: false });
    const key = `${ts.toString(16).padStart(32, '0')}.webp`;
    await storage.put(key, Buffer.from('photo'), 'image/webp');
    try {
      const signed = storage.getSignedUrl(key);
      await http().get(signed).expect(200).expect('Content-Type', /image\/webp/);
      for (const url of [`/files/profile-photos/${key}`, `/api/v1/files/profile-photos/${key}`]) await http().get(url).expect(403);
    } finally {
      fs.rmSync(path.join(storageDir, 'profile-photos', key), { force: true });
    }
  });

  it('gives and ends work from home access, and closes the live connection', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const until = new Date(Date.now() + 86_400_000).toISOString();
    await via(HOME, http().put(`${remote}${staffId}`)).set(auth).send({ until: '2020-01-01T00:00:00Z' }).expect(400);
    await via(HOME, http().put(`${remote}${adminId}`)).set(auth).send({ until }).expect(400);
    await via(HOME, http().put(`${remote}999999999`)).set(auth).send({ until }).expect(404);
    const granted = await via(HOME, http().put(`${remote}${staffId}`)).set(auth).send({ until, reason: 'Travel' }).expect(200);
    expect(new Date(granted.body.remote_access_until).toISOString()).toBe(until);

    const token = (await login('staff', HOME).expect(200)).body.access_token as string;
    const me = () => via(HOME, http().get('/api/v1/auth/me')).set('Authorization', `Bearer ${token}`);
    await me().expect(200);

    const connect = (t?: string) => io(`http://127.0.0.1:${port}`, { auth: { token: t }, transports: ['websocket'], reconnection: false, forceNew: true });
    const closed = (s: any) => new Promise<boolean>((done) => { s.on('disconnect', () => done(true)); setTimeout(() => done(false), 15_000).unref(); });
    const socket = connect(token);
    await new Promise((ok, fail) => { socket.on('connect', ok); socket.on('connect_error', fail); });
    const blockedNotice = new Promise((ok) => socket.on('network:blocked', () => ok(true)));
    const wasClosed = closed(socket);

    await via(HOME, http().delete(`${remote}${staffId}`)).set(auth).expect(200);
    expect(await wasClosed).toBe(true);
    expect(await blockedNotice).toBe(true);
    await me().expect(403);
    // Neither the old token nor no token gets a live connection now
    expect(await closed(connect(token))).toBe(true);
    expect(await closed(connect())).toBe(true);
  });

  it('keeps the settings for Admins and refuses unsafe ones', async () => {
    const token = (await login('staff', OFFICE).expect(200)).body.access_token;
    for (const url of ['settings', 'events', 'remote-employees', `employees/${staffId}`]) {
      await via(OFFICE, http().get(`/api/v1/admin/network-access/${url}`)).set('Authorization', `Bearer ${token}`).expect(403);
    }
    await via(OFFICE, http().put(`${remote}${staffId}`)).set('Authorization', `Bearer ${token}`).send({ until: new Date(Date.now() + 1e7).toISOString() }).expect(403);
    await settings({ ...base, allowed_networks: [] }).expect(400);
    expect((await settings({ ...base, allowed_networks: [{ network: '192.168.1.18', label: '' }] }).expect(400)).body.detail).toContain('private address');
    // From a request whose address cannot be confirmed
    await http().put('/api/v1/admin/network-access/settings').set('x-forwarded-for', OFFICE).set('Authorization', `Bearer ${adminToken}`).send(base).expect(400);
    const seen = await via(HOME, http().get('/api/v1/admin/network-access/settings')).set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(seen.body).toMatchObject({ mode: 'enforce', your_ip: HOME, your_ip_allowed: false, ip_verified: true });
  });

  it('asks an Admin outside the office for the emailed code and never shows it', async () => {
    await settings({ ...base, admin_otp_outside: true }).expect(200);
    await login('admin', OFFICE).expect(200).expect((r) => expect(r.body.access_token).toBeDefined());
    const res = await login('admin', HOME).expect(200);
    expect(res.body.access_token).toBeUndefined();
    expect(res.body.otp_code).toBeUndefined();
    expect(cookies(res)).toEqual([]);
    const sent = (mail as any).getLastOtp?.(email.admin) ?? JSON.stringify(mail).match(/"code":"(\d{6})"/)?.[1];
    const code = typeof sent === 'string' ? sent : sent?.code;
    expect(code).toMatch(/^\d{6}$/);
    const verify = (c: string) => via(HOME, http().post('/api/v1/auth/login/verify')).send({ challenge_id: res.body.challenge_id, code: c });
    await verify(code === '000000' ? '111111' : '000000').expect(401);
    expect((await verify(code).expect(200)).body.access_token).toBeDefined();
    await settings(base).expect(200);
  });

  it('only records in record-only mode, and keeps the history', async () => {
    await settings({ ...base, mode: 'monitor' }).expect(200);
    await login('staff', HOME).expect(200);
    const res = await via(HOME, http().get(`/api/v1/admin/network-access/events?emp_id=${staffId}`)).set('Authorization', `Bearer ${adminToken}`).expect(200);
    const types = res.body.items.map((e: { event_type: string }) => e.event_type);
    expect(types[0]).toBe('would_block');
    expect(types).toEqual(expect.arrayContaining(['blocked', 'remote_granted', 'remote_revoked']));
    await expect(prisma.$executeRaw`DELETE FROM network_access_events WHERE emp_id = ${staffId}`).rejects.toThrow('append-only');
  });
});
