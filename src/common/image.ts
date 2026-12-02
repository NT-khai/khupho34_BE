import sharp from 'sharp';

export type ImageExtension = '.png' | '.webp';

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function storedImageContentType(bytes: Uint8Array): 'image/png' | 'image/webp' {
  return pngSignature.every((byte, index) => bytes[index] === byte)
    ? 'image/png'
    : 'image/webp';
}

export async function prepareImage(
  input: Buffer,
): Promise<{ bytes: Buffer; extension: ImageExtension }> {
  const image = sharp(input, { animated: true, limitInputPixels: 40_000_000 });
  const { format } = await image.metadata();

  if (format === 'png') {
    // Decode the PNG to validate its image data before storing the original bytes.
    await image.stats();
    return { bytes: input, extension: '.png' };
  }

  const bytes = await image.autoOrient().webp({ quality: 80 }).toBuffer();
  return { bytes, extension: '.webp' };
}
