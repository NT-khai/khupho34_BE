import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateCommentDto } from '../comment/comment.dto.js';
import { CommentService } from '../comment/comment.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { postImageOrder } from '../post-images/post-image-order.js';
import {
  PostImageStorage,
  postImageFileRoute,
} from '../post-images/post-image.storage.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicPostCache } from './public-post-cache.js';

const categoryFields = {
  slug: true,
  name: true,
  logo_url: true,
} as const satisfies Prisma.categoriesSelect;

const postFields = {
  id: true,
  title: true,
  published_at: true,
  created_at: true,
  thumbnail_url: true,
  likes_count: true,
} as const satisfies Prisma.postsSelect;

const publicCommentFields = {
  id: true,
  post_id: true,
  full_name: true,
  content: true,
  likes_count: true,
  created_at: true,
} as const satisfies Prisma.commentsSelect;

const latestFirst: Prisma.postsOrderByWithRelationInput[] = [
  { published_at: 'desc' },
  { id: 'desc' },
];

const commentsLatestFirst: Prisma.commentsOrderByWithRelationInput[] = [
  { created_at: 'desc' },
  { id: 'desc' },
];

function toCategory(
  category: Prisma.categoriesGetPayload<{ select: typeof categoryFields }>,
) {
  return {
    slug: category.slug,
    name: category.name,
    logoUrl: category.logo_url,
  };
}

function toPost(post: Prisma.postsGetPayload<{ select: typeof postFields }>) {
  return {
    id: post.id.toString(),
    title: post.title,
    publishedAt: post.published_at.toISOString(),
    createdAt: post.created_at.toISOString(),
    thumbnailUrl: post.thumbnail_url,
    likesCount: post.likes_count,
  };
}

type PostContent = Omit<ReturnType<typeof toPost>, 'likesCount'> & {
  content: string;
  category: ReturnType<typeof toCategory>;
  imageUrls: string[];
};

function toPublicComment(
  comment: Prisma.commentsGetPayload<{ select: typeof publicCommentFields }>,
) {
  return {
    id: comment.id.toString(),
    postId: comment.post_id.toString(),
    fullName: comment.full_name,
    content: comment.content,
    likesCount: comment.likes_count,
    createdAt: comment.created_at,
  };
}

const defaultPageSize = 5;

function cacheablePage(rawQuery?: string, rawPage?: string) {
  if (rawQuery?.trim()) return undefined;
  const page = rawPage ?? '1';
  return /^(?:[1-9]|1\d|20)$/.test(page) ? page : undefined;
}

