import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import { parseUnsignedBigIntId } from '../common/request-validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PublicPostCache } from '../news/public-post-cache.js';
import { postImageOrder } from '../post-images/post-image-order.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreatePostDto, UpdatePostDto } from './post.dto.js';

const includeImages = { post_images: { orderBy: postImageOrder } };

function toResponse(
  post: Prisma.postsGetPayload<{ include: typeof includeImages }>,
) {
  return {
    id: post.id.toString(),
    categoryId: post.category_id.toString(),
    authorId: post.author_id?.toString() ?? null,
    title: post.title,
    content: post.content,
    thumbnailUrl: post.thumbnail_url,
    imageUrls: post.post_images.map((image) => image.image_url),
    likesCount: post.likes_count,
    publishedAt: post.published_at,
    createdAt: post.created_at,
    updatedAt: post.updated_at,
  };
}

function toImageRows(imageUrls: string[]) {
  return imageUrls.map((url, index) => ({
    image_url: url.trim(),
    sort_order: index,
  }));
}

function rethrowPostError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2003') {
      throw new ConflictException(
        'A category, author, or related record prevents this change.',
      );
    }
    if (error.code === 'P2025') {
      throw new NotFoundException('Post not found.');
    }
  }
  throw error;
}

@Injectable()
export class PostService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postCache: PublicPostCache,
  ) {}

  async create(input: CreatePostDto, currentUserId: string) {
    const { title, content, thumbnailUrl, imageUrls = [] } = input;
    const authorId =
      input.authorId === undefined ? currentUserId : input.authorId;
    const category_id = parseUnsignedBigIntId(input.categoryId, 'category');
    const author_id =
      authorId === null ? null : parseUnsignedBigIntId(authorId, 'author');
    try {
      const post = await this.prisma.client.posts.create({
        data: {
          category_id,
          author_id,
          title,
          content,
          thumbnail_url: thumbnailUrl,
          post_images: { create: toImageRows(imageUrls) },
        },
        include: includeImages,
      });
      await this.postCache.invalidate();
      return toResponse(post);
    } catch (error) {
      rethrowPostError(error);
    }
  }

  async list(rawPage?: string, rawQuery?: string) {
    if (rawPage === undefined && rawQuery === undefined) {
      const posts = await this.prisma.client.posts.findMany({
        orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
        include: includeImages,
      });
      return posts.map(toResponse);
    }

    const query = rawQuery?.trim().slice(0, 120) ?? '';
    const where: Prisma.postsWhereInput = query
      ? {
          OR: [
            { title: { contains: query } },
            { categories: { name: { contains: query } } },
          ],
        }
      : {};

    const total = await this.prisma.client.posts.count({ where });
    const { page, pageSize, totalPages, skip, take } = computePagination(
      rawPage,
      total,
      5,
    );

    const posts = await this.prisma.client.posts.findMany({
      where,
      orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
      include: includeImages,
      skip,
      take,
    });
    const items = posts.map(toResponse);
    return {
      items,
      posts: items,
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async get(id: bigint) {
    const post = await this.prisma.client.posts.findUnique({
      where: { id },
      include: includeImages,
    });
    if (!post) throw new NotFoundException('Post not found.');
    return toResponse(post);
  }

  async update(id: bigint, input: UpdatePostDto) {
    const { categoryId, authorId, title, content, thumbnailUrl, imageUrls } =
      input;
    if (
      [categoryId, authorId, title, content, thumbnailUrl, imageUrls].every(
        (value) => value === undefined,
      )
    ) {
      throw new BadRequestException(
        'Provide at least one post field to update.',
      );
    }

    const data = {
      category_id:
        categoryId === undefined
          ? undefined
          : parseUnsignedBigIntId(categoryId, 'category'),
      author_id:
        authorId == null ? authorId : parseUnsignedBigIntId(authorId, 'author'),
      title,
      content,
      thumbnail_url: thumbnailUrl,
      updated_at: new Date(),
    };
    const client = this.prisma.client;
    try {
      if (imageUrls === undefined) {
        const post = await client.posts.update({
          where: { id },
          data,
          include: includeImages,
        });
        await this.postCache.invalidate();
        return toResponse(post);
      }

      const updated = await client.$transaction(async (transaction) => {
        const post = await transaction.posts.update({ where: { id }, data });
        await transaction.post_images.deleteMany({ where: { post_id: id } });
        if (imageUrls.length > 0) {
          await transaction.post_images.createMany({
            data: toImageRows(imageUrls).map((image) => ({
              ...image,
              post_id: id,
            })),
          });
        }
        const images = await transaction.post_images.findMany({
          where: { post_id: id },
          orderBy: postImageOrder,
        });
        return toResponse({ ...post, post_images: images });
      });
      await this.postCache.invalidate();
      return updated;
    } catch (error) {
      rethrowPostError(error);
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.posts.delete({
        where: { id },
        select: { id: true },
      });
      await this.postCache.invalidate();
    } catch (error) {
      rethrowPostError(error);
    }
  }
}
