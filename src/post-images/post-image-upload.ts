import {
  Logger,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { prepareImage } from '../common/image.js';
import { PostImageStorage, postImageFileRoute } from './post-image.storage.js';

export const maxImageBytes = 2 * 1024 * 1024;
export const maxImagesPerUpload = 10;

export type PostImageUpload = { buffer: Buffer };

const logger = new Logger('PostImageUpload');

async function preparePostImage(input: Buffer) {
  if (input.length > maxImageBytes) {
    throw new PayloadTooLargeException('Each image must be 2 MB or smaller.');
  }
  let image: Awaited<ReturnType<typeof prepareImage>>;
  try {
    image = await prepareImage(input);
  } catch {
    throw new UnsupportedMediaTypeException(
      'The file is not a supported image.',
    );
  }
  if (image.bytes.length > maxImageBytes) {
    throw new PayloadTooLargeException('The converted WebP exceeds 2 MB.');
  }
  return image;
}

export async function withPostImageUploads<T>(
  storage: PostImageStorage,
  files: PostImageUpload[],
  save: (urls: string[]) => Promise<T>,
): Promise<T> {
  const names: string[] = [];
  try {
    for (const { buffer } of files) {
      const { bytes, extension } = await preparePostImage(buffer);
      names.push(await storage.save(bytes, extension));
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