function cacheableSlug(slug: string) {
  return slug.length <= 255 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

function parsePagination(
  rawPage: string | undefined,
  total: number,
  pageSize = defaultPageSize,
) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const parsedPage = Number.parseInt(rawPage ?? '', 10);
  const requestedPage =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const page = Math.min(requestedPage, totalPages);
  return {
    page,
    pageSize,
    total,
    totalPages,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: PostImageStorage,
    private readonly comments: CommentService,
    private readonly postCache: PublicPostCache,
  ) {}

  async listBanners() {
    const banners = await this.prisma.client.banners.findMany({
      where: { status: 'active' },
      select: {
        id: true,
        image_url: true,
      },
      orderBy: { id: 'desc' },
    });
    return banners.map((banner) => ({
      id: banner.id.toString(),
      imageUrl: banner.image_url,
    }));
  }

  async listCategories() {
    const categories = await this.prisma.client.categories.findMany({
      select: categoryFields,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return categories.map(toCategory);
  }

  async getCategory(slug: string, rawQuery?: string, rawPage?: string) {
    const page = cacheablePage(rawQuery, rawPage);
    const scope =
      page && cacheableSlug(slug) ? `category:${slug}:${page}` : undefined;
    return this.postCache.remember(scope, () =>
      this.loadCategory(slug, rawQuery, rawPage),
    );
  }

  private async loadCategory(
    slug: string,
    rawQuery?: string,
    rawPage?: string,
  ) {
    const category = await this.prisma.client.categories.findUnique({
      where: { slug },
      select: { id: true, ...categoryFields },
    });
    if (!category) throw new NotFoundException('Category not found.');

    const query = rawQuery?.trim().slice(0, 120) ?? '';
    const wherePosts: Prisma.postsWhereInput = {
      category_id: category.id,
      published_at: { lte: new Date() },
      ...(query ? { title: { contains: query } } : {}),
    };

    const total = await this.prisma.client.posts.count({ where: wherePosts });
    const { page, pageSize, totalPages, skip, take } = parsePagination(
      rawPage,
      total,
    );

    const posts = await this.prisma.client.posts.findMany({
      where: wherePosts,
      select: postFields,
      orderBy: latestFirst,
      skip,
      take,
    });

    return {
      ...toCategory(category),
      posts: posts.map(toPost),
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async listLatestPosts(rawQuery?: string, rawPage?: string) {
    const page = cacheablePage(rawQuery, rawPage);
    return this.postCache.remember(page ? `latest:${page}` : undefined, () =>
      this.loadLatestPosts(rawQuery, rawPage),
    );
  }

  private async loadLatestPosts(rawQuery?: string, rawPage?: string) {
    const query = rawQuery?.trim().slice(0, 120) ?? '';
    const wherePosts: Prisma.postsWhereInput = {
      published_at: { lte: new Date() },
      ...(query ? { title: { contains: query } } : {}),
    };
    const total = await this.prisma.client.posts.count({ where: wherePosts });
    const { page, pageSize, totalPages, skip, take } = parsePagination(
      rawPage,
      total,
    );

    const posts = await this.prisma.client.posts.findMany({
      where: wherePosts,
      select: {
        ...postFields,
        content: true,
        categories: { select: categoryFields },
        _count: { select: { comments: true } },
      },
      orderBy: latestFirst,
      skip,
      take,
    });
    return {
      posts: posts.map((post) => ({
        ...toPost(post),
        content: post.content,
        commentsCount: post._count.comments,
        category: toCategory(post.categories),
      })),
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async getPost(slug: string, id: bigint) {
    const scope = cacheableSlug(slug) ? `post:${slug}:${id}` : undefined;
    const cached = await this.postCache.lookup<PostContent>(scope);
    const where = {
      id,
      published_at: { lte: new Date() },
      categories: { slug },
    };
    const engagement = {
      likes_count: true,
      comments: {
        select: publicCommentFields,
        orderBy: commentsLatestFirst,
      },
    } as const satisfies Prisma.postsSelect;

    if (cached.value) {
      const post = await this.prisma.client.posts.findUnique({
        where,
        select: engagement,
      });
      if (!post) throw new NotFoundException('Post not found.');
      return {
        ...cached.value,
        likesCount: post.likes_count,
        comments: post.comments.map(toPublicComment),
      };
    }

    const post = await this.prisma.client.posts.findUnique({
      where,
      select: {
        ...postFields,
        content: true,
        categories: { select: categoryFields },
        post_images: { select: { image_url: true }, orderBy: postImageOrder },
        ...engagement,
      },
    });
    if (!post) throw new NotFoundException('Post not found.');
    const { likesCount, ...summary } = toPost(post);
    const content: PostContent = {
      ...summary,
      content: post.content,
      category: toCategory(post.categories),
      imageUrls: post.post_images.map((image) => image.image_url),
    };
    await this.postCache.store(cached.key, content);
    return {
      ...content,
      likesCount,
      comments: post.comments.map(toPublicComment),
    };
  }

  async likePost(id: bigint) {
    const post = await this.prisma.client.$transaction(async (transaction) => {
      const existing = await transaction.posts.findFirst({
        where: { id, published_at: { lte: new Date() } },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Post not found.');
      return transaction.posts.update({
        where: { id },
        data: { likes_count: { increment: 1 } },
        select: { id: true, likes_count: true },
      });
    });
    return { id: post.id.toString(), likesCount: post.likes_count };
  }

  async unlikePost(id: bigint) {
    const post = await this.prisma.client.$transaction(async (transaction) => {
      const existing = await transaction.posts.findFirst({
        where: { id, published_at: { lte: new Date() } },
        select: { id: true, likes_count: true },
      });
      if (!existing) throw new NotFoundException('Post not found.');
      if (existing.likes_count === 0) return existing;
      return transaction.posts.update({
        where: { id },
        data: { likes_count: { decrement: 1 } },
        select: { id: true, likes_count: true },
      });
    });
    return { id: post.id.toString(), likesCount: post.likes_count };
  }

  async listPostComments(id: bigint) {
    const post = await this.prisma.client.posts.findFirst({
      where: { id, published_at: { lte: new Date() } },
      select: {
        comments: {
          select: publicCommentFields,
          orderBy: commentsLatestFirst,
        },
      },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return post.comments.map(toPublicComment);
  }

  async createPostComment(id: bigint, input: CreateCommentDto) {
    const published = await this.prisma.client.posts.findFirst({
      where: { id, published_at: { lte: new Date() } },
      select: { id: true },
    });
    if (!published) throw new NotFoundException('Post not found.');
    const created = await this.comments.create(id, input);
    return {
      id: created.id,
      postId: created.postId,
      fullName: created.fullName,
      content: created.content,
      likesCount: created.likesCount,
      createdAt: created.createdAt,
    };
  }

  async streamImage(filename: string) {
    const url = '/' + postImageFileRoute + '/' + filename;
    const client = this.prisma.client;
    const [category, post, banner] = await Promise.all([
      client.categories.findFirst({
        where: { logo_url: url },
        select: { id: true },
      }),
      client.posts.findFirst({
        where: {
          published_at: { lte: new Date() },
          OR: [
            { thumbnail_url: url },
            { post_images: { some: { image_url: url } } },
          ],
        },
        select: { id: true },
      }),
      client.banners.findFirst({
        where: { image_url: url, status: 'active' },
        select: { id: true },
      }),
    ]);
    if (!category && !post && !banner)
      throw new NotFoundException('Image file not found.');
    return this.images.stream(filename);
  }
}
