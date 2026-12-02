import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { DashboardModule } from '../src/dashboard/dashboard.module.js';
import { FeedbackNotifications } from '../src/feedback/feedback-notifications.js';
import { feedbacks_status, users_role } from '../src/generated/prisma/enums.js';
import { NewsModule } from '../src/news/news.module.js';
import { PostImageStorage } from '../src/post-images/post-image.storage.js';
import { PresenceService } from '../src/presence/presence.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Admin dashboard and active presence (e2e)', () => {
  let app: INestApplication<App>;
  let adminCookie: string;
  let memberCookie: string;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const users = { findUnique: vi.fn(), groupBy: vi.fn() };
  const posts = { aggregate: vi.fn(), count: vi.fn(), findMany: vi.fn() };
  const comments = { count: vi.fn(), findMany: vi.fn() };
  const resolutions = { aggregate: vi.fn(), findMany: vi.fn() };
  const feedbacks = { groupBy: vi.fn(), findMany: vi.fn() };
  const categories = { findMany: vi.fn() };
  const banners = { count: vi.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [DashboardModule, NewsModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        client: {
          users,
          posts,
          comments,
          resolutions,
          feedbacks,
          categories,
          banners,
        },
      })
      .overrideProvider(PostImageStorage)
      .useValue({ stream: vi.fn() })
      .overrideProvider(FeedbackNotifications)
      .useValue({ getActiveAdminCount: () => 2 })
      .compile();

    app = module.createNestApplication();
    await app.init();
    const jwt = app.get(JwtService);
    adminCookie =
      'access_token=' +
      jwt.sign(
        { ...caller, id: '1', token_type: 'access' },
        { secret: getTokenSecret('access'), expiresIn: 300 },
      );
    memberCookie =
      'access_token=' +
      jwt.sign(
        { id: '2', full_name: 'Member', role: users_role.USER, token_type: 'access' },
        { secret: getTokenSecret('access'), expiresIn: 300 },
      );
  });

  beforeEach(() => vi.resetAllMocks());

  afterAll(async () => {
    await app?.close();
  });

  it('requires SUPER_ADMIN on /admin/dashboard', async () => {
    const http = request(app.getHttpServer());
    await http.get('/admin/dashboard').expect(401);
    users.findUnique.mockResolvedValue({
      id: 2n,
      full_name: 'Member',
      role: users_role.USER,
    });
    await http.get('/admin/dashboard').set('Cookie', memberCookie).expect(403);
  });

  it('tracks active public visitors and returns aggregated dashboard overview', async () => {
    const http = request(app.getHttpServer());
    users.findUnique.mockResolvedValue(caller);

    await http
      .post('/public/news/presence')
      .send({ visitorId: 'visitor-alpha-1234' })
      .expect(201, { activeVisitors: 1 });
    await http
      .post('/public/news/presence')
      .send({ visitorId: 'visitor-beta-5678' })
      .expect(201, { activeVisitors: 2 });

    const now = new Date();
    posts.aggregate.mockResolvedValue({
      _count: { id: 8 },
      _sum: { likes_count: 25 },
    });
    posts.count.mockResolvedValue(3);
    comments.count.mockResolvedValue(14);
    resolutions.aggregate.mockResolvedValue({
      _count: { id: 4 },
      _sum: { likes_count: 11 },
    });
    feedbacks.groupBy.mockResolvedValue([
      { status: feedbacks_status.PENDING, _count: { id: 2 } },
      { status: feedbacks_status.PROCESSING, _count: { id: 1 } },
      { status: feedbacks_status.RESOLVED, _count: { id: 5 } },
    ]);
    categories.findMany.mockResolvedValue([
      {
        name: 'Điểm tin',
        slug: 'diem-tin',
        posts: [
          { likes_count: 10, _count: { comments: 4 } },
          { likes_count: 15, _count: { comments: 10 } },
        ],
      },
    ]);
    banners.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    users.groupBy.mockResolvedValue([
      { role: users_role.SUPER_ADMIN, _count: { id: 1 } },
      { role: users_role.USER, _count: { id: 4 } },
    ]);
    posts.findMany
      .mockResolvedValueOnce([
        {
          id: 10n,
          title: 'Bài viết nổi bật',
          likes_count: 15,
          published_at: now,
          categories: { name: 'Điểm tin', slug: 'diem-tin' },
          _count: { comments: 10 },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 10n,
          title: 'Bài viết nổi bật',
          created_at: now,
          categories: { name: 'Điểm tin' },
        },
      ]);
    feedbacks.findMany
      .mockResolvedValueOnce([
        {
          id: 9n,
          title: 'Đèn đường hỏng',
          sender_name: 'Nguyễn Văn A',
          location: 'Hẻm 356 Võ Văn Ngân',
          status: feedbacks_status.PENDING,
          created_at: now,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 8n,
          title: 'Thoát nước ngập',
          sender_name: 'Trần Thị B',
          location: 'Đường số 5',
          status: feedbacks_status.RESOLVED,
          updated_at: now,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 9n,
          title: 'Đèn đường hỏng',
          sender_name: 'Nguyễn Văn A',
          status: feedbacks_status.PENDING,
          created_at: now,
        },
      ]);
    comments.findMany.mockResolvedValue([
      {
        id: 21n,
        full_name: 'Lê Văn C',
        content: 'Đồng ý',
        created_at: now,
        posts: { id: 10n, title: 'Bài viết nổi bật' },
      },
    ]);
    resolutions.findMany.mockResolvedValue([
      { id: 3n, title: 'Nghị quyết 03', created_at: now },
    ]);

    const res = await http
      .get('/admin/dashboard')
      .set('Cookie', adminCookie)
      .expect(200);

    expect(res.body.activeUsers).toEqual({
      total: 4,
      publicVisitors: 2,
      adminOnline: 2,
    });
    expect(res.body.summary.feedbacks).toEqual({
      total: 8,
      pending: 2,
      processing: 1,
      resolved: 5,
      unresolved: 3,
    });
    expect(res.body.summary.posts).toEqual({
      total: 8,
      totalLikes: 25,
      totalComments: 14,
      publishedLast7Days: 3,
    });
    expect(res.body.dailyActivity).toHaveLength(7);
    expect(res.body.engagementByCategory).toEqual([
      {
        name: 'Điểm tin',
        slug: 'diem-tin',
        postsCount: 2,
        likesCount: 25,
        commentsCount: 14,
      },
    ]);
    expect(res.body.topPosts[0].id).toBe('10');
    expect(res.body.feedbackLists.unresolved[0].id).toBe('9');
    expect(res.body.feedbackLists.resolved[0].id).toBe('8');
    expect(res.body.recentActivities.length).toBeGreaterThan(0);

    await http
      .post('/public/news/presence/leave')
      .send({ visitorId: 'visitor-alpha-1234' })
      .expect(201, { ok: true });
    expect(app.get(PresenceService).getActiveVisitors()).toBe(1);
  });
});
