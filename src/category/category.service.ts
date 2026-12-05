import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import { Prisma, type categories } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicPostCache } from '../news/public-post-cache.js';
import type { CreateCategoryDto, UpdateCategoryDto } from './category.dto.js';

function generateCategorySlug(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return slug || 'category-' + randomUUID();
}

function toResponse(category: categories) {
  return {
    id: category.id.toString(),
    name: category.name,
    slug: category.slug,
    logoUrl: category.logo_url,
    createdAt: category.created_at,
    updatedAt: category.updated_at,
  };
}

function rethrowCategoryError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002':
        throw new ConflictException('Category name or slug is already in use.');
      case 'P2003':
        throw new ConflictException(
          'This category is referenced by other records.',
        );
      case 'P2025':
        throw new NotFoundException('Category not found.');
    }
  }
  throw error;
}

@Injectable()
export class CategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postCache: PublicPostCache,
  ) {}

  async create(input: CreateCategoryDto) {
    try {
      const category = await this.prisma.client.categories.create({
        data: {
          name: input.name,
          slug: input.slug ?? generateCategorySlug(input.name),
          logo_url: input.logoUrl ?? '/logo.webp',
        },
      });
      return toResponse(category);
    } catch (error) {
      rethrowCategoryError(error);
    }
  }

  async list(rawPage?: string) {
    if (rawPage === undefined) {
      const categories = await this.prisma.client.categories.findMany({
        orderBy: { id: 'asc' },
      });
      return categories.map(toResponse);
    }

    const total = await this.prisma.client.categories.count();
    const { page, pageSize, totalPages, skip, take } = computePagination(
      rawPage,
      total,
      5,
    );
    const categories = await this.prisma.client.categories.findMany({
      orderBy: { id: 'asc' },
      skip,
      take,
    });
    return {
      items: categories.map(toResponse),
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async get(id: bigint) {
    const category = await this.prisma.client.categories.findUnique({
      where: { id },
    });
    if (!category) throw new NotFoundException('Category not found.');
    return toResponse(category);
  }

  async update(id: bigint, input: UpdateCategoryDto) {
    const { name, slug, logoUrl } = input;
    if (name === undefined && slug === undefined && logoUrl === undefined) {
      throw new BadRequestException(
        'Provide at least one category field to update.',
      );
    }

    try {
      const category = await this.prisma.client.categories.update({
        where: { id },
        data: { name, slug, logo_url: logoUrl, updated_at: new Date() },
      });
      await this.postCache.invalidate();
      return toResponse(category);
    } catch (error) {
      rethrowCategoryError(error);
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.categories.delete({
        where: { id },
        select: { id: true },
      });
      await this.postCache.invalidate();
    } catch (error) {
      rethrowCategoryError(error);
    }
  }
}
