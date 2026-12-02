import 'dotenv/config';

export const jwtIssuer = 'khupho-api';
export const jwtAudience = 'khupho';
export const jwtAlgorithm = 'HS256';
export const jwtLifetimeSeconds = 15 * 60;

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }
  return secret;
}
