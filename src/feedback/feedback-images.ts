import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { prepareImage } from '../common/image.js';

export const feedbackImageSizeLimit = 2 * 1024 * 1024;
export const maxFeedbackImages = 10;

export async function encodeFeedbackImage(
  input: Buffer,
): Promise<Buffer<ArrayBuffer>> {
  if (input.length >= feedbackImageSizeLimit) {
    throw new PayloadTooLargeException('Each image must be smaller than 2 MB.');
  }
  let output: Buffer<ArrayBufferLike>;
  try {
    ({ bytes: output } = await prepareImage(input));
  } catch {
    throw new UnsupportedMediaTypeException(
      'The upload is not a supported image.',
    );
  }
  if (output.length >= feedbackImageSizeLimit) {
    throw new PayloadTooLargeException(
      'The converted WebP must be smaller than 2 MB.',
    );
  }
  return Buffer.from(output);
}
