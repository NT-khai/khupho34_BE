import type { Request, Response } from 'express';
import { authConfig, type TokenType } from './auth.config.js';

const cookies = {
  access: { name: 'access_token', path: '/' },
  refresh: { name: 'refresh_token', path: '/auth/refresh' },
} as const;

export function clearAuthCookies(response: Response): void {
  for (const { name, path } of Object.values(cookies)) {
    response.clearCookie(name, {
      path,
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
    });
  }
}

export function setAuthCookie(
  response: Response,
  type: TokenType,
  token: string,
) {
  const { name, path } = cookies[type];
  response.cookie(name, token, {
    path,
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: authConfig[type].expiresIn * 1000,
  });
}

export function getAuthCookie(
  request: Pick<Request, 'headers'>,
  type: TokenType,
): string | null {
  const prefix = `${cookies[type].name}=`;
  const matches = request.headers.cookie
    ?.split(';')
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(prefix));
  if (matches?.length !== 1) {
    return null;
  }

  const token = matches[0].slice(prefix.length);
  // Express leaves the base64url characters of the signed JWT unescaped.
  return token.length <= 4096 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)
    ? token
    : null;
}
