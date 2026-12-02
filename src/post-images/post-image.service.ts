import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { maxUnsignedInt } from '../common/resource-fields.js';
import { Prisma, type post_images } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdatePostImageDto } from './post-image.dto.js';
import { postImageOrder } from './post-image-order.js';
import { PostImageStorage } from './post-image.storage.js';
import {
  type PostImageUpload,
  withPostImageUploads,
} from './post-image-upload.js';

function toResponse(image: post_images) {
  return {
    id: image.id.toString(),
    postId: image.post_id.toString(),
    imageUrl: image.image_url,
    sortOrder: image.sort_order,
    createdAt: image.created_at,
  };
}

function rethrowMissingImage(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  ) {
    throw new NotFoundException('Post image not found.');
  }
  throw error;
}

@Injectable()
export class PostImageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: PostImageStorage,
  ) {}

  async upload(postId: bigint, files: PostImageUpload[]) {
    if (!files.length)
      throw new BadRequestException('Upload at least one image.');

    try {
      const images = await withPostImageUploads(this.storage, files, (urls) =>
        this.prisma.client.$transaction(async (transaction) => {
          // Lock the parent before ordering the new images, as gallery replacement also updates this row.
          await transaction.posts.update({
            where: { id: postId },
            data: { updated_at: new Date() },
            select: { id: true },
          });
          const { _max } = await transaction.post_images.aggregate({
            where: { post_id: postId },
            _max: { sort_order: true },
          });
          const lastOrder = _max.sort_order ?? -1;
          const uploads = [];
          for (const [index, url] of urls.entries()) {
            uploads.push(
              await transaction.post_images.create({
                data: {
                  post_id: postId,
                  image_url: url,
                  sort_order: Math.min(maxUnsignedInt, lastOrder + index + 1),
                },
              }),
            );
          }
          return uploads;
        }),
      );
      return images.map(toResponse);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Post not found.');
      }
      throw error;
    }
  }

  async list(postId: bigint) {
    const post = await this.prisma.client.posts.findUnique({
      where: { id: postId },
      select: { post_images: { orderBy: postImageOrder } },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return post.post_images.map(toResponse);
  }

  async get(postId: bigint, id: bigint) {
    const image = await this.prisma.client.post_images.findUnique({
      where: { id, post_id: postId },
    });
    if (!image) throw new NotFoundException('Post image not found.');
    return toResponse(image);
  }

  async update(postId: bigint, id: bigint, input: UpdatePostImageDto) {
    if (input.imageUrl === undefined && input.sortOrder === undefined) {
      throw new BadRequestException(
        'Provide at least one post image field to update.',
      );
    }
    try {
      const image = await this.prisma.client.post_images.update({
        where: { id, post_id: postId },
        data: { image_url: input.imageUrl, sort_order: input.sortOrder },
      });
      return toResponse(image);
    } catch (error) {
      rethrowMissingImage(error);
    }
  }

  async remove(postId: bigint, id: bigint): Promise<void> {
    try {
      await this.prisma.client.post_images.delete({
        where: { id, post_id: postId },
        select: { id: true },
      });
    } catch (error) {
      rethrowMissingImage(error);
    }
  }
}
