import sharp from 'sharp';
import { log } from '../config';
import { getPublicObject, putPublicObject } from './s3';

/**
 * Smaller WebP copies of the photos in the public bucket: which photos and sizes there are, how a
 * copy is made, and where it is kept. Served by routes/images.ts, made ahead of time on upload by
 * lib/imageUpload.ts and for older photos by scripts/warm-resized-photos.ts.
 */
export const IMAGE_WIDTHS = [320, 480, 640, 960, 1280, 1600] as const;

/**
 * The sizes made as soon as a photo is stored, so the first person to see it does not wait for the
 * resize: thumbnail, card and full-width photo, the three the app and the website ask for most.
 */
export const WARM_WIDTHS = [320, 640, 1280] as const;

/** What an upload is called (lib/imageUpload.ts), and what the spots import calls its photos. */
const UPLOAD_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
const SPOT_KEY = /^spots\/[0-9a-f]{32}\.(jpe?g|png|webp)$/i;
export function isPhotoKey(key: string): boolean {
  return UPLOAD_KEY.test(key) || SPOT_KEY.test(key);
}

/** Originals are capped at 20 MB on upload (lib/imageUpload.ts); a little headroom here. */
const MAX_ORIGINAL_BYTES = 24 * 1024 * 1024;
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

// Decoding is CPU- and memory-heavy: let libvips use one thread per job and queue the rest. A
// photo somebody is waiting for always goes before one being made ahead of time.
sharp.concurrency(1);
let running = 0;
const waiting: Array<() => void> = [];
const waitingAhead: Array<() => void> = [];
async function withSlot<T>(job: () => Promise<T>, ahead: boolean): Promise<T> {
  if (running >= MAX_PARALLEL) {
    await new Promise<void>((resolve) => (ahead ? waitingAhead : waiting).push(resolve));
  }
  running++;
  try {
    return await job();
  } finally {
    running--;
    (waiting.shift() ?? waitingAhead.shift())?.();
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

/**
 * Makes one size of one photo and stores it; null when there is no such photo. Throws when the
 * photo cannot be decoded. `original` saves reading it back when the caller already has it.
 */
export function makeResized(key: string, width: number, opts: { original?: Buffer; ahead?: boolean } = {}): Promise<Buffer | null> {
  const id = `${width}/${key}`;
  const already = inFlight.get(id);
  if (already) return already;
  const job = (async () => {
    const original = opts.original ?? (await getPublicObject(key, MAX_ORIGINAL_BYTES))?.body;
    if (!original) return null;
    const out = await withSlot(() => resizeToWebp(original, width), !!opts.ahead);
    // Storing the copy is a saving, not a requirement: a failed write still serves this request.
    const stored = putPublicObject(resizedKey(width, key), out, 'image/webp').catch((err) =>
      log.error(`[images] could not store ${resizedKey(width, key)}: ${err?.message || err}`),
    );
    if (opts.ahead) await stored;
    return out;
  })().finally(() => inFlight.delete(id));
  inFlight.set(id, job);
  return job;
}

/** Makes the usual sizes of a photo that was just stored. Never throws: a size not made here is made when asked for. */
export async function warmPhoto(key: string, original: Buffer): Promise<void> {
  if (!isPhotoKey(key)) return;
  try {
    for (const width of WARM_WIDTHS) await makeResized(key, width, { original, ahead: true });
  } catch (err: any) {
    log.warn(`[images] no sizes made ahead for ${key}: ${err?.message || err}`);
  }
}
