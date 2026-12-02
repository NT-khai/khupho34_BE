import {
  BadRequestException,
  UnsupportedMediaTypeException,
  type PipeTransform,
} from '@nestjs/common';
import type { Request } from 'express';

export function requireJson(request: Request): void {
  if (!request.is('application/json')) {
    throw new UnsupportedMediaTypeException('Expected application/json.');
  }
}

export function parseUnsignedBigIntId(
  value: string,
  resourceName: string,
): bigint {
  if (
    !/^[1-9]\d{0,19}$/.test(value) ||
    BigInt(value) > 18_446_744_073_709_551_615n
  ) {
    throw new BadRequestException('Invalid ' + resourceName + ' ID.');
  }
  return BigInt(value);
}

export class UnsignedBigIntIdPipe implements PipeTransform<string, bigint> {
  constructor(private readonly resourceName: string) {}

  transform(value: string): bigint {
    return parseUnsignedBigIntId(value, this.resourceName);
  }
}
