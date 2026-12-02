import sharp from 'sharp';
import { convertImageToWebp } from './image.js';

const pixels = Buffer.from([10, 50, 150, 255, 200, 100, 50, 80]);
const raw = { width: 2, height: 1, channels: 4 } as const;

describe('convertImageToWebp', () => {
  it('converts PNG losslessly, preserving the alpha channel', async () => {
    const png = await sharp(pixels, { raw }).png().toBuffer();
    const webp = await convertImageToWebp(png);

    expect((await sharp(webp).metadata()).format).toBe('webp');
    expect(webp.includes(Buffer.from('VP8L'))).toBe(true);
    expect(await sharp(webp).raw().toBuffer()).toEqual(pixels);
  });

  it('uses lossy encoding for JPEG', async () => {
    const jpeg = await sharp(pixels, { raw }).jpeg().toBuffer();
    const webp = await convertImageToWebp(jpeg);

    expect((await sharp(webp).metadata()).format).toBe('webp');
    expect(webp.toString('ascii', 12, 16)).toBe('VP8 ');
  });

  it('converts GIF and rejects invalid image data', async () => {
    const gif = await sharp(pixels, { raw }).gif().toBuffer();
    const webp = await convertImageToWebp(gif);

    expect((await sharp(webp).metadata()).format).toBe('webp');
    await expect(
      convertImageToWebp(Buffer.from('not an image')),
    ).rejects.toThrow();
  });
});
