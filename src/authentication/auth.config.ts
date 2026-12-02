import 'dotenv/config';

export const authConfig = {
  access: {
    secretVariable: 'JWT_ACCESS_SECRET',
    expiresIn: 15 * 60,
  },
  refresh: {
    secretVariable: 'JWT_REFRESH_SECRET',
    expiresIn: 7 * 24 * 60 * 60,
  },
} as const;

export type TokenType = keyof typeof authConfig;

export function getTokenSecret(type: TokenType): string {
  const { secretVariable } = authConfig[type];
  const secret = process.env[secretVariable];

  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error(`${secretVariable} must contain at least 32 bytes.`);
  }

  return secret;
}
