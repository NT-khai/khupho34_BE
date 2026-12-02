import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import { hashPassword } from '../authentication/password.js';
import { Prisma, users_role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateUserDto, UpdateUserDto } from './user.dto.js';

const userSelect = {
  id: true,
  full_name: true,
  email: true,
  role: true,
  created_at: true,
  updated_at: true,
} as const satisfies Prisma.usersSelect;

function toResponse(
  user: Prisma.usersGetPayload<{ select: typeof userSelect }>,
) {
  return {
    id: user.id.toString(),
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

function rethrowUserError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002':
        throw new ConflictException('Email is already in use.');
      case 'P2003':
        throw new ConflictException(
          'This user is referenced by other records.',
        );
      case 'P2025':
        throw new NotFoundException('User not found.');
    }
  }
  throw error;
}

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateUserDto) {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.prisma.client.users.create({
        data: {
          full_name: input.fullName,
          email: input.email,
          password_hash: passwordHash,
          role: input.role ?? users_role.USER,
        },
        select: userSelect,
      });
      return toResponse(user);
    } catch (error) {
      rethrowUserError(error);
    }
  }

  async list(rawPage?: string) {
    if (rawPage === undefined) {
      const users = await this.prisma.client.users.findMany({
        orderBy: { id: 'asc' },
        select: userSelect,
      });
      return users.map(toResponse);
    }

    const total = await this.prisma.client.users.count();
    const { page, pageSize, totalPages, skip, take } = computePagination(
      rawPage,
      total,
      10,
    );
    const users = await this.prisma.client.users.findMany({
      orderBy: { id: 'asc' },
      select: userSelect,
      skip,
      take,
    });
    return {
      items: users.map(toResponse),
      page,
      pageSize,
      total,
      totalPages,
    };
  }

  async get(id: bigint) {
    const user = await this.prisma.client.users.findUnique({
      where: { id },
      select: userSelect,
    });
    if (!user) throw new NotFoundException('User not found.');
    return toResponse(user);
  }

  async update(id: bigint, input: UpdateUserDto) {
    const { fullName, email, role, password } = input;
    if (
      [fullName, email, role, password].every((value) => value === undefined)
    ) {
      throw new BadRequestException(
        'Provide at least one user field to update.',
      );
    }
    const passwordHash =
      password === undefined ? undefined : await hashPassword(password);
    try {
      const user = await this.prisma.client.users.update({
        where: { id },
        data: {
          full_name: fullName,
          email,
          role,
          password_hash: passwordHash,
          updated_at: new Date(),
        },
        select: userSelect,
      });
      return toResponse(user);
    } catch (error) {
      rethrowUserError(error);
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.users.delete({
        where: { id },
        select: { id: true },
      });
    } catch (error) {
      rethrowUserError(error);
    }
  }
}
