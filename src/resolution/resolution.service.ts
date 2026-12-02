import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { resolutions } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type {
  CreateResolutionDto,
  UpdateResolutionDto,
} from './resolution.dto.js';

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

  async list() {
    const resolutions = await this.prisma.client.resolutions.findMany({
      orderBy: [{ issued_at: 'desc' }, { id: 'desc' }],
    });
    return resolutions.map(toResponse);
  }

  async get(id: bigint) {
    const resolution = await this.prisma.client.resolutions.findUnique({
      where: { id },
    });
    if (!resolution) throw new NotFoundException('Resolution not found.');
    return toResponse(resolution);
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
