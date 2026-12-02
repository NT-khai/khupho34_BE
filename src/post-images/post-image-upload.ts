import {
  Logger,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { convertImageToWebp } from '../common/image.js';
import { PostImageStorage, postImageFileRoute } from './post-image.storage.js';

export const maxImageBytes = 2 * 1024 * 1024;
export const maxImagesPerUpload = 10;

export type PostImageUpload = { buffer: Buffer };

const logger = new Logger('PostImageUpload');

async function encodeImage(input: Buffer): Promise<Buffer> {
  if (input.length > maxImageBytes) {
    throw new PayloadTooLargeException('Each image must be 2 MB or smaller.');
  }
  let webp: Buffer;
  try {
    webp = await convertImageToWebp(input);
  } catch {
    throw new UnsupportedMediaTypeException(
      'The file is not a supported image.',
    );
  }
  if (webp.length > maxImageBytes) {
    throw new PayloadTooLargeException('The converted WebP exceeds 2 MB.');
  }
  return webp;
}

export async function withPostImageUploads<T>(
  storage: PostImageStorage,
  files: PostImageUpload[],
  save: (urls: string[]) => Promise<T>,
): Promise<T> {
  const names: string[] = [];
  try {
    for (const { buffer } of files) {
      names.push(await storage.save(await encodeImage(buffer)));
    }
    return await save(
      names.map((name) => '/' + postImageFileRoute + '/' + name),
    );
  } catch (error) {
    const removals = await Promise.allSettled(
      names.map((name) => storage.remove(name)),
    );
    for (const removal of removals) {
      if (removal.status === 'rejected') logger.error(removal.reason);
    }
    throw error;
  }
}
