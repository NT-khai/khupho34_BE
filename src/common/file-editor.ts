import {
  BadRequestException,
  ForbiddenException,
  UnsupportedMediaTypeException,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';

const validation = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });

export function editorFile(maxBytes: number, maxPayloadBytes = 16 * 1024) {
  return FileInterceptor('file', {
    limits: { fileSize: maxBytes + 1, fields: 1, fieldSize: maxPayloadBytes, files: 1 },
  });
}

export function readFileEditor(request: Request, payload: unknown, urlField: string) {
  if (!request.is('multipart/form-data')) throw new UnsupportedMediaTypeException('Expected multipart/form-data.');
  if (request.get('X-Requested-With') !== 'XMLHttpRequest') {
    throw new ForbiddenException('X-Requested-With: XMLHttpRequest is required.');
  }
  let value: unknown;
  try {
    if (typeof payload === 'string') value = JSON.parse(payload);
  } catch {
    throw new BadRequestException('payload must be a JSON object.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.hasOwn(value, urlField)) {
    throw new BadRequestException('Send the file separately from the JSON payload.');
  }
  return value as Record<string, unknown>;
}

export function validateFileEditor<T>(input: Record<string, unknown>, dto: new () => T): Promise<T> {
  return validation.transform(input, { type: 'body', metatype: dto });
}
