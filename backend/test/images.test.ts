import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';

// The public bucket is faked: the tests run without MinIO.
const bucket = vi.hoisted(() => ({ objects: new Map<string, Buffer>(), puts: [] as string[], gets: 0 }));
vi.mock('../src/lib/s3', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/s3')>()),
  getPublicObject: vi.fn(async (key: string, maxBytes: number) => {
    bucket.gets++;
    const body = bucket.objects.get(key);
    if (!body || body.length > maxBytes) return null;
    return { body, contentType: 'application/octet-stream' };
  }),
  putPublicObject: vi.fn(async (key: string, body: Buffer) => {
    bucket.puts.push(key);
    bucket.objects.set(key, body);
  }),
}));

import { app } from '../src/app';
import { originalOfResized, resetImageQueue, resizedKey, warmPhoto, WARM_WIDTHS } from '../src/lib/resizedPhotos';

const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e.jpg';
let photo: Buffer;

beforeEach(async () => {
  bucket.objects.clear();
  bucket.puts = [];
  bucket.gets = 0;
  resetImageQueue();
  photo ??= await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#1F6656' } }).jpeg().toBuffer();
});

const binary = (r: request.Test) =>
  r.buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

describe('GET /api/images/:width/:key', () => {
  it('serves a smaller WebP of the photo and keeps the copy for next time', async () => {
    bucket.objects.set(KEY, photo);
    const res = await binary(request(app).get(`/api/images/640/${KEY}`));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/webp/);
    expect(res.headers['cache-control']).toMatch(/immutable/);
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(480);
    expect((res.body as Buffer).length).toBeLessThan(photo.length);
    expect(bucket.puts).toEqual([resizedKey(640, KEY)]);

    // Second time: straight from the stored copy, no resize, nothing stored again.
    const again = await binary(request(app).get(`/api/images/640/${KEY}`));
    expect(again.status).toBe(200);
    expect(Buffer.compare(again.body as Buffer, res.body as Buffer)).toBe(0);
    expect(bucket.puts).toHaveLength(1);
  });

  it('serves the imported spot photos too, and nothing else under a folder', async () => {
    const spot = 'spots/0fed84485e1b9cde98f7883282f27244.jpg';
    bucket.objects.set(spot, photo);
    const res = await binary(request(app).get(`/api/images/320/${spot}`));
    expect(res.status).toBe(200);
    expect((await sharp(res.body as Buffer).metadata()).width).toBe(320);
    expect(bucket.puts).toEqual([resizedKey(320, spot)]);
    expect(originalOfResized(resizedKey(320, spot))).toBe(spot);
    for (const bad of ['spots/x.jpg', 'videos/0fed84485e1b9cde98f7883282f27244.jpg', 'spots/..%2Fsecret.jpg']) {
      expect((await request(app).get(`/api/images/320/${bad}`)).status).toBe(404);
    }
  });

  it('makes the usual sizes ahead of time, so the first view is served from the stored copy', async () => {
    await warmPhoto(KEY, photo);
    expect(bucket.puts).toEqual(WARM_WIDTHS.map((w) => resizedKey(w, KEY)));
    // The original is not even in the bucket: only a stored copy can answer.
    expect((await request(app).get(`/api/images/640/${KEY}`)).status).toBe(200);
  });

  it('a photo that cannot be decoded never breaks the upload it came from', async () => {
    await expect(warmPhoto(KEY, Buffer.from('not a photo'))).resolves.toBeUndefined();
    expect(bucket.puts).toEqual([]);
  });

  it('never makes a photo bigger than it was', async () => {
    bucket.objects.set(KEY, await sharp({ create: { width: 300, height: 200, channels: 3, background: '#fff' } }).png().toBuffer());
    const res = await binary(request(app).get(`/api/images/1280/${KEY}`));
    expect(res.status).toBe(200);
    expect((await sharp(res.body as Buffer).metadata()).width).toBe(300);
  });

  it('serves anonymous requests with no app headers (image loaders send none)', async () => {
    bucket.objects.set(KEY, photo);
    const res = await request(app).get(`/api/images/320/${KEY}`).set('User-Agent', 'okhttp/4.12.0');
    expect(res.status).toBe(200);
  });

  it('refuses widths outside the list and keys not shaped like an upload', async () => {
    expect((await request(app).get(`/api/images/641/${KEY}`)).status).toBe(400);
    expect((await request(app).get(`/api/images/abc/${KEY}`)).status).toBe(400);
    expect((await request(app).get('/api/images/640/..%2Fsecret.jpg')).status).toBe(404);
    expect((await request(app).get('/api/images/640/main-1111.jpg')).status).toBe(404);
    expect((await request(app).get(`/api/images/640/${KEY.replace('.jpg', '.pdf')}`)).status).toBe(404);
    expect(bucket.gets).toBe(0);
  });

  it('answers 404 for a photo that is not in the bucket', async () => {
    const res = await request(app).get(`/api/images/640/${KEY}`);
    expect(res.status).toBe(404);
    expect(bucket.puts).toEqual([]);
  });

  it('redirects to the original when the photo cannot be decoded here', async () => {
    const heic = KEY.replace('.jpg', '.heic');
    bucket.objects.set(heic, Buffer.from('not really an image'));
    const res = await request(app).get(`/api/images/640/${heic}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(new RegExp(`/${heic.replace('.', '\\.')}$`));
    expect(bucket.puts).toEqual([]);
  });

  it('shares one resize between requests for the same new size', async () => {
    bucket.objects.set(KEY, photo);
    const [a, b] = await Promise.all([
      request(app).get(`/api/images/480/${KEY}`),
      request(app).get(`/api/images/480/${KEY}`),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(bucket.puts).toEqual([resizedKey(480, KEY)]);
  });
});

describe('originalOfResized', () => {
  it('names the original of a resized copy and nothing else', () => {
    expect(originalOfResized(resizedKey(640, KEY))).toBe(KEY);
    expect(originalOfResized(KEY)).toBeNull();
  });
});
