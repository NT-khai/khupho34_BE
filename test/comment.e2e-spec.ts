import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { CommentModule } from '../src/comment/comment.module.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Post comment management (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const path = '/posts/2/comments';
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const stamp = new Date('2026-01-01T00:00:00Z');
  const record = {
    id: 3n,
    post_id: 2n,
    full_name: 'Nguyễn Văn An',
    phone: '+84912345678',
    content: 'Cảm ơn khu phố',
    likes_count: 0,
    created_at: stamp,
    updated_at: stamp,
  };
  const view = {
    id: '3',
    postId: '2',
    fullName: record.full_name,
    phone: record.phone,
    content: record.content,
    likesCount: 0,
    createdAt: stamp.toISOString(),
    updatedAt: stamp.toISOString(),
  };
  const body = {
    fullName: '  Nguyễn   Văn An ',
    phone: '0912 345 678',
    content: record.content,
  };
  const users = { findUnique: vi.fn() };
  const posts = { findUnique: vi.fn() };
  const comments = {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const queryRaw = vi.fn();
  const transactionClient = { comments, $queryRaw: queryRaw };
  const transaction = vi.fn(
    async (work: (client: typeof transactionClient) => Promise<unknown>) =>
      work(transactionClient),
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [CommentModule] })
      .overrideProvider(PrismaService)
      .useValue({
        client: { users, posts, comments, $transaction: transaction },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
    cookie =
      'access_token=' +
      app
        .get(JwtService)
        .sign(
          { ...caller, id: '1', token_type: 'access' },
          { secret: getTokenSecret('access'), expiresIn: 300 },
        );
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(caller);
    queryRaw.mockResolvedValue([{ id: 2n }]);
    comments.findMany.mockResolvedValue([]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires the current SUPER_ADMIN role on every comment endpoint', async () => {
    const http = request(app.getHttpServer());
    const routes = () => [
      http.post(path).send(body),
      http.get(path),
      http.get(path + '/3'),
      http.patch(path + '/3').send({ content: 'Updated' }),
      http.delete(path + '/3'),
    ];
    await Promise.all(routes().map((route) => route.expect(401)));
    users.findUnique.mockResolvedValue({ ...caller, role: users_role.USER });
    await Promise.all(
      routes().map((route) => route.set('Cookie', cookie).expect(403)),
    );
    expect(transaction).not.toHaveBeenCalled();
    expect(posts.findUnique).not.toHaveBeenCalled();
    expect(comments.findUnique).not.toHaveBeenCalled();
    expect(comments.delete).not.toHaveBeenCalled();
  });

  it('normalizes input and scopes comment CRUD to its parent post', async () => {
    const http = request(app.getHttpServer());
    comments.create.mockResolvedValue(record);
    comments.findUnique.mockResolvedValue(record);
    posts.findUnique.mockResolvedValue({ comments: [record] });
    comments.update.mockResolvedValue({ ...record, content: 'Đã sửa' });
    comments.delete.mockResolvedValue({ id: 3n });

    await http.post(path).set('Cookie', cookie).send(body).expect(201, view);
    expect(comments.create).toHaveBeenCalledWith({
      data: {
        post_id: 2n,
        phone: record.phone,
        full_name: record.full_name,
        content: record.content,
      },
    });
    await http.get(path).set('Cookie', cookie).expect(200, [view]);
    await http
      .get(path + '/3')
      .set('Cookie', cookie)
      .expect(200, view);
    await http
      .patch(path + '/3')
      .set('Cookie', cookie)
      .send({ content: 'Đã sửa' })
      .expect(200, { ...view, content: 'Đã sửa' });
    expect(comments.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ post_id: 2n, id: { not: 3n } }),
      }),
    );
    await http
      .delete(path + '/3')
      .set('Cookie', cookie)
      .expect(204, '');
    expect(comments.delete).toHaveBeenCalledWith({
      where: { id: 3n, post_id: 2n },
      select: { id: true },
    });

    comments.findUnique.mockResolvedValueOnce(null);
    await http.get('/posts/9/comments/3').set('Cookie', cookie).expect(404);
    expect(comments.findUnique).toHaveBeenLastCalledWith({
      where: { id: 3n, post_id: 9n },
    });
    comments.delete.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Missing comment', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await http.delete('/posts/9/comments/3').set('Cookie', cookie).expect(404);
  });

  it('rejects malformed phones and name spam on create and update', async () => {
    const http = request(app.getHttpServer());
    for (const fields of [
      { phone: '0000000000' },
      { phone: 'call 0912345678' },
      { phone: '+84 0912345678' },
      { fullName: '12345' },
      { fullName: 'aaaaaa' },
      { fullName: 'Nguyễn !!!' },
    ]) {
      await http
        .post(path)
        .set('Cookie', cookie)
        .send({ ...body, ...fields })
        .expect(400);
      await http
        .patch(path + '/3')
        .set('Cookie', cookie)
        .send(fields)
        .expect(400);
    }
    expect(transaction).not.toHaveBeenCalled();
  });

  it('blocks repeated content and excessive submissions under normalized phone numbers', async () => {
    const http = request(app.getHttpServer());
    const recent = new Date();
    comments.findMany.mockResolvedValueOnce([
      { content: ' CẢM  ƠN KHU PHỐ ', created_at: recent },
    ]);
    await http
      .post(path)
      .set('Cookie', cookie)
      .send({ ...body, phone: '+84 912-345-678', fullName: 'Tên khác' })
      .expect(409);
    expect(comments.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          phone: { in: ['+84912345678', '0912345678'] },
        }),
      }),
    );

    comments.findMany.mockResolvedValueOnce(
      ['Một', 'Hai', 'Ba'].map((content) => ({ content, created_at: recent })),
    );
    await http.post(path).set('Cookie', cookie).send(body).expect(429);
    expect(comments.create).not.toHaveBeenCalled();

    queryRaw.mockResolvedValueOnce([]);
    await http.post(path).set('Cookie', cookie).send(body).expect(404);
  });
});
