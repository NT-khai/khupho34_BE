import { randomUUID } from 'node:crypto';
import { mkdir, open, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NotFoundException } from '@nestjs/common';

const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
type MediaExtension = '.png' | '.webp' | '.pdf';

export class LocalMediaStorage {
  private readonly directory: string;

  constructor(directory: string, private readonly extensions: readonly [MediaExtension, ...MediaExtension[]]) {
    this.directory = resolve(directory);
  }

  async save(bytes: Buffer, extension = this.extensions[0]): Promise<string> {
    await mkdir(this.directory, { recursive: true });
    const filename = randomUUID() + extension;
    const path = this.pathFor(filename);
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
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException('File not found.');
      throw error;
    }
  }

  private pathFor(filename: string): string {
    const extension = this.extensions.find((candidate) => filename.endsWith(candidate));
    if (!extension || !uuidPattern.test(filename.slice(0, -extension.length))) {
      throw new NotFoundException('File not found.');
    }
    return resolve(this.directory, filename);
  }
}
