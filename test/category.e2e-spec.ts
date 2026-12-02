import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { CategoryModule } from '../src/category/category.module.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { vi } from 'vitest';

describe('Category management (e2e)', () => {
  let app: INestApplication<App>;
  let accessCookie: string;
  const id = '18446744073709551615';
  const path = '/categories/' + id;
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const record = {
    id: BigInt(id),
    name: 'Tin tức',
    slug: 'tin-tuc',
    logo_url: '/images/news.png',
    created_at: timestamp,
    updated_at: timestamp,
  };
  const view = {
    id,
    name: record.name,
    slug: record.slug,
    logoUrl: record.logo_url,
    createdAt: timestamp.toISOString(),
    updatedAt: timestamp.toISOString(),
  };
  const input = {
    name: ' Tin tức ',
    slug: 'TIN-TUC',
    logoUrl: record.logo_url,
  };
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const users = { findUnique: vi.fn() };
  const categories = {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [CategoryModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users, categories } })
      .compile();
    app = module.createNestApplication();
    await app.init();
    const token = app
      .get(JwtService)
      .sign(
        { ...caller, id: caller.id.toString(), token_type: 'access' },
        { secret: getTokenSecret('access'), expiresIn: 60 },
      );
    accessCookie = 'access_token=' + token;
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(caller);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects visitors and users without the current super admin role on all routes', async () => {
    const http = request(app.getHttpServer());
    const routes = () => [
      http.post('/categories').send(input),
      http.get('/categories'),
      http.get(path),
      http.patch(path).send({ logoUrl: null }),
      http.delete(path),
    ];
    await Promise.all(routes().map((route) => route.expect(401)));
    users.findUnique.mockResolvedValue({ ...caller, role: users_role.USER });
    await Promise.all(
      routes().map((route) => route.set('Cookie', accessCookie).expect(403)),
    );
    for (const method of Object.values(categories)) {
      expect(method).not.toHaveBeenCalled();
    }
  });

  it('creates, lists, retrieves, updates, and deletes a category', async () => {
    const http = request(app.getHttpServer());
    categories.create.mockResolvedValue(record);
    categories.findMany.mockResolvedValue([record]);
    categories.findUnique.mockResolvedValue(record);
    categories.update.mockResolvedValue({ ...record, logo_url: null });
    categories.delete.mockResolvedValue({ id: record.id });

    await http
      .post('/categories')
      .set('Cookie', accessCookie)
      .send(input)
      .expect(201, view);
    expect(categories.create).toHaveBeenCalledWith({
      data: { name: record.name, slug: record.slug, logo_url: record.logo_url },
    });
    categories.create.mockResolvedValueOnce({
      ...record,
      name: 'Điểm tin',
      slug: 'diem-tin',
      logo_url: '/logo.webp',
    });
    await http
      .post('/categories/editor')
      .set('Cookie', accessCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('payload', JSON.stringify({ name: 'Điểm tin' }))
      .expect(201, { ...view, name: 'Điểm tin', slug: 'diem-tin', logoUrl: '/logo.webp' });
    expect(categories.create).toHaveBeenLastCalledWith({
      data: { name: 'Điểm tin', slug: 'diem-tin', logo_url: '/logo.webp' },
    });
    await http
      .get('/categories')
      .set('Cookie', accessCookie)
      .expect(200, [view]);
    await http.get(path).set('Cookie', accessCookie).expect(200, view);
    await http
      .patch(path)
      .set('Cookie', accessCookie)
      .send({ logoUrl: null })
      .expect(200, { ...view, logoUrl: null });
    expect(categories.update).toHaveBeenCalledWith({
      where: { id: record.id },
      data: expect.objectContaining({
        logo_url: null,
        updated_at: expect.any(Date),
      }),
    });
    await http.delete(path).set('Cookie', accessCookie).expect(204, '');
    expect(categories.delete).toHaveBeenCalledWith({
      where: { id: record.id },
      select: { id: true },
    });
  });

  it('validates fields and translates category conflicts', async () => {
    const http = request(app.getHttpServer());
    await http
      .get('/categories/18446744073709551616')
      .set('Cookie', accessCookie)
      .expect(400);
    await http.get('/categories/2').set('Cookie', accessCookie).expect(404);
    await http.patch(path).set('Cookie', accessCookie).send({}).expect(400);
    await http
      .post('/categories')
      .set('Cookie', accessCookie)
      .send({ ...input, slug: 'bad slug' })
      .expect(400);
    await http
      .post('/categories')
      .set('Cookie', accessCookie)
      .type('form')
      .send(input)
      .expect(415);
    expect(categories.create).not.toHaveBeenCalled();
    expect(categories.update).not.toHaveBeenCalled();

    categories.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate slug', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await http
      .post('/categories')
      .set('Cookie', accessCookie)
      .send(input)
      .expect(409);
    categories.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Referenced by posts', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    await http.delete(path).set('Cookie', accessCookie).expect(409);
  });
});
