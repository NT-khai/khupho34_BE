import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import type { resolutions } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type {
  CreateResolutionDto,
  UpdateResolutionDto,
} from './resolution.dto.js';
import { resolutionFileRoute } from './resolution-storage.js';

function toResponse(resolution: resolutions) {
  return {
    id: resolution.id.toString(),
    title: resolution.title,
    pdfUrl: resolution.pdf_url,
    likesCount: resolution.likes_count,
    issuedAt: resolution.issued_at,
    createdAt: resolution.created_at,
    updatedAt: resolution.updated_at,
  };
}

function parseIssuedAt(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;
  const timestamp = Date.parse(value);
  if (!(timestamp >= 1_000 && timestamp <= 2_147_483_647_000)) {
    throw new BadRequestException(
      'issuedAt is outside the supported database timestamp range.',
    );
  }
  return new Date(timestamp);
}

@Injectable()
export class ResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateResolutionDto) {
    const resolution = await this.prisma.client.resolutions.create({
      data: {
        title: input.title,
        pdf_url: input.pdfUrl,
        issued_at: parseIssuedAt(input.issuedAt),
      },
    });
    return toResponse(resolution);
  }

  async list(rawPage?: string) {
    if (rawPage === undefined) {
      const resolutions = await this.prisma.client.resolutions.findMany({
        orderBy: [{ issued_at: 'desc' }, { id: 'desc' }],
      });
      return resolutions.map(toResponse);
    }

    const total = await this.prisma.client.resolutions.count();
    const { page, pageSize, totalPages, skip, take } = computePagination(
      rawPage,
      total,
      5,
    );
    const resolutions = await this.prisma.client.resolutions.findMany({
      orderBy: [{ issued_at: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });
    return {
      items: resolutions.map(toResponse),
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async get(id: bigint) {
    const resolution = await this.prisma.client.resolutions.findUnique({
      where: { id },
    });
    if (!resolution) throw new NotFoundException('Resolution not found.');
    return toResponse(resolution);
  }

  async assertPublicPdf(filename: string) {
    const pdfUrl = '/' + resolutionFileRoute + '/' + filename;
    const found = await this.prisma.client.resolutions.findFirst({
      where: { pdf_url: pdfUrl },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Resolution file not found.');
  }

  async like(id: bigint) {
    return this.prisma.client.$transaction(async (transaction) => {
      const existing = await transaction.resolutions.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Resolution not found.');
      const updated = await transaction.resolutions.update({
        where: { id },
        data: { likes_count: { increment: 1 } },
        select: { id: true, likes_count: true },
      });
      return { id: updated.id.toString(), likesCount: updated.likes_count };
    });
  }

  async unlike(id: bigint) {
    return this.prisma.client.$transaction(async (transaction) => {
      const existing = await transaction.resolutions.findUnique({
        where: { id },
        select: { id: true, likes_count: true },
      });
      if (!existing) throw new NotFoundException('Resolution not found.');
      if (existing.likes_count === 0) {
        return { id: existing.id.toString(), likesCount: 0 };
      }
      const updated = await transaction.resolutions.update({
        where: { id },
        data: { likes_count: { decrement: 1 } },
        select: { id: true, likes_count: true },
      });
      return { id: updated.id.toString(), likesCount: updated.likes_count };
    });
  }

  async update(id: bigint, input: UpdateResolutionDto) {
    const { title, pdfUrl, issuedAt } = input;
    if ([title, pdfUrl, issuedAt].every((value) => value === undefined)) {
      throw new BadRequestException(
        'Provide at least one resolution field to update.',
      );
    }
    try {
      const resolution = await this.prisma.client.resolutions.update({
        where: { id },
        data: {
          title,
          pdf_url: pdfUrl,
          issued_at: parseIssuedAt(issuedAt),
          updated_at: new Date(),
        },
      });
      return toResponse(resolution);
    } catch (error) {
      rethrowRecordNotFound(error, 'Resolution');
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.resolutions.delete({
        where: { id },
        select: { id: true },
      });
    } catch (error) {
      rethrowRecordNotFound(error, 'Resolution');
    }
  }
}
