import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { FeedbackModule } from '../src/feedback/feedback.module.js';
import { users_role } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Public feedback and private images (e2e)', () => {
  let app: INestApplication<App>;
  let adminCookie: string;
  let png: Buffer;
  let jpeg: Buffer;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const users = { findUnique: vi.fn() };
  const feedbacks = { findMany: vi.fn(), create: vi.fn() };
  const feedback_images = { findUnique: vi.fn() };
  const fields = {
    title: 'Đèn đường',
    content: 'Đèn bị hỏng',
    senderName: 'Nguyễn Văn An',
    senderPhone: '0912345678',
    location: '10.850000, 106.770000',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [FeedbackModule] })
      .overrideProvider(PrismaService)
      .useValue({
        client: {
          users,
          feedback_images,
          $transaction: (
            work: (client: { feedbacks: typeof feedbacks }) => unknown,
          ) => work({ feedbacks }),
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
    adminCookie =
      'access_token=' +
      app
        .get(JwtService)
        .sign(
          { ...caller, id: '1', token_type: 'access' },
          { secret: getTokenSecret('access'), expiresIn: 300 },
        );
    const image = sharp({
      create: { width: 2, height: 2, channels: 3, background: 'red' },
    });
    png = await image.clone().png().toBuffer();
    jpeg = await image.jpeg().toBuffer();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(caller);
    feedbacks.findMany.mockResolvedValue([]);
    feedbacks.create.mockResolvedValue({
      id: 2n,
      status: 'PENDING',
      feedback_images: [{ id: 3n }, { id: 4n }],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('accepts a single camera image or multiple selected files and returns a private receipt', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/public/feedbacks')
      .field(fields)
      .attach('images', png, 'camera.png')
      .expect(201, { id: '2', status: 'PENDING' });
    const single = feedbacks.create.mock.calls[0][0].data.feedback_images
      .create as { data: Buffer }[];
    expect(single).toEqual([{ data: png }]);
    await http
      .post('/public/feedbacks')
      .field(fields)
      .attach('images', png, 'one.png')
      .attach('images', jpeg, 'two.jpg')
      .expect(201, { id: '2', status: 'PENDING' });
    const batch = feedbacks.create.mock.calls[1][0].data;
    expect(batch.location).toBe(fields.location);
    expect(batch.sender_phone).toBe('+84912345678');
    const images = batch.feedback_images.create as { data: Buffer }[];
    expect(images[0].data).toEqual(png);
    expect(images[1].data.toString('ascii', 12, 16)).toBe('VP8 ');
  });

  it('rejects files at the 2 MB boundary and rejects public attempts to set status', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/public/feedbacks')
      .field(fields)
      .attach('images', Buffer.alloc(2 * 1024 * 1024), 'too-large.png')
      .expect(413);
    await http
      .post('/public/feedbacks')
      .field(fields)
      .attach('images', Buffer.from('not an image'), 'broken.jpg')
      .expect(415);
    await http
      .post('/public/feedbacks')
      .send({ ...fields, status: 'RESOLVED' })
      .expect(400);
    expect(feedbacks.create).not.toHaveBeenCalled();
  });

  it('serves PNG and legacy WebP only to SUPER_ADMIN and scopes the file to the feedback ID', async () => {
    const http = request(app.getHttpServer());
    const webp = await sharp(png).webp({ lossless: true }).toBuffer();
    const path = '/feedbacks/2/images/3';
    await http.get(path).expect(401);
    users.findUnique.mockResolvedValueOnce({
      ...caller,
      role: users_role.USER,
    });
    await http.get(path).set('Cookie', adminCookie).expect(403);
    expect(feedback_images.findUnique).not.toHaveBeenCalled();
    feedback_images.findUnique.mockResolvedValueOnce({ data: png });
    const pngResponse = await http
      .get(path)
      .set('Cookie', adminCookie)
      .responseType('blob')
      .expect('Content-Type', 'image/png')
      .expect(200);
    expect(pngResponse.body).toEqual(png);
    feedback_images.findUnique.mockResolvedValueOnce({ data: webp });
    const response = await http
      .get(path)
      .set('Cookie', adminCookie)
      .responseType('blob')
      .expect('Content-Type', 'image/webp')
      .expect(200);
    expect(response.body).toEqual(webp);
    expect(feedback_images.findUnique).toHaveBeenCalledWith({
      where: { id: 3n, feedback_id: 2n },
      select: { data: true },
    });
  });
});
