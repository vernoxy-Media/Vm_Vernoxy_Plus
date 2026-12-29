import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
const request = require('supertest');

dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
// Never upload test files to the shared Cloudinary account.
process.env.STORAGE_DRIVER = 'local';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { assertTestEnvironment } from '../src/core/utils/env-guard';

describe('Messenger long messages and files (e2e)', () => {
  jest.setTimeout(90000);
  const PASSWORD = 'ValidP@ssw0rd123!';
  let app: INestApplication;
  let sender: string;
  let receiver: string;
  let outsider: string;
  let conversationId: number;

  const api = (method: 'get' | 'post', url: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/messenger${url}`).set('Authorization', `Bearer ${token}`);
  const messages = async (token: string) => (await api('get', `/conversations/${conversationId}/messages`, token).expect(200)).body.messages;
  const binary = (res: any, done: (e: Error | null, b: Buffer) => void) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  };

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ bodyParser: false });
    // The real set-up, because the request size limit is part of what is tested.
    configureApp(app);
    await app.init();
    const prisma = app.get(PrismaService);
    const ts = Date.now();
    const dep = await prisma.departments.create({ data: { name: `Msg_E2E_${ts}`, is_active: true } });
    const role = await prisma.roles.create({ data: { role_name: `Msg_Staff_${ts}`, dep_id: dep.dep_id, is_admin: false, is_active: true } });
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const person = async (tag: string) => {
      const email = `msg_${tag}_${ts}@vernoxy.com`;
      const emp = await prisma.employees.create({
        data: {
          name: `Msg ${tag}`,
          email,
          mob: `+9194${Math.floor(10000000 + Math.random() * 90000000)}`,
          dep_id: dep.dep_id,
          role_id: role.role_id,
          status: 'Active',
          joining_date: new Date('2026-01-01'),
        },
      });
      await prisma.employee_credentials.create({ data: { emp_id: emp.emp_id, password_hash: hash } });
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
      return { id: emp.emp_id, token: res.body.access_token as string };
    };
    const [a, b, c] = [await person('sender'), await person('receiver'), await person('outsider')];
    [sender, receiver, outsider] = [a.token, b.token, c.token];
    const conv = await api('post', '/conversations/direct', sender).send({ peer_id: b.id });
    conversationId = conv.body.conversation_id;
    expect(conversationId).toBeGreaterThan(0);
  });

  afterAll(async () => {
    if (conversationId) {
      fs.rmSync(path.resolve(__dirname, '../../../storage/messenger', String(conversationId)), { recursive: true, force: true });
    }
    await app?.close();
  });

  it('delivers a 20,000 letter Hindi message whole, and explains when it is longer', async () => {
    const body = 'न'.repeat(20_000);
    const res = await api('post', `/conversations/${conversationId}/messages`, sender).send({ body }).expect(201);
    expect(res.body.body).toBe(body);
    expect((await messages(receiver)).some((m: any) => m.body === body)).toBe(true);

    const over = await api('post', `/conversations/${conversationId}/messages`, sender).send({ body: 'a'.repeat(20_001) }).expect(400);
    expect(over.body.message).toContain('20,000');
    const huge = await api('post', `/conversations/${conversationId}/messages`, sender).send({ body: 'a'.repeat(300_000) }).expect(413);
    expect(huge.body.detail).toContain('too long');
  });

  it('sends any format with a long caption and gives back the same bytes and name', async () => {
    const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 37) % 256));
    const caption = 'c'.repeat(5000);
    for (const [name, mime, expected] of [
      ['मासिक रिपोर्ट मई.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'spreadsheetml'],
      ['site plan.dwg', 'application/octet-stream', 'application/octet-stream'],
      ['clip.mp4', 'application/octet-stream', 'video/mp4'],
      ['pulse.apk', 'application/octet-stream', 'android.package-archive'],
    ]) {
      const sent = await api('post', `/conversations/${conversationId}/files`, sender)
        .field('caption', caption)
        .attach('file', bytes, { filename: name, contentType: mime })
        .expect(201);
      expect(sent.body).toMatchObject({ kind: 'file', body: caption, file: { name, size: bytes.length } });
      const got = await api('get', `/messages/${sent.body.message_id}/file?download=1`, receiver).buffer(true).parse(binary).expect(200);
      expect(Buffer.compare(got.body, bytes)).toBe(0);
      expect(got.headers['content-type']).toContain(expected);
      expect(decodeURIComponent(got.headers['content-disposition'].split("UTF-8''")[1])).toBe(name);
      await api('get', `/messages/${sent.body.message_id}/file`, outsider).expect((r: any) => expect([403, 404]).toContain(r.status));
    }
  });

  it('still refuses program files', async () => {
    const res = await api('post', `/conversations/${conversationId}/files`, sender).attach('file', Buffer.from('MZ'), 'setup.exe').expect(400);
    expect(res.body.message).toBe('This file type is not allowed.');
  });
});
