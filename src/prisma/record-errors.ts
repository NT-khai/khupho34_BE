import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

export function rethrowRecordNotFound(error: unknown, resource: string): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  ) {
    throw new NotFoundException(resource + ' not found.');
  }
  throw error;
}
