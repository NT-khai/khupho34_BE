import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { postImageOrder } from '../post-images/post-image-order.js';
import {
  PostImageStorage,
  postImageFileRoute,
} from '../post-images/post-image.storage.js';
import { PrismaService } from '../prisma/prisma.service.js';

const categoryFields = {
  slug: true,
  name: true,
  logo_url: true,
} as const satisfies Prisma.categoriesSelect;

const postFields = {
  id: true,
  title: true,
  published_at: true,
  thumbnail_url: true,
} as const satisfies Prisma.postsSelect;

const latestFirst: Prisma.postsOrderByWithRelationInput[] = [
  { published_at: 'desc' },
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
    publishedAt: post.published_at,
    thumbnailUrl: post.thumbnail_url,
  };
}

@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: PostImageStorage,
  ) {}

  async listCategories() {
    const categories = await this.prisma.client.categories.findMany({
      select: categoryFields,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return categories.map(toCategory);
  }

  async getCategory(slug: string) {
    const category = await this.prisma.client.categories.findUnique({
      where: { slug },
      select: {
        ...categoryFields,
        posts: {
          where: { published_at: { lte: new Date() } },
          select: postFields,
          orderBy: latestFirst,
        },
      },
    });
    if (!category) throw new NotFoundException('Category not found.');
    return { ...toCategory(category), posts: category.posts.map(toPost) };
  }

  async listLatestPosts() {
    const posts = await this.prisma.client.posts.findMany({
      where: { published_at: { lte: new Date() } },
      select: { ...postFields, categories: { select: categoryFields } },
      orderBy: latestFirst,
      take: 6,
    });
    return posts.map((post) => ({
      ...toPost(post),
      category: toCategory(post.categories),
    }));
  }

  async getPost(slug: string, id: bigint) {
    const post = await this.prisma.client.posts.findUnique({
      where: { id, published_at: { lte: new Date() }, categories: { slug } },
      select: {
        ...postFields,
        content: true,
        categories: { select: categoryFields },
        post_images: { select: { image_url: true }, orderBy: postImageOrder },
      },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return {
      ...toPost(post),
      content: post.content,
      category: toCategory(post.categories),
      imageUrls: post.post_images.map((image) => image.image_url),
    };
  }

  async streamImage(filename: string) {
    const url = '/' + postImageFileRoute + '/' + filename;
    const client = this.prisma.client;
    const [category, post] = await Promise.all([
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
    ]);
    if (!category && !post)
      throw new NotFoundException('Image file not found.');
    return this.images.stream(filename);
  }
}
