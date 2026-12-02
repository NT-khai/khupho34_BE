import { Injectable, Logger, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { LocalMediaStorage } from '../common/local-media-storage.js';

export const resolutionFileRoute = 'uploads/resolutions';
export const maxResolutionBytes = 10 * 1024 * 1024;

@Injectable()
export class ResolutionStorage extends LocalMediaStorage {
  private readonly logger = new Logger(ResolutionStorage.name);

  constructor() {
    super(process.env.RESOLUTION_UPLOAD_DIR || resolutionFileRoute, ['.pdf']);
  }

  async withPdf<T>(file: { buffer: Buffer } | undefined, save: (url?: string) => Promise<T>): Promise<T> {
    if (!file) return save();
    const bytes = file.buffer;
    if (bytes.length > maxResolutionBytes) {
      throw new PayloadTooLargeException('Each PDF must be 10 MB or smaller.');
    }
    if (!/^%PDF-\d\.\d$/.test(bytes.toString('latin1', 0, 8)) ||
        !bytes.subarray(-1024).includes(Buffer.from('%%EOF'))) {
      throw new UnsupportedMediaTypeException('The selected file is not a PDF.');
    }
    const filename = await this.save(bytes);
    try {
      return await save('/' + resolutionFileRoute + '/' + filename);
    } catch (error) {
      await this.remove(filename).catch((failure: unknown) => this.logger.error(failure));
      throw error;
    }
  }
}
