import sharp from 'sharp';
import { prepareImage } from './image.js';

const pixels = Buffer.from([10, 50, 150, 255, 200, 100, 50, 80]);
const raw = { width: 2, height: 1, channels: 4 } as const;

describe('prepareImage', () => {
  it('preserves the original PNG bytes', async () => {
    const png = await sharp(pixels, { raw }).png().toBuffer();

    expect(await prepareImage(png)).toEqual({ bytes: png, extension: '.png' });
    const truncated = png.subarray(0, png.indexOf('IDAT') + 4);
    await expect(prepareImage(truncated)).rejects.toThrow();
  });

  it('uses lossy encoding for JPEG', async () => {
    const jpeg = await sharp(pixels, { raw }).jpeg().toBuffer();
    const { bytes: webp, extension } = await prepareImage(jpeg);

    expect(extension).toBe('.webp');
    expect((await sharp(webp).metadata()).format).toBe('webp');
    expect(webp.toString('ascii', 12, 16)).toBe('VP8 ');
  });

  it('converts GIF and rejects invalid image data', async () => {
    const gif = await sharp(pixels, { raw }).gif().toBuffer();
    const { bytes: webp } = await prepareImage(gif);

    expect((await sharp(webp).metadata()).format).toBe('webp');
    await expect(
      prepareImage(Buffer.from('not an image')),
    ).rejects.toThrow();
  });
});
