import { randomUUID } from 'node:crypto';
import { mkdir, open, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { NotFoundException } from '@nestjs/common';
import { getStorageConfig } from '../environment.js';

const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const contentTypes = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
} as const;
type MediaExtension = keyof typeof contentTypes;

export class MediaStorage {
  private readonly directory: string;
  private readonly r2?: { client: S3Client; bucket: string };

  constructor(
    directory: string,
    private readonly objectPrefix: string,
    private readonly extensions: readonly [MediaExtension, ...MediaExtension[]],
  ) {
    this.directory = resolve(directory);
    const config = getStorageConfig();
    if (config.driver === 'r2') {
      this.r2 = {
        bucket: config.bucket,
        client: new S3Client({
          region: 'auto',
          endpoint: config.endpoint,
          credentials: config.credentials,
          forcePathStyle: true,
          requestChecksumCalculation: 'WHEN_REQUIRED',
        }),
      };
    }
  }

  onModuleDestroy(): void {
    this.r2?.client.destroy();
  }

  async save(bytes: Buffer, extension = this.extensions[0]): Promise<string> {
    const filename = this.validFilename(randomUUID() + extension);
    if (this.r2) {
      await this.r2.client.send(
        new PutObjectCommand({
          ...this.objectLocation(this.r2.bucket, filename),
          Body: bytes,
          ContentType: contentTypes[extension],
          IfNoneMatch: '*',
        }),
      );
      return filename;
    }

    await mkdir(this.directory, { recursive: true });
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
    this.validFilename(filename);
    if (this.r2) {
      await this.r2.client.send(
        new DeleteObjectCommand(this.objectLocation(this.r2.bucket, filename)),
      );
      return;
    }
    await unlink(resolve(this.directory, filename));
  }

  async stream(filename: string): Promise<Readable> {
    this.validFilename(filename);
    if (this.r2) {
      try {
        const { Body } = await this.r2.client.send(
          new GetObjectCommand(this.objectLocation(this.r2.bucket, filename)),
        );
        if (!(Body instanceof Readable))
          throw new Error('R2 returned no readable file stream.');
        return Body;
      } catch (error) {
        if (error instanceof Error && error.name === 'NoSuchKey')
          throw new NotFoundException('File not found.');
        throw error;
      }
    }

    try {
      const file = await open(resolve(this.directory, filename), 'r');
      return file.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('File not found.');
      throw error;
    }
  }

  private objectLocation(bucket: string, filename: string) {
    return { Bucket: bucket, Key: `${this.objectPrefix}/${filename}` };
  }

  private validFilename(filename: string): string {
    const extension = this.extensions.find((candidate) =>
      filename.endsWith(candidate),
    );
    if (!extension || !uuidPattern.test(filename.slice(0, -extension.length))) {
      throw new NotFoundException('File not found.');
    }
    return filename;
  }
}
