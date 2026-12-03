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
