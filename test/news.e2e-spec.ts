import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'node:stream';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { NewsModule } from '../src/news/news.module.js';
import { PostImageStorage } from '../src/post-images/post-image.storage.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Public news (e2e)', () => {
  let app: INestApplication<App>;
  const banners = { findMany: vi.fn(), findFirst: vi.fn() };
  const categories = {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  };
  const posts = {
    count: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  };
  const comments = { findMany: vi.fn(), create: vi.fn() };
  const queryRaw = vi.fn();
  const stream = vi.fn();
  const category = {
    id: 7n,
    slug: 'diem-tin',
    name: 'Điểm tin',
    logo_url: null,
  };
  const categoryView = {
    slug: category.slug,
    name: category.name,
    logoUrl: null,
  };
  const post = {
    id: 18_446_744_073_709_551_615n,
    title: 'Thông báo mới',
    published_at: new Date('2026-01-01T00:00:00Z'),
    created_at: new Date('2026-01-01T00:00:00Z'),
    likes_count: 3,
    thumbnail_url: null,
  };
  const postView = {
    id: post.id.toString(),
    title: post.title,
    publishedAt: post.published_at.toISOString(),
    createdAt: post.created_at.toISOString(),
    likesCount: 3,
    thumbnailUrl: null,
  };

  beforeAll(async () => {
    const tx = { posts, comments, $queryRaw: queryRaw };
    const module = await Test.createTestingModule({ imports: [NewsModule] })
      .overrideProvider(PrismaService)
      .useValue({
        client: {
          banners,
          categories,
          posts,
          $transaction: (work: (client: typeof tx) => unknown) => work(tx),
        },
      })
      .overrideProvider(PostImageStorage)
      .useValue({ stream })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => vi.resetAllMocks());

  afterAll(async () => {
    await app?.close();
  });

  it('returns active banners, paginated categories (5 per page), and title-only search', async () => {
    const http = request(app.getHttpServer());
    banners.findMany.mockResolvedValue([
      {
        id: 1n,
        image_url: '/uploads/post-images/banner.webp',
      },
    ]);
    categories.findMany.mockResolvedValue([category]);
    categories.findUnique.mockResolvedValue(category);
    posts.count
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(7);
    posts.findMany
      .mockResolvedValueOnce([post])
      .mockResolvedValueOnce([{ ...post, title: 'Bài viết test' }])
      .mockResolvedValueOnce([
        {
          ...post,
          content: 'Nội dung mới nhất',
          categories: category,
          _count: { comments: 1 },
        },
      ]);

    await http.get('/public/news/banners').expect(200, [
      {
        id: '1',
        imageUrl: '/uploads/post-images/banner.webp',
      },
    ]);
    expect(banners.findMany).toHaveBeenCalledWith({
      where: { status: 'active' },
      select: { id: true, image_url: true },
      orderBy: { id: 'desc' },
    });
    await http.get('/public/news/categories').expect(200, [categoryView]);
    await http
      .get('/public/news/categories/diem-tin?page=2')
      .expect(200, {
        ...categoryView,
        posts: [postView],
        page: 2,
        pageSize: 5,
        total: 12,
        totalPages: 3,
      });
    expect(posts.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        skip: 5,
        take: 5,
      }),
    );

    await http
      .get('/public/news/categories/diem-tin?q=test')
      .expect(200, {
        ...categoryView,
        posts: [{ ...postView, title: 'Bài viết test' }],
        page: 1,
        pageSize: 5,
        total: 1,
        totalPages: 1,
      });
    expect(posts.count).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          category_id: category.id,
          title: { contains: 'test' },
        }),
      }),
    );
    expect(posts.count.mock.calls[1][0].where).not.toHaveProperty('OR');

    await http.get('/public/news/posts?page=2').expect(200, {
      posts: [
        {
          ...postView,
          content: 'Nội dung mới nhất',
          commentsCount: 1,
          category: categoryView,
        },
      ],
      page: 2,
      pageSize: 5,
      total: 7,
      totalPages: 2,
    });
    expect(posts.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
      }),
    );
  });

  it('scopes a published article to its category and returns gallery and public comments', async () => {
    const http = request(app.getHttpServer());
    posts.findUnique
      .mockResolvedValueOnce({
        ...post,
        categories: category,
        content: 'Nội dung tin tức',
        post_images: [{ image_url: '/one.webp' }, { image_url: '/two.webp' }],
        comments: [
          {
            id: 10n,
            post_id: post.id,
            full_name: 'Nguyễn Văn A',
            content: 'Bài viết hữu ích',
            likes_count: 0,
            created_at: new Date('2026-01-02T00:00:00Z'),
          },
        ],
      })
      .mockResolvedValueOnce(null);
    const path = '/public/news/categories/diem-tin/posts/' + postView.id;
    await http.get(path).expect(200, {
      ...postView,
      category: categoryView,
      content: 'Nội dung tin tức',
      imageUrls: ['/one.webp', '/two.webp'],
      comments: [
        {
          id: '10',
          postId: postView.id,
          fullName: 'Nguyễn Văn A',
          content: 'Bài viết hữu ích',
          likesCount: 0,
          createdAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    });
    await http.get(path.replace('diem-tin', 'other')).expect(404);
  });

  it('supports liking, unliking, and commenting on a published post', async () => {
    const http = request(app.getHttpServer());
    posts.findFirst
      .mockResolvedValueOnce({ id: post.id })
      .mockResolvedValueOnce({ id: post.id, likes_count: 4 })
      .mockResolvedValueOnce({ id: post.id });
    posts.update
      .mockResolvedValueOnce({ id: post.id, likes_count: 4 })
      .mockResolvedValueOnce({ id: post.id, likes_count: 3 });

    await http
      .post(`/public/news/posts/${postView.id}/like`)
      .expect(201, { id: postView.id, likesCount: 4 });
    await http
      .delete(`/public/news/posts/${postView.id}/like`)
      .expect(200, { id: postView.id, likesCount: 3 });

    queryRaw.mockResolvedValue([{ id: post.id }]);
    comments.findMany.mockResolvedValue([]);
    comments.create.mockResolvedValue({
      id: 11n,
      post_id: post.id,
      full_name: 'Trần Thị Bình',
      phone: '+84912345678',
      content: 'Rất đồng tình',
      likes_count: 0,
      created_at: new Date('2026-01-03T00:00:00Z'),
      updated_at: new Date('2026-01-03T00:00:00Z'),
    });

    await http
      .post(`/public/news/posts/${postView.id}/comments`)
      .send({
        fullName: 'Trần Thị Bình',
        phone: '0912345678',
        content: 'Rất đồng tình',
      })
      .expect(201, {
        id: '11',
        postId: postView.id,
        fullName: 'Trần Thị Bình',
        content: 'Rất đồng tình',
        likesCount: 0,
        createdAt: '2026-01-03T00:00:00.000Z',
      });
  });

  it.each([
    ['png', 'image/png'],
    ['webp', 'image/webp'],
  ])('serves %s files referenced in public content or active banners', async (extension, contentType) => {
    const http = request(app.getHttpServer());
    const filename = 'aa988982-25b0-4b94-9a9b-780a3f042e56.' + extension;
    const path = '/public/news/images/' + filename;
    const bytes = Buffer.from('RIFF');
    categories.findFirst.mockResolvedValue(null);
    posts.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: post.id });
    banners.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 1n })
      .mockResolvedValueOnce(null);
    stream.mockImplementation(() => Readable.from([bytes]));

    await http.get(path).expect(404);
    expect(stream).not.toHaveBeenCalled();

    const bannerMedia = await http
      .get(path)
      .responseType('blob')
      .expect('Content-Type', contentType)
      .expect(200);
    expect(bannerMedia.body).toEqual(bytes);

    const media = await http
      .get(path)
      .responseType('blob')
      .expect('Content-Type', contentType)
      .expect(200);
    expect(media.body).toEqual(bytes);
    expect(stream).toHaveBeenCalledWith(filename);
  });
});
