import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { BannerModule } from '../src/banner/banner.module.js';
import { FeedbackModule } from '../src/feedback/feedback.module.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ResolutionModule } from '../src/resolution/resolution.module.js';

describe('Feedback, resolutions, and banners (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const timestamps = { created_at: timestamp, updated_at: timestamp };
  const viewTimestamps = {
    createdAt: timestamp.toISOString(),
    updatedAt: timestamp.toISOString(),
  };
  const feedbackInput = {
    title: 'Chiếu sáng',
    content: 'Đèn đường hỏng',
    senderName: 'Nguyễn Văn An',
    senderPhone: '0912 345 678',
    location: 'Đường số 1',
  };
  const feedbackRecord = {
    ...timestamps,
    id: 1n,
    title: feedbackInput.title,
    content: feedbackInput.content,
    sender_name: feedbackInput.senderName,
    sender_phone: '+84912345678',
    location: feedbackInput.location,
    image_url: null,
    feedback_images: [],
    status: 'PENDING',
  };
  const resolutionInput = {
    title: 'Nghị quyết 01',
    pdfUrl: '/docs/01.pdf',
    issuedAt: '2026-01-01',
  };
  const bannerInput = {
    imageUrl: '/images/banner.webp',
    linkUrl: 'https://example.com/news',
  };
  const users = { findUnique: vi.fn() };
  const createModel = () => ({
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  });
  const feedbacks = createModel();
  const resolutions = createModel();
  const banners = createModel();
  const transaction = vi.fn(
    async (
      work: (client: { feedbacks: typeof feedbacks }) => Promise<unknown>,
    ) => work({ feedbacks }),
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [FeedbackModule, ResolutionModule, BannerModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        client: {
          users,
          feedbacks,
          resolutions,
          banners,
          $transaction: transaction,
        },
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
    feedbacks.findMany.mockResolvedValue([]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires SUPER_ADMIN on all management endpoints', async () => {
    const http = request(app.getHttpServer());
    for (const [path, input] of [
      ['/feedbacks', feedbackInput],
      ['/resolutions', resolutionInput],
      ['/banners', bannerInput],
    ] as const) {
      const routes = () => [
        http.post(path).send(input),
        http.get(path),
        http.get(path + '/1'),
        http.patch(path + '/1').send(input),
        http.delete(path + '/1'),
      ];
      await Promise.all(routes().map((route) => route.expect(401)));
      users.findUnique.mockResolvedValue({ ...caller, role: users_role.USER });
      await Promise.all(
        routes().map((route) => route.set('Cookie', cookie).expect(403)),
      );
    }
  });

  it('creates, reads, updates, and deletes feedback with normalized sender fields', async () => {
    const http = request(app.getHttpServer());
    const view = {
      ...viewTimestamps,
      ...feedbackInput,
      id: '1',
      senderPhone: '+84912345678',
      imageUrl: null,
      imageUrls: [],
      status: 'PENDING',
    };
    feedbacks.create.mockResolvedValue(feedbackRecord);
    feedbacks.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([feedbackRecord]);
    feedbacks.findUnique.mockResolvedValue(feedbackRecord);
    feedbacks.update.mockResolvedValue({
      ...feedbackRecord,
      status: 'RESOLVED',
    });
    feedbacks.delete.mockResolvedValue({ id: 1n });
    transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Write conflict', {
        code: 'P2034',
        clientVersion: 'test',
      }),
    );

    await http
      .post('/feedbacks')
      .set('Cookie', cookie)
      .send(feedbackInput)
      .expect(201, view);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(feedbacks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ sender_phone: '+84912345678' }),
      }),
    );
    await http.get('/feedbacks').set('Cookie', cookie).expect(200, [view]);
    await http.get('/feedbacks/1').set('Cookie', cookie).expect(200, view);
    await http
      .patch('/feedbacks/1')
      .set('Cookie', cookie)
      .send({ status: 'RESOLVED' })
      .expect(200, { ...view, status: 'RESOLVED' });
    await http.delete('/feedbacks/1').set('Cookie', cookie).expect(204, '');
  });

  it('checks names, phones, duplicates, and submission rates for feedback', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/feedbacks')
      .set('Cookie', cookie)
      .send({ ...feedbackInput, senderName: 'aaaaaa' })
      .expect(400);
    await http
      .patch('/feedbacks/1')
      .set('Cookie', cookie)
      .send({ senderPhone: '0000000000' })
      .expect(400);
    const recent = { ...feedbackRecord, created_at: new Date() };
    feedbacks.findMany.mockResolvedValueOnce([
      { ...recent, content: ' ĐÈN  ĐƯỜNG HỎNG ' },
    ]);
    await http
      .post('/feedbacks')
      .set('Cookie', cookie)
      .send({ ...feedbackInput, senderPhone: '+84 912 345 678' })
      .expect(409);
    feedbacks.findMany.mockResolvedValueOnce(
      [1, 2, 3].map((number) => ({ ...recent, title: 'Title ' + number })),
    );
    await http
      .post('/feedbacks')
      .set('Cookie', cookie)
      .send(feedbackInput)
      .expect(429);
    expect(feedbacks.create).not.toHaveBeenCalled();
  });

  it('manages resolutions with valid PDF links and issue dates', async () => {
    const http = request(app.getHttpServer());
    const record = {
      ...timestamps,
      id: 1n,
      title: resolutionInput.title,
      pdf_url: resolutionInput.pdfUrl,
      likes_count: 0,
      issued_at: timestamp,
    };
    const view = {
      ...viewTimestamps,
      ...resolutionInput,
      id: '1',
      issuedAt: timestamp.toISOString(),
      likesCount: 0,
    };
    resolutions.create.mockResolvedValue(record);
    resolutions.findMany.mockResolvedValue([record]);
    resolutions.findUnique.mockResolvedValue(record);
    resolutions.update.mockResolvedValue({
      ...record,
      title: 'Nghị quyết sửa đổi',
    });
    resolutions.delete.mockResolvedValue({ id: 1n });

    await http
      .post('/resolutions')
      .set('Cookie', cookie)
      .send(resolutionInput)
      .expect(201, view);
    expect(resolutions.create).toHaveBeenCalledWith({
      data: {
        title: record.title,
        pdf_url: record.pdf_url,
        issued_at: timestamp,
      },
    });
    await http.get('/resolutions').set('Cookie', cookie).expect(200, [view]);
    await http.get('/resolutions/1').set('Cookie', cookie).expect(200, view);
    await http
      .patch('/resolutions/1')
      .set('Cookie', cookie)
      .send({ title: 'Nghị quyết sửa đổi' })
      .expect(200, { ...view, title: 'Nghị quyết sửa đổi' });
    await http
      .patch('/resolutions/1')
      .set('Cookie', cookie)
      .send({ issuedAt: '2026-02-30' })
      .expect(400);
    await http
      .patch('/resolutions/1')
      .set('Cookie', cookie)
      .send({ pdfUrl: 'javascript:alert(1)' })
      .expect(400);
    await http.delete('/resolutions/1').set('Cookie', cookie).expect(204, '');
  });

  it('manages banner visibility, links, and display order', async () => {
    const http = request(app.getHttpServer());
    const record = {
      ...timestamps,
      id: 1n,
      image_url: bannerInput.imageUrl,
      link_url: bannerInput.linkUrl,
      status: 'active',
      sort_order: 0,
    };
    const view = {
      ...viewTimestamps,
      ...bannerInput,
      id: '1',
      status: 'active',
      sortOrder: 0,
    };
    banners.create.mockResolvedValue(record);
    banners.findMany.mockResolvedValue([record]);
    banners.findUnique.mockResolvedValue(record);
    banners.update.mockResolvedValue({
      ...record,
      status: 'off',
      sort_order: 4,
      link_url: null,
    });
    banners.delete.mockResolvedValue({ id: 1n });

    await http
      .post('/banners')
      .set('Cookie', cookie)
      .send(bannerInput)
      .expect(201, view);
    await http.get('/banners').set('Cookie', cookie).expect(200, [view]);
    expect(banners.findMany).toHaveBeenCalledWith({
      orderBy: [{ sort_order: 'asc' }, { id: 'desc' }],
    });
    await http.get('/banners/1').set('Cookie', cookie).expect(200, view);
    await http
      .patch('/banners/1')
      .set('Cookie', cookie)
      .send({ status: 'off', sortOrder: 4, linkUrl: null })
      .expect(200, { ...view, status: 'off', sortOrder: 4, linkUrl: null });
    await http
      .patch('/banners/1')
      .set('Cookie', cookie)
      .send({ sortOrder: -1 })
      .expect(400);
    await http.delete('/banners/1').set('Cookie', cookie).expect(204, '');
    banners.delete.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Missing banner', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await http.delete('/banners/1').set('Cookie', cookie).expect(404);
  });
});
