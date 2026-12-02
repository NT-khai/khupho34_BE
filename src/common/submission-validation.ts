import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { isPhoneNumber } from 'class-validator';

const nameWord = String.raw`(?:\p{L}\p{M}*)+`;
const namePattern = new RegExp(
  String.raw`^${nameWord}(?:[ '’-]${nameWord})*$`,
  'u',
);

export function normalizeSenderName(value: string): string {
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const letters = name.toLowerCase().replace(/[ '’-]/gu, '');
  if (!namePattern.test(name) || /^(\p{L}\p{M}*)\1{3,}$/u.test(letters)) {
    throw new BadRequestException('Provide a valid full name.');
  }
  return name;
}

export function parseSenderPhone(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/gu, '');
  const phone = compact.startsWith('0') ? '+84' + compact.slice(1) : compact;
  return /^\+84[1-9][0-9]*$/.test(phone) && isPhoneNumber(phone, 'VN')
    ? phone
    : null;
}

export function normalizeSenderPhone(value: string): string {
  const phone = parseSenderPhone(value);
  if (!phone) {
    throw new BadRequestException('Provide a valid Vietnamese phone number.');
  }
  return phone;
}

const minuteMs = 60_000;
export const duplicateSubmissionWindowMs = 10 * minuteMs;

export function comparisonText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function senderPhoneVariants(phone: string): string[] {
  return [phone, '0' + phone.slice(3)];
}

export function enforceSubmissionLimits<T extends { created_at: Date }>(
  recent: T[],
  isDuplicate: (submission: T) => boolean,
  now: number,
  resource: 'comment' | 'feedback',
  isNew: boolean,
): void {
  if (recent.some(isDuplicate)) {
    throw new ConflictException(
      'This phone number already posted the same ' + resource + ' recently.',
    );
  }
  if (
    isNew &&
    recent.filter(
      (submission) => submission.created_at.getTime() >= now - minuteMs,
    ).length >= 3
  ) {
    throw new HttpException(
      'Too many submissions from this phone number.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
