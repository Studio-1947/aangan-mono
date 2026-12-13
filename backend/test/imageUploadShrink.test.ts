import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { MAX_STORED_SIDE, shrinkLargePhoto } from '../src/lib/imageUpload';

const make = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#007C85' } });

describe('shrinkLargePhoto', () => {
  it('brings a camera-sized JPEG down to the stored maximum, still a JPEG', async () => {
    const big = await make(4032, 3024).jpeg({ quality: 95 }).toBuffer();
    const out = await shrinkLargePhoto(big, 'image/jpeg');
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(MAX_STORED_SIDE);
    expect(meta.height).toBe(1920);
  });

  it('keeps PNG and WebP in their own format, portrait sides included', async () => {
    const png = await shrinkLargePhoto(await make(1500, 3000).png().toBuffer(), 'image/png');
    expect(await sharp(png).metadata()).toMatchObject({ format: 'png', height: MAX_STORED_SIDE, width: 1280 });
    const webp = await shrinkLargePhoto(await make(3000, 1000).webp().toBuffer(), 'image/webp');
    expect(await sharp(webp).metadata()).toMatchObject({ format: 'webp', width: MAX_STORED_SIDE });
  });

  it('stores small photos, GIFs and HEIC byte for byte', async () => {
    const small = await make(1200, 900).jpeg().toBuffer();
    expect(await shrinkLargePhoto(small, 'image/jpeg')).toBe(small);
    const gif = await make(4000, 3000).gif().toBuffer();
    expect(await shrinkLargePhoto(gif, 'image/gif')).toBe(gif);
    const heic = Buffer.from('....ftypheic-not-decodable-here');
    expect(await shrinkLargePhoto(heic, 'image/heic')).toBe(heic);
  });

  it('stores the upload unchanged when it cannot be decoded', async () => {
    const broken = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    expect(await shrinkLargePhoto(broken, 'image/jpeg')).toBe(broken);
  });
});
