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
  const categories = {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  };
  const posts = { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() };
  const stream = vi.fn();
  const category = { slug: 'diem-tin', name: 'Điểm tin', logo_url: null };
  const categoryView = {
    slug: category.slug,
    name: category.name,
    logoUrl: null,
  };
  const post = {
    id: 18_446_744_073_709_551_615n,
    title: 'Thông báo mới',
    published_at: new Date('2026-01-01T00:00:00Z'),
    thumbnail_url: null,
  };
  const postView = {
    id: post.id.toString(),
    title: post.title,
    publishedAt: post.published_at.toISOString(),
    thumbnailUrl: null,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [NewsModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { categories, posts } })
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

  it('returns category data and published summaries without authentication', async () => {
    const http = request(app.getHttpServer());
    categories.findMany.mockResolvedValue([category]);
    categories.findUnique.mockResolvedValue({ ...category, posts: [post] });
    posts.findMany.mockResolvedValue([{ ...post, categories: category }]);
    await http.get('/public/news/categories').expect(200, [categoryView]);
    await http
      .get('/public/news/categories/diem-tin')
      .expect(200, { ...categoryView, posts: [postView] });
    await http
      .get('/public/news/posts')
      .expect(200, [{ ...postView, category: categoryView }]);
    expect(categories.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { slug: category.slug },
        select: expect.objectContaining({
          posts: expect.objectContaining({
            where: { published_at: { lte: expect.any(Date) } },
          }),
        }),
      }),
    );
    expect(posts.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { published_at: { lte: expect.any(Date) } },
        take: 6,
      }),
    );
  });

  it('scopes a published article to its category and returns its gallery', async () => {
    const http = request(app.getHttpServer());
    posts.findUnique
      .mockResolvedValueOnce({
        ...post,
        categories: category,
        content: 'Nội dung tin tức',
        post_images: [{ image_url: '/one.webp' }, { image_url: '/two.webp' }],
      })
      .mockResolvedValueOnce(null);
    const path = '/public/news/categories/diem-tin/posts/' + postView.id;
    await http.get(path).expect(200, {
      ...postView,
      category: categoryView,
      content: 'Nội dung tin tức',
      imageUrls: ['/one.webp', '/two.webp'],
    });
    expect(posts.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: post.id,
          categories: { slug: category.slug },
          published_at: { lte: expect.any(Date) },
        },
      }),
    );
    await http.get(path.replace('diem-tin', 'other')).expect(404);
  });

  it('serves uploaded WebP bytes only for files referenced in public content', async () => {
    const http = request(app.getHttpServer());
    const filename = 'aa988982-25b0-4b94-9a9b-780a3f042e56.webp';
    const path = '/public/news/images/' + filename;
    const bytes = Buffer.from('RIFF');
    categories.findFirst.mockResolvedValue(null);
    posts.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: post.id });
    stream.mockResolvedValue(Readable.from([bytes]));

    await http.get(path).expect(404);
    expect(stream).not.toHaveBeenCalled();
    const media = await http
      .get(path)
      .responseType('blob')
      .expect('Content-Type', 'image/webp')
      .expect(200);
    expect(media.body).toEqual(bytes);
    expect(stream).toHaveBeenCalledWith(filename);
    expect(posts.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          published_at: { lte: expect.any(Date) },
        }),
      }),
    );
  });
});
