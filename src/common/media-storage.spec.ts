import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostImageStorage } from '../post-images/post-image.storage.js';
import { ResolutionStorage } from '../resolution/resolution-storage.js';

describe('R2 media storage', () => {
  beforeEach(() => {
    vi.stubEnv('STORAGE_DRIVER', 'r2');
    vi.stubEnv('R2_ENDPOINT', 'https://account.r2.cloudflarestorage.com');
    vi.stubEnv('R2_BUCKET', 'khupho-dev');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'test-access-key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret-key');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('writes and streams post images under the same object key', async () => {
    const bytes = Buffer.from('image bytes');
    const send = vi
      .spyOn(S3Client.prototype, 'send')
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ Body: Readable.from([bytes]) });
    const storage = new PostImageStorage();

    const filename = await storage.save(bytes, '.png');
    expect(filename).toMatch(/^[\da-f-]{36}\.png$/);
    const put = send.mock.calls[0][0];
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toEqual({
      Bucket: 'khupho-dev',
      Key: `post-images/${filename}`,
      Body: bytes,
      ContentType: 'image/png',
      IfNoneMatch: '*',
    });

    expect(await buffer(await storage.stream(filename))).toEqual(bytes);
    const get = send.mock.calls[1][0];
    expect(get).toBeInstanceOf(GetObjectCommand);
    expect(get.input).toEqual({
      Bucket: 'khupho-dev',
      Key: `post-images/${filename}`,
    });
  });

  it('removes a staged PDF if saving its record fails', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({});
    const storage = new ResolutionStorage();
    const pdf = Buffer.from('%PDF-1.7\n%%EOF');

    await expect(
      storage.withPdf({ buffer: pdf }, (url) => {
        expect(url).toMatch(/^\/uploads\/resolutions\/.*\.pdf$/);
        return Promise.reject(new Error('Database failure'));
      }),
    ).rejects.toThrow('Database failure');

    const put = send.mock.calls[0][0];
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toMatchObject({
      ContentType: 'application/pdf',
      Body: pdf,
    });
    const remove = send.mock.calls[1][0];
    expect(remove).toBeInstanceOf(DeleteObjectCommand);
    expect(remove.input).toEqual({
      Bucket: 'khupho-dev',
      Key: (put as PutObjectCommand).input.Key,
    });
  });

  it('rejects invalid filenames and maps a missing R2 object to a 404', async () => {
    const missingKey = Object.assign(new Error('Missing key'), {
      name: 'NoSuchKey',
    });
    const send = vi
      .spyOn(S3Client.prototype, 'send')
      .mockRejectedValue(missingKey);
    const storage = new PostImageStorage();

    await expect(storage.stream('../test.png')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(send).not.toHaveBeenCalled();
    await expect(
      storage.stream('00000000-0000-4000-8000-000000000000.png'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(send).toHaveBeenCalledOnce();
  });

  it('reports missing storage settings and rejects public R2 URLs', () => {
    vi.stubEnv('R2_SECRET_ACCESS_KEY', '');
    expect(() => new PostImageStorage()).toThrow(
      'R2_SECRET_ACCESS_KEY is required',
    );
    vi.stubEnv('R2_ENDPOINT', 'https://public.r2.dev');
    expect(() => new PostImageStorage()).toThrow(
      'R2_ENDPOINT must be the HTTPS S3 API origin',
    );
    vi.stubEnv('STORAGE_DRIVER', undefined);
    expect(() => new PostImageStorage()).toThrow('STORAGE_DRIVER must be set');
  });
});
