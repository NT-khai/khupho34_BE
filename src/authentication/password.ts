import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { compare } from 'bcryptjs';

const options = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const hashLength = 64;
const dummySalt = Buffer.alloc(16);
const dummyHash = Buffer.alloc(hashLength);

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, hashLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt);
  return `scrypt:v1:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
): Promise<boolean> {
  if (storedHash && /^\$2[aby]\$/.test(storedHash)) {
    return (
      Buffer.byteLength(password) <= 72 &&
      (await compare(password, storedHash).catch(() => false))
    );
  }

  const parts = storedHash?.match(/^scrypt:v1:([0-9a-f]{32}):([0-9a-f]{128})$/);
  const salt = parts ? Buffer.from(parts[1], 'hex') : dummySalt;
  const expected = parts ? Buffer.from(parts[2], 'hex') : dummyHash;
  const actual = await deriveKey(password, salt);
  return timingSafeEqual(actual, expected) && Boolean(parts);
}
