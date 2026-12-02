import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PostModule } from '../src/post/post.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Post management (e2e)', () => {
  let app: INestApplication<App>;
  let accessCookie: string;
  const id = '18446744073709551615';
  const path = '/posts/' + id;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const record = {
    id: BigInt(id),
    category_id: 2n,
    author_id: caller.id,
    title: 'Điểm tin',
    content: 'Nội dung bài viết',
    thumbnail_url: '/cover.webp',
    likes_count: 0,
    published_at: timestamp,
    created_at: timestamp,
    updated_at: timestamp,
  };
  const gallery = ['/one.webp', '/two.webp'];
  const storedImages = gallery.map((image_url, sort_order) => ({
    id: BigInt(sort_order + 1),
    post_id: record.id,
    image_url,
    sort_order,
    created_at: timestamp,
  }));
  const body = {
    title: ' Điểm tin ',
    content: record.content,
    categoryId: '2',
    thumbnailUrl: record.thumbnail_url,
    imageUrls: gallery,
  };
  const view = {
    ...body,
    id,
    title: record.title,
    authorId: '1',
    likesCount: 0,
    publishedAt: timestamp.toISOString(),
    createdAt: timestamp.toISOString(),
    updatedAt: timestamp.toISOString(),
  };
  const users = { findUnique: vi.fn() };
  const posts = {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const post_images = {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
    findMany: vi.fn(),
  };
  const transaction = vi.fn(
    async (
      work: (client: {
        posts: typeof posts;
        post_images: typeof post_images;
      }) => Promise<unknown>,
    ) => work({ posts, post_images }),
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [PostModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users, posts, $transaction: transaction } })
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

  it('restricts every route to a currently signed-in super admin', async () => {
    const http = request(app.getHttpServer());
    const routes = () => [
      http.post('/posts').send(body),
      http.get('/posts'),
      http.get(path),
      http.patch(path).send({ title: 'Updated' }),
      http.delete(path),
    ];
    await Promise.all(routes().map((route) => route.expect(401)));
    users.findUnique.mockResolvedValue({ ...caller, role: users_role.USER });
    await Promise.all(
      routes().map((route) => route.set('Cookie', accessCookie).expect(403)),
    );
    for (const method of Object.values(posts)) {
      expect(method).not.toHaveBeenCalled();
    }
    expect(transaction).not.toHaveBeenCalled();
  });

  it('creates, lists, reads, updates, and deletes posts and saves gallery order', async () => {
    const http = request(app.getHttpServer());
    const stored = { ...record, post_images: storedImages };
    posts.create.mockResolvedValue(stored);
    posts.findMany.mockResolvedValue([stored]);
    posts.findUnique.mockResolvedValue(stored);
    posts.update.mockResolvedValueOnce({ ...stored, title: 'Updated' });
    posts.delete.mockResolvedValue({ id: record.id });

    await http
      .post('/posts')
      .set('Cookie', accessCookie)
      .send(body)
      .expect(201, view);
    expect(posts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          category_id: 2n,
          author_id: caller.id,
          title: record.title,
          post_images: {
            create: [
              { image_url: gallery[0], sort_order: 0 },
              { image_url: gallery[1], sort_order: 1 },
            ],
          },
        }),
      }),
    );
    await http.get('/posts').set('Cookie', accessCookie).expect(200, [view]);
    await http.get(path).set('Cookie', accessCookie).expect(200, view);
    await http
      .patch(path)
      .set('Cookie', accessCookie)
      .send({ title: 'Updated' })
      .expect(200, { ...view, title: 'Updated' });
    expect(transaction).not.toHaveBeenCalled();
    await http.delete(path).set('Cookie', accessCookie).expect(204, '');
    expect(posts.delete).toHaveBeenCalledWith({
      where: { id: record.id },
      select: { id: true },
    });
  });

  it('replaces or clears the gallery inside the post update transaction', async () => {
    const http = request(app.getHttpServer());
    posts.update.mockResolvedValue({ ...record, author_id: null });
    post_images.findMany
      .mockResolvedValueOnce([storedImages[0]])
      .mockResolvedValueOnce([]);

    await http
      .patch(path)
      .set('Cookie', accessCookie)
      .send({ authorId: null, imageUrls: [gallery[0]] })
      .expect(200, { ...view, authorId: null, imageUrls: [gallery[0]] });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(posts.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: record.id },
        data: expect.objectContaining({ author_id: null }),
      }),
    );
    expect(post_images.deleteMany).toHaveBeenCalledWith({
      where: { post_id: record.id },
    });
    expect(post_images.createMany).toHaveBeenCalledWith({
      data: [{ post_id: record.id, image_url: gallery[0], sort_order: 0 }],
    });

    await http
      .patch(path)
      .set('Cookie', accessCookie)
      .send({ imageUrls: [] })
      .expect(200, { ...view, authorId: null, imageUrls: [] });
    expect(post_images.deleteMany).toHaveBeenCalledTimes(2);
    expect(post_images.createMany).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid fields and handles missing posts and related records', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/posts')
      .set('Cookie', accessCookie)
      .send({ ...body, categoryId: '18446744073709551616' })
      .expect(400);
    await http
      .patch(path)
      .set('Cookie', accessCookie)
      .send({ imageUrls: null })
      .expect(400);
    await http.patch(path).set('Cookie', accessCookie).send({}).expect(400);
    expect(posts.create).not.toHaveBeenCalled();
    expect(posts.update).not.toHaveBeenCalled();

    posts.findUnique.mockResolvedValue(null);
    await http.get(path).set('Cookie', accessCookie).expect(404);
    posts.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Missing post', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await http.delete(path).set('Cookie', accessCookie).expect(404);
    posts.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Invalid category', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    await http
      .post('/posts')
      .set('Cookie', accessCookie)
      .send(body)
      .expect(409);
  });
});
