import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PostImageModule } from '../src/post-images/post-image.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Post image management (e2e)', () => {
  let app: INestApplication<App>;
  let directory: string;
  let cookie: string;
  let png: Buffer;
  let jpeg: Buffer;
  const path = '/posts/2/images';
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const users = { findUnique: vi.fn() };
  const posts = { findUnique: vi.fn(), update: vi.fn() };
  const post_images = {
    aggregate: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const transaction = vi.fn(
    async (
      work: (client: {
        posts: typeof posts;
        post_images: typeof post_images;
      }) => Promise<unknown>,
    ) => work({ posts, post_images }),
  );

  function upload() {
    return request(app.getHttpServer())
      .post(path)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
  }

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'khupho-post-images-'));
    vi.stubEnv('POST_IMAGE_UPLOAD_DIR', directory);
    const module = await Test.createTestingModule({
      imports: [PostImageModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        client: { users, posts, post_images, $transaction: transaction },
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
    const image = sharp({
      create: { width: 2, height: 2, channels: 3, background: '#6286ae' },
    });
    png = await image.clone().png().toBuffer();
    jpeg = await image.jpeg().toBuffer();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(caller);
    posts.update.mockResolvedValue({ id: 2n });
    post_images.aggregate.mockResolvedValue({ _max: { sort_order: null } });
    post_images.create.mockImplementation(({ data }) => ({
      ...data,
      id: BigInt(data.sort_order + 1),
      created_at: timestamp,
    }));
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('detects the real format and serves original PNG and converted WebP', async () => {
    const single = await upload().attach('images', png, 'one.png').expect(201);
    expect(single.body).toHaveLength(1);
    post_images.aggregate.mockResolvedValue({ _max: { sort_order: 0 } });
    const batch = await upload()
      .attach('images', png, 'misnamed.jpg')
      .attach('images', jpeg, 'misnamed.png')
      .expect(201);
    const [original, converted] = batch.body;
    expect([original.sortOrder, converted.sortOrder]).toEqual([1, 2]);
    expect(original.imageUrl).toMatch(/^\/uploads\/post-images\/.+\.png$/);
    expect(converted.imageUrl).toMatch(/^\/uploads\/post-images\/.+\.webp$/);

    const http = request(app.getHttpServer());
    const pngFile = await http
      .get(original.imageUrl)
      .set('Cookie', cookie)
      .responseType('blob')
      .expect('Content-Type', 'image/png')
      .expect(200);
    const webpFile = await http
      .get(converted.imageUrl)
      .set('Cookie', cookie)
      .responseType('blob')
      .expect('Content-Type', 'image/webp')
      .expect(200);
    expect(pngFile.body).toEqual(png);
    expect(webpFile.body.toString('ascii', 12, 16)).toBe('VP8 ');
    await http.get(original.imageUrl).expect(401);
  });

  it('enforces 2 MB per file and removes staged files on a failed batch', async () => {
    const limit = 2 * 1024 * 1024;
    const exactPng = Buffer.concat([png, Buffer.alloc(limit - png.length)]);
    await upload().attach('images', exactPng, 'limit.png').expect(201);
    const before = (await readdir(directory)).sort();

    await upload()
      .attach('images', Buffer.alloc(limit + 1), 'large.png')
      .expect(413);
    await upload()
      .attach('images', png, 'valid.png')
      .attach('images', Buffer.from('not an image'), 'invalid.png')
      .expect(415);
    posts.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Missing post', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await upload().attach('images', png, 'missing-post.png').expect(404);
    expect((await readdir(directory)).sort()).toEqual(before);
  });

  it('requires admin access and scopes updates and deletes to the parent post', async () => {
    const http = request(app.getHttpServer());
    await http.get(path).expect(401);
    await http
      .post(path)
      .set('Cookie', cookie)
      .attach('images', png, 'one.png')
      .expect(403);
    users.findUnique.mockResolvedValueOnce({
      ...caller,
      role: users_role.USER,
    });
    await upload().attach('images', png, 'one.png').expect(403);
    expect(transaction).not.toHaveBeenCalled();

    const record = {
      id: 3n,
      post_id: 2n,
      image_url: '/external.webp',
      sort_order: 2,
      created_at: timestamp,
    };
    const view = {
      id: '3',
      postId: '2',
      imageUrl: record.image_url,
      sortOrder: 2,
      createdAt: timestamp.toISOString(),
    };
    posts.findUnique.mockResolvedValueOnce({ post_images: [record] });
    post_images.findUnique.mockResolvedValueOnce(record);
    post_images.update.mockResolvedValueOnce(record);
    post_images.delete.mockResolvedValueOnce({ id: 3n });
    await http.get(path).set('Cookie', cookie).expect(200, [view]);
    await http
      .get(path + '/3')
      .set('Cookie', cookie)
      .expect(200, view);
    await http
      .patch(path + '/3')
      .set('Cookie', cookie)
      .send({ sortOrder: 2 })
      .expect(200, view);
    await http
      .delete(path + '/3')
      .set('Cookie', cookie)
      .expect(204, '');
    expect(post_images.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 3n, post_id: 2n },
      }),
    );
    expect(post_images.delete).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 3n, post_id: 2n },
      }),
    );
    post_images.findUnique.mockResolvedValueOnce(null);
    await http.get('/posts/9/images/3').set('Cookie', cookie).expect(404);
  });
});
