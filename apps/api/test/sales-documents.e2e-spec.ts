import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
const request = require('supertest');
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });
}
// Files of this run go to a folder of its own, never to the real storage
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-documents-'));
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_ROOT = storage;

import { SalesModule } from '../src/modules/sales/sales.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { JwtAuthGuard } from '../src/modules/auth/public-api';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { GlobalExceptionFilter } from '../src/core/filters/global-exception.filter';
import { createValidationException } from '../src/core/filters/validation-exception.factory';
import { assertTestEnvironment } from '../src/core/utils/env-guard';
import { HeaderAuthGuard, FakeEventsModule, FakeAuthModule } from './helpers/sales-e2e';

describe('Sales - Document Catalogue (e2e)', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let prisma: PrismaService;
  const run = Date.now().toString(36);
  const D = '/api/v1/sales/documents';
  let boss: number, manager: number, asha: number, dev: number, brochure: number, video: number;
  let doc: number;
  const as = (id: number) => ({ 'x-emp-id': String(id) });
  const api = () => request(app.getHttpServer());
  const pdf = (text: string) => Buffer.from(`%PDF-1.4\n${text}`);
  const upload = (who: number, name: string, file: Buffer | null, fileName: string, over: Record<string, string> = {}) => {
    let r = api().post(D).set(as(who)).field('name', name).field('category_id', over.category_id ?? String(brochure));
    for (const [k, v] of Object.entries(over)) if (k !== 'category_id') r = r.field(k, v);
    return file ? r.attach('file', file, fileName) : r;
  };
  const fieldOf = (res: { body: { errors: { field: string }[] } }) => res.body.errors.map((e) => e.field);

  beforeAll(async () => {
    await assertTestEnvironment(process.env.DATABASE_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [SalesModule, FakeEventsModule] })
      .overrideModule(AuthModule).useModule(FakeAuthModule)
      .overrideGuard(JwtAuthGuard).useClass(HeaderAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: createValidationException }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const dep = async (name: string) => (await prisma.departments.findFirst({ where: { name } })) ?? (await prisma.departments.create({ data: { name } }));
    const sales = await dep('Sales');
    const developer = await dep('Developer');
    const role = await prisma.roles.create({ data: { role_name: `DocAdmin-${run}`, dep_id: sales.dep_id, is_admin: true } });
    const mk = async (name: string, dep_id: number, role_id: number | null) =>
      (await prisma.employees.create({
        data: { name: `${name}-${run}`, email: `${name}-${run}@t.in`, mob: '9' + String(Math.random()).slice(2, 11), dep_id, role_id, joining_date: new Date() } as never,
      })).emp_id;
    boss = await mk('docboss', sales.dep_id, role.role_id);
    manager = await mk('docmanager', developer.dep_id, null);
    asha = await mk('docasha', sales.dep_id, null);
    dev = await mk('docdev', developer.dep_id, null);
    await prisma.sales_user_rights.create({ data: { emp_id: manager, can_manage_campaigns: true } });
    const cats = (await api().get(`${D}/masters`).set(as(boss)).expect(200)).body.categories as { id: number; label: string }[];
    brochure = cats.find((c) => c.label === 'Brochure')!.id;
    video = cats.find((c) => c.label === 'Video')!.id;
  });

  afterAll(async () => {
    await app?.close();
    fs.rmSync(storage, { recursive: true, force: true });
  });

  it('opens to Sales and campaign managers; only managers upload', async () => {
    await api().get(D).set(as(dev)).expect(403);
    expect((await api().get(`${D}/masters`).set(as(asha)).expect(200)).body).toMatchObject({ can_manage: false, max_bytes: 25 * 1024 * 1024 });
    await upload(asha, `Mine ${run}`, pdf('x'), 'a.pdf').expect(403);
    const res = await upload(manager, `Company Brochure ${run}`, pdf('first'), 'कंपनी brochure.pdf', { description: 'For all' }).expect(201);
    doc = res.body.document_id;
    expect(res.body).toMatchObject({
      category: 'Brochure', available_for: 'Both', is_active: true, email_problem: null, whatsapp_problem: null,
      current: { version_no: 1, file_name: 'कंपनी brochure.pdf', file_type: 'PDF', file_size: pdf('first').length, has_thumbnail: false },
    });
    expect(JSON.stringify(res.body)).not.toContain('file_url');
  });

  it('checks the file and the fields', async () => {
    expect(fieldOf(await upload(boss, '', null, '').expect(400)).sort()).toEqual(['file', 'name']);
    expect(fieldOf(await upload(boss, `company brochure ${run}`.toUpperCase(), pdf('x'), 'a.pdf').expect(400))).toEqual(['name']);
    expect(fieldOf(await upload(boss, `Fake ${run}`, Buffer.from('<html>'), 'a.pdf').expect(400))).toEqual(['file']);
    expect(fieldOf(await upload(boss, `Exe ${run}`, Buffer.from('MZ'), 'a.exe').expect(400))).toEqual(['file']);
    expect(fieldOf(await upload(boss, `Cat ${run}`, pdf('x'), 'a.pdf', { category_id: '999999999' }).expect(400))).toEqual(['category_id']);
    const webp = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).webp().toBuffer();
    expect(fieldOf(await upload(boss, `Webp ${run}`, webp, 'a.webp').expect(400))).toEqual(['available_for']); // WhatsApp has no webp
    await upload(boss, `Webp ${run}`, webp, 'a.webp', { available_for: 'Email' }).expect(201);
  });

  it('makes a small picture of an image', async () => {
    const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: 'blue' } }).png().toBuffer();
    const res = await upload(boss, `Banner ${run}`, png, 'banner.png').expect(201);
    expect(res.body.current.has_thumbnail).toBe(true);
    const thumb = await api().get(`${D}/${res.body.document_id}/thumbnail`).set(as(asha)).buffer(true).expect(200);
    expect(await sharp(thumb.body).metadata()).toMatchObject({ format: 'webp', width: 320 });
    await api().get(`${D}/${doc}/thumbnail`).set(as(asha)).expect(404);
  });

  it('keeps every version, and opens the old ones for managers only', async () => {
    expect(fieldOf(await api().post(`${D}/${doc}/versions`).set(as(boss)).expect(400))).toEqual(['file']);
    const res = await api().post(`${D}/${doc}/versions`).set(as(boss)).field('note', 'New prices').attach('file', pdf('second'), 'v2.pdf').expect(201);
    expect(res.body.current).toMatchObject({ version_no: 2, file_name: 'v2.pdf', note: 'New prices' });
    expect(res.body.versions.map((v: { version_no: number }) => v.version_no)).toEqual([2, 1]);
    const first = res.body.versions[1].version_id;
    const now = await api().get(`${D}/${doc}/file`).set(as(asha)).buffer(true).expect(200);
    expect(now.body.toString()).toContain('second');
    expect(now.headers['content-type']).toBe('application/pdf');
    const old = await api().get(`${D}/${doc}/file`).query({ version_id: first }).set(as(manager)).buffer(true).expect(200);
    expect(old.body.toString()).toContain('first');
    await api().get(`${D}/${doc}/file`).query({ version_id: first }).set(as(asha)).expect(403);
    await api().get(`${D}/${doc}/file`).query({ version_id: 999999999 }).set(as(boss)).expect(404);
    // Two uploads at the same moment both count
    await Promise.all(['a', 'b'].map((t) => api().post(`${D}/${doc}/versions`).set(as(boss)).attach('file', pdf(t), `${t}.pdf`).expect(201)));
    const all = await api().get(`${D}/${doc}`).set(as(boss)).expect(200);
    expect(all.body.versions.map((v: { version_no: number }) => v.version_no)).toEqual([4, 3, 2, 1]);
  });

  it('changes details with a history, and hides inactive documents from employees', async () => {
    await api().patch(`${D}/${doc}`).set(as(asha)).send({ is_active: false }).expect(403);
    const res = await api().patch(`${D}/${doc}`).set(as(manager)).send({ name: `Brochure 2027 ${run}`, category_id: video, is_active: false }).expect(200);
    expect(res.body).toMatchObject({ is_active: false, category: 'Video' });
    expect(res.body.history[0]).toMatchObject({ summary: 'Changed name, category. Made inactive', by: `docmanager-${run}` });
    const before = res.body.history.length;
    expect((await api().patch(`${D}/${doc}`).set(as(manager)).send({ is_active: false }).expect(200)).body.history).toHaveLength(before);
    await api().get(`${D}/${doc}`).set(as(asha)).expect(404);
    await api().get(`${D}/${doc}/file`).set(as(asha)).expect(404);
    const count = async (who: number, q: object) => (await api().get(D).query({ q: run, ...q }).set(as(who)).expect(200)).body.total;
    expect(await count(asha, { is_active: 'false' })).toBe(2);
    expect(await count(boss, {})).toBe(3);
    expect(await count(boss, { is_active: 'false' })).toBe(1);
    expect(await count(asha, { channel: 'WhatsApp' })).toBe(1);
    expect(await count(asha, { file_type: 'Image' })).toBe(2);
    expect(await count(boss, { category_id: video })).toBe(1);
  });
});
