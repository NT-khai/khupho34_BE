import { UnauthorizedException } from '@nestjs/common';
import { users_role } from '../generated/prisma/enums.js';
import type { TokenType } from './auth.config.js';

export interface AuthUser {
  id: string;
  role: users_role;
  full_name: string;
}

const validRoles = new Set<string>(Object.values(users_role));
const maximumUserId = 18_446_744_073_709_551_615n;

function isUserRole(value: unknown): value is users_role {
  return typeof value === 'string' && validRoles.has(value);
}

export function validateTokenPayload(
  payload: unknown,
  expectedType: TokenType,
): AuthUser {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('id' in payload) ||
    !('role' in payload) ||
    !('full_name' in payload) ||
    !('token_type' in payload) ||
    !('exp' in payload)
  ) {
    throw new UnauthorizedException();
  }

  const { id, role, full_name, token_type, exp } = payload;
  if (
    token_type !== expectedType ||
    typeof exp !== 'number' ||
    !Number.isSafeInteger(exp) ||
    typeof id !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(id) ||
    BigInt(id) > maximumUserId ||
    !isUserRole(role) ||
    typeof full_name !== 'string' ||
    Array.from(full_name).length > 100
  ) {
    throw new UnauthorizedException();
  }

  return { id, role, full_name };
}
