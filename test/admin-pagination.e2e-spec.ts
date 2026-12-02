import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Readable } from 'node:stream';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { BannerModule } from '../src/banner/banner.module.js';
import { CategoryModule } from '../src/category/category.module.js';
import { FeedbackModule } from '../src/feedback/feedback.module.js';
import { feedbacks_status, users_role } from '../src/generated/prisma/enums.js';
import { PostImageStorage } from '../src/post-images/post-image.storage.js';
import { PostModule } from '../src/post/post.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ResolutionModule } from '../src/resolution/resolution.module.js';
import { ResolutionStorage } from '../src/resolution/resolution-storage.js';
import { UserModule } from '../src/user/user.module.js';

describe('Admin pagination (e2e)', () => {
  let app: INestApplication<App>;
  let accessCookie: string;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const now = new Date('2026-01-01T00:00:00Z');

  const users = {
    findUnique: vi.fn(),
    count: vi.fn(),
    findMany: vi.fn(),
  };
  const categories = {
    count: vi.fn(),
    findMany: vi.fn(),
  };
  const posts = {
    count: vi.fn(),
    findMany: vi.fn(),
  };
  const feedbacks = {
    count: vi.fn(),
    findFirst: vi.fn(),
    groupBy: vi.fn(),
    findMany: vi.fn(),
  };
  const resolutions = {
    count: vi.fn(),
    findMany: vi.fn(),
  };
  const banners = { count: vi.fn(), findMany: vi.fn() };
  const stream = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        BannerModule,
        CategoryModule,
        PostModule,
        FeedbackModule,
        ResolutionModule,
        UserModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({
        client: { users, categories, posts, feedbacks, resolutions, banners },
      })
      .overrideProvider(PostImageStorage)
      .useValue({ save: vi.fn(), remove: vi.fn(), stream: vi.fn() })
      .overrideProvider(ResolutionStorage)
      .useValue({ withPdf: vi.fn(), stream })
      .compile();

    app = module.createNestApplication();
    await app.init();
    accessCookie =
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
  });

  afterAll(async () => {
    await app?.close();
  });

  it('paginates categories, posts, feedbacks, resolutions at 5/page and users at 10/page', async () => {
    const http = request(app.getHttpServer());

    categories.count.mockResolvedValue(12);
    categories.findMany.mockResolvedValue([
      {
        id: 6n,
        name: 'Điểm tin',
        slug: 'diem-tin',
        logo_url: null,
        created_at: now,
        updated_at: now,
      },
    ]);
    await http
      .get('/categories?page=2')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          page: 2,
          pageSize: 5,
          total: 12,
          totalPages: 3,
        });
        expect(res.body.items).toHaveLength(1);
      });
    expect(categories.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );

    posts.count.mockResolvedValue(8);
    posts.findMany.mockResolvedValue([
      {
        id: 2n,
        category_id: 1n,
        author_id: 1n,
        title: 'Tin test',
        content: 'Nội dung',
        thumbnail_url: null,
        post_images: [],
        likes_count: 1,
        published_at: now,
        created_at: now,
        updated_at: now,
      },
    ]);
    await http
      .get('/posts?page=2&q=test')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          page: 2,
          pageSize: 5,
          total: 8,
          totalPages: 2,
        });
        expect(res.body.items).toHaveLength(1);
      });
    expect(posts.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );

    feedbacks.count.mockResolvedValue(7);
    feedbacks.groupBy.mockResolvedValue([
      { status: feedbacks_status.PENDING, _count: { id: 7 } },
      { status: feedbacks_status.RESOLVED, _count: { id: 3 } },
    ]);
    feedbacks.findMany.mockResolvedValue([
      {
        id: 5n,
        title: 'Đèn đường',
        content: 'Bị tắt',
        image_url: null,
        feedback_images: [],
        sender_name: 'An',
        sender_phone: '0912345678',
        location: 'Thủ Đức',
        status: feedbacks_status.PENDING,
        created_at: now,
        updated_at: now,
      },
    ]);
    await http
      .get('/feedbacks?page=2&status=PENDING')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          page: 2,
          pageSize: 5,
          total: 7,
          totalPages: 2,
          counts: { all: 10, pending: 7, processing: 0, resolved: 3 },
        });
      });
    expect(feedbacks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );

    resolutions.count.mockResolvedValue(6);
    resolutions.findMany.mockResolvedValue([
      {
        id: 1n,
        title: 'Nghị quyết 01',
        pdf_url: '/uploads/resolutions/test.pdf',
        likes_count: 2,
        issued_at: now,
        created_at: now,
        updated_at: now,
      },
    ]);
    await http
      .get('/resolutions?page=2')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          page: 2,
          pageSize: 5,
          total: 6,
          totalPages: 2,
        });
      });
    expect(resolutions.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );

    users.count.mockResolvedValue(23);
    users.findMany.mockResolvedValue([
      {
        id: 11n,
        full_name: 'User 11',
        email: 'u11@example.com',
        role: users_role.USER,
        created_at: now,
        updated_at: now,
      },
    ]);
    await http
      .get('/users?page=2')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          page: 2,
          pageSize: 10,
          total: 23,
          totalPages: 3,
        });
      });
    expect(users.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 }),
    );
  });

  it('paginates banners in display order and clamps the requested page', async () => {
    banners.count.mockResolvedValue(11);
    banners.findMany.mockResolvedValue([{
      id: 1n,
      image_url: '/uploads/banner.webp',
      link_url: null,
      status: 'active',
      sort_order: 3,
      created_at: now,
      updated_at: now,
    }]);

    await request(app.getHttpServer())
      .get('/banners?page=4')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ page: 3, pageSize: 5, total: 11, totalPages: 3 });
        expect(body.items).toMatchObject([{ id: '1', sortOrder: 3 }]);
      });
    expect(banners.findMany).toHaveBeenCalledWith({
      orderBy: [{ sort_order: 'asc' }, { id: 'desc' }], skip: 10, take: 5,
    });
  });

  it('opens the page containing the feedback linked from a notification', async () => {
    feedbacks.count.mockResolvedValueOnce(12).mockResolvedValueOnce(5);
    feedbacks.groupBy.mockResolvedValue([]);
    feedbacks.findFirst.mockResolvedValue({ id: 8n, created_at: now });
    feedbacks.findMany.mockResolvedValue([{
      id: 8n,
      feedback_images: [],
    }]);

    await request(app.getHttpServer())
      .get('/feedbacks?page=1&focus=8')
      .set('Cookie', accessCookie)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ page: 2, pageSize: 5, items: [{ id: '8' }] });
      });
    expect(feedbacks.count).toHaveBeenLastCalledWith({
      where: { AND: [{}, { OR: [
        { created_at: { gt: now } },
        { created_at: now, id: { gt: 8n } },
      ] }] },
    });
    expect(feedbacks.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
  });

  it('serves the admin PDF inline on request and keeps the download option', async () => {
    const http = request(app.getHttpServer());
    const path = '/uploads/resolutions/aa988982-25b0-4b94-9a9b-780a3f042e56.pdf';
    stream.mockImplementation(() => Readable.from([Buffer.from('%PDF-1.4\n%%EOF')]));

    await http.get(path + '?inline=1').expect(401);
    await http.get(path + '?inline=1').set('Cookie', accessCookie)
      .expect('Content-Type', 'application/pdf')
      .expect('Content-Disposition', 'inline; filename="nghi-quyet.pdf"')
      .expect(200);
    await http.get(path).set('Cookie', accessCookie)
      .expect('Content-Disposition', 'attachment; filename="nghi-quyet.pdf"')
      .expect(200);
  });
});
