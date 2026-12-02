import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { convertImageToWebp } from '../common/image.js';
import { maxUnsignedInt } from '../common/resource-fields.js';
import { Prisma, type post_images } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdatePostImageDto } from './post-image.dto.js';
import { postImageOrder } from './post-image-order.js';
import { PostImageStorage, postImageFileRoute } from './post-image.storage.js';

export const maxImageBytes = 2 * 1024 * 1024;
export const maxImagesPerUpload = 10;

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

async function encodeImage(input: Buffer): Promise<Buffer> {
  if (input.length > maxImageBytes) {
    throw new PayloadTooLargeException('Each image must be 2 MB or smaller.');
  }
  let webp: Buffer;
  try {
    webp = await convertImageToWebp(input);
  } catch {
    throw new UnsupportedMediaTypeException(
      'The file is not a supported image.',
    );
  }
  if (webp.length > maxImageBytes) {
    throw new PayloadTooLargeException('The converted WebP exceeds 2 MB.');
  }
  return webp;
}

@Injectable()
export class PostImageService {
  private readonly logger = new Logger(PostImageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: PostImageStorage,
  ) {}

  async upload(postId: bigint, files: { buffer: Buffer }[]) {
    if (!files.length)
      throw new BadRequestException('Upload at least one image.');

    const names: string[] = [];
    try {
      for (const { buffer } of files) {
        const webp = await encodeImage(buffer);
        names.push(await this.storage.save(webp));
      }

      const images = await this.prisma.client.$transaction(
        async (transaction) => {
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
          for (const [index, filename] of names.entries()) {
            uploads.push(
              await transaction.post_images.create({
                data: {
                  post_id: postId,
                  image_url: '/' + postImageFileRoute + '/' + filename,
                  sort_order: Math.min(maxUnsignedInt, lastOrder + index + 1),
                },
              }),
            );
          }
          return uploads;
        },
      );
      return images.map(toResponse);
    } catch (error) {
      const removals = await Promise.allSettled(
        names.map((name) => this.storage.remove(name)),
      );
      for (const removal of removals) {
        if (removal.status === 'rejected') this.logger.error(removal.reason);
      }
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
