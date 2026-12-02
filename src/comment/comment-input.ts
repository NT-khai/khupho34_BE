import { BadRequestException } from '@nestjs/common';
import { isPhoneNumber } from 'class-validator';

const nameWord = String.raw`(?:\p{L}\p{M}*)+`;
const namePattern = new RegExp(
  String.raw`^${nameWord}(?:[ '’-]${nameWord})*$`,
  'u',
);

export function normalizeCommentName(value: string): string {
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const letters = name.toLowerCase().replace(/[ '’-]/gu, '');
  if (!namePattern.test(name) || /^(\p{L}\p{M}*)\1{3,}$/u.test(letters)) {
    throw new BadRequestException('Provide a valid full name.');
  }
  return name;
}

export function parseCommentPhone(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/gu, '');
  const phone = compact.startsWith('0') ? '+84' + compact.slice(1) : compact;
  return /^\+84[1-9][0-9]*$/.test(phone) && isPhoneNumber(phone, 'VN')
    ? phone
    : null;
}

export function normalizeCommentPhone(value: string): string {
  const phone = parseCommentPhone(value);
  if (!phone) {
    throw new BadRequestException('Provide a valid Vietnamese phone number.');
  }
  return phone;
}
