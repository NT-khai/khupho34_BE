import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsString,
  Length,
  registerDecorator,
  ValidateIf,
} from 'class-validator';

export const maxUnsignedInt = 4_294_967_295;

export function WhenProvided(): PropertyDecorator {
  return ValidateIf((_, value) => value !== undefined);
}

export function TrimmedText(maxLength: number): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(1, maxLength),
  );
}

function isWebResourceUrl(value: unknown): boolean {
  if (typeof value !== 'string' || /[\s\\\p{Cc}]/u.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function WebResourceUrl(): PropertyDecorator {
  return (target, property) => {
    TrimmedText(500)(target, property);
    registerDecorator({
      name: 'webResourceUrl',
      target: target.constructor,
      propertyName: String(property),
      options: {
        message: '$property must be an HTTP(S) URL or a root-relative path',
      },
      validator: { validate: isWebResourceUrl },
    });
  };
}
