import { Router, Request, Response } from 'express';
import sharp from 'sharp';
import { rateLimiter } from '../middleware/rateLimiter';
import { getPublicObject, putPublicObject } from '../lib/s3';
import { MINIO_BUCKET, MINIO_PUBLIC_URL, log } from '../config';

const router = Router();

/**
 * GET /api/images/:width/:key
 *
 * A listing photo from the public bucket, scaled down to `width` pixels wide and served as WebP.
 *
 * Why: the bucket holds the photos exactly as hosts uploaded them, mostly 4032x3024 phone-camera
 * JPEGs of 3+ MB. A listing card paints them in a box ~170 points wide. On a phone every one
 * decodes to a ~49 MB bitmap, so a screen of cards ran budget Androids out of image memory and
 * photos stayed blank; each also cost 3 MB of mobile data. A 640-wide WebP of the same photo is
 * ~40-80 KB.
 *
 * Each size of each photo is made once: the result is stored next to the originals under
 * `resized/w<width>/<key>.webp` and served from there afterwards (and both are cached for a year,
 * since keys are never reused). The originals are never changed.
 *
 * Deliberately narrow: only the public bucket, only keys shaped like the ones uploads create
 * (`<uuid>.<ext>`, lib/imageUpload.ts), only a few widths (so nobody can fill the bucket with
 * every width from 1 to 5000). A photo this server cannot decode (HEIC: libvips here has no HEVC
 * decoder) is answered with a redirect to the original, so the caller still gets a picture.
 */
export const IMAGE_WIDTHS = [320, 480, 640, 960, 1280, 1600] as const;
const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
/** Originals are capped at 20 MB on upload (lib/imageUpload.ts); a little headroom here. */
const MAX_ORIGINAL_BYTES = 24 * 1024 * 1024;
const MAX_CACHED_BYTES = 4 * 1024 * 1024;
/** One small VPS: never more than this many photos being decoded at once. */
const MAX_PARALLEL = 2;
const WEBP_QUALITY = 72;

export function resizedKey(width: number, key: string): string {
  return `resized/w${width}/${key}.webp`;
}

/** The original a resized copy was made from, or null for any other key. */
export function originalOfResized(key: string): string | null {
  const m = /^resized\/w\d+\/(.+)\.webp$/.exec(key);
  return m ? m[1] : null;
}

// Decoding is CPU- and memory-heavy: let libvips use one thread per job and queue the rest.
sharp.concurrency(1);
let running = 0;
const waiting: Array<() => void> = [];
async function withSlot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Several phones asking for the same new size at once share one resize. */
const inFlight = new Map<string, Promise<Buffer | null>>();

/** For tests. */
export function resetImageQueue(): void {
  inFlight.clear();
}

export async function resizeToWebp(original: Buffer, width: number): Promise<Buffer> {
  return sharp(original, { failOn: 'none', limitInputPixels: 80_000_000 })
    .rotate() // honour the camera's EXIF orientation before the metadata is dropped
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

async function makeResized(key: string, width: number): Promise<Buffer | null> {
  const original = await getPublicObject(key, MAX_ORIGINAL_BYTES);
  if (!original) return null;
  const out = await withSlot(() => resizeToWebp(original.body, width));
  // Storing the copy is a saving, not a requirement: a failed write still serves this request.
  putPublicObject(resizedKey(width, key), out, 'image/webp').catch((err) =>
    log.error(`[images] could not store ${resizedKey(width, key)}: ${err?.message || err}`),
  );
  return out;
}

router.get('/:width/:key', rateLimiter(600, 60_000, 'images'), async (req: Request, res: Response) => {
  const width = Number(req.params.width);
  const key = String(req.params.key);
  if (!(IMAGE_WIDTHS as readonly number[]).includes(width)) {
    return res.status(400).json({ detail: `Width must be one of ${IMAGE_WIDTHS.join(', ')}` });
  }
  if (!KEY_RE.test(key)) return res.status(404).json({ detail: 'No such image' });

  const original = `${MINIO_PUBLIC_URL}/${MINIO_BUCKET}/${key}`;
  const send = (body: Buffer) => {
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(body);
  };

  try {
    const cached = await getPublicObject(resizedKey(width, key), MAX_CACHED_BYTES);
    if (cached) return send(cached.body);

    const id = `${width}/${key}`;
    let pending = inFlight.get(id);
    if (!pending) {
      pending = makeResized(key, width).finally(() => inFlight.delete(id));
      inFlight.set(id, pending);
    }
    const body = await pending;
    if (!body) return res.status(404).json({ detail: 'No such image' });
    return send(body);
  } catch (err: any) {
    // Undecodable here (HEIC) or storage trouble: the original is still a picture.
    log.warn(`[images] serving the original of ${key} at w${width}: ${err?.message || err}`);
    res.set('Cache-Control', 'public, max-age=3600');
    return res.redirect(302, original);
  }
});

export default router;
