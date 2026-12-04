import 'dotenv/config';

export function getFrontendOrigins(): string[] {
  const value = process.env.FRONTEND_ORIGINS?.trim();
  if (!value) {
    throw new Error('FRONTEND_ORIGINS is required. Set it in .env or in the hosting environment.');
  }

  const origins = value.split(',').map((entry) => {
    const url = URL.parse(entry.trim());
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash
    ) {
      throw new Error('FRONTEND_ORIGINS must contain comma-separated HTTP(S) origins without paths, credentials, queries, or fragments.');
    }
    return url.origin;
  });
  return [...new Set(origins)];
}

export function getPort(): number {
  const value = process.env.PORT?.trim();
  const port = Number(value);
  if (!value || !/^\d+$/.test(value) || port < 1 || port > 65_535) {
    throw new Error('PORT is required and must be an integer from 1 to 65535.');
  }
  return port;
}

type R2Variable = 'R2_ENDPOINT' | 'R2_BUCKET' | 'R2_ACCESS_KEY_ID' | 'R2_SECRET_ACCESS_KEY';

function requireR2Variable(name: R2Variable): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required when STORAGE_DRIVER=r2.`);
  return value;
}

export function getStorageConfig() {
  const driver = process.env.STORAGE_DRIVER?.trim();
  if (driver === 'local') return { driver } as const;
  if (driver !== 'r2') throw new Error('STORAGE_DRIVER must be set to local or r2.');

  const endpoint = URL.parse(requireR2Variable('R2_ENDPOINT'));
  if (
    !endpoint || endpoint.protocol !== 'https:' ||
    !endpoint.hostname.endsWith('.r2.cloudflarestorage.com') ||
    endpoint.username || endpoint.password || endpoint.port ||
    endpoint.pathname !== '/' || endpoint.search || endpoint.hash
  ) {
    throw new Error('R2_ENDPOINT must be the HTTPS S3 API origin from the Cloudflare R2 dashboard.');
  }

  return {
    driver,
    endpoint: endpoint.origin,
    bucket: requireR2Variable('R2_BUCKET'),
    credentials: {
      accessKeyId: requireR2Variable('R2_ACCESS_KEY_ID'),
      secretAccessKey: requireR2Variable('R2_SECRET_ACCESS_KEY'),
    },
  } as const;
}
