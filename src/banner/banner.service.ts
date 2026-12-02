import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { banners } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type { CreateBannerDto, UpdateBannerDto } from './banner.dto.js';

function toResponse(banner: banners) {
  return {
    id: banner.id.toString(),
    imageUrl: banner.image_url,
    linkUrl: banner.link_url,
    status: banner.status,
    sortOrder: banner.sort_order,
    createdAt: banner.created_at,
    updatedAt: banner.updated_at,
  };
}

@Injectable()
export class BannerService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateBannerDto) {
    const banner = await this.prisma.client.banners.create({
      data: {
        image_url: input.imageUrl,
        link_url: input.linkUrl,
        status: input.status,
        sort_order: input.sortOrder,
      },
    });
    return toResponse(banner);
  }

  async list() {
    const banners = await this.prisma.client.banners.findMany({
      orderBy: [{ sort_order: 'asc' }, { id: 'desc' }],
    });
    return banners.map(toResponse);
  }

  async get(id: bigint) {
    const banner = await this.prisma.client.banners.findUnique({
      where: { id },
    });
    if (!banner) throw new NotFoundException('Banner not found.');
    return toResponse(banner);
  }

  async update(id: bigint, input: UpdateBannerDto) {
    const { imageUrl, linkUrl, status, sortOrder } = input;
    if (
      [imageUrl, linkUrl, status, sortOrder].every(
        (value) => value === undefined,
      )
    ) {
      throw new BadRequestException(
        'Provide at least one banner field to update.',
      );
    }
    try {
      const banner = await this.prisma.client.banners.update({
        where: { id },
        data: {
          image_url: imageUrl,
          link_url: linkUrl,
          status,
          sort_order: sortOrder,
          updated_at: new Date(),
        },
      });
      return toResponse(banner);
    } catch (error) {
      rethrowRecordNotFound(error, 'Banner');
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.banners.delete({
        where: { id },
        select: { id: true },
      });
    } catch (error) {
      rethrowRecordNotFound(error, 'Banner');
    }
  }
}
