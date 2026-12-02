import { randomUUID } from 'node:crypto';
import { mkdir, open, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Injectable, NotFoundException } from '@nestjs/common';

export const postImageFileRoute = 'uploads/post-images';
const filenamePattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;

@Injectable()
export class PostImageStorage {
  private readonly directory = resolve(
    process.env.POST_IMAGE_UPLOAD_DIR || postImageFileRoute,
  );

  async save(bytes: Buffer): Promise<string> {
    await mkdir(this.directory, { recursive: true });
    const filename = randomUUID() + '.webp';
    const path = resolve(this.directory, filename);
    const file = await open(path, 'wx');
    try {
      try {
        await writeFile(file, bytes);
      } finally {
        await file.close();
      }
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
    return filename;
  }

  async remove(filename: string): Promise<void> {
    await unlink(this.pathFor(filename));
  }

  async stream(filename: string) {
    try {
      const file = await open(this.pathFor(filename), 'r');
      return file.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Image file not found.');
      }
      throw error;
    }
  }

  private pathFor(filename: string): string {
    if (!filenamePattern.test(filename)) {
      throw new NotFoundException('Image file not found.');
    }
    return resolve(this.directory, filename);
  }
}
