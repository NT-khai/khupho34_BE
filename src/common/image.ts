import sharp from 'sharp';

export async function convertImageToWebp(input: Buffer): Promise<Buffer> {
  const image = sharp(input, { animated: true, limitInputPixels: 40_000_000 });
  const { format } = await image.metadata();

  return image
    .autoOrient()
    .webp(format === 'png' ? { lossless: true, exact: true } : { quality: 80 })
    .toBuffer();
}
