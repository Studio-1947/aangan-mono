import { Router, Request, Response } from 'express';
import { rateLimiter } from '../middleware/rateLimiter';
import { getPublicObject } from '../lib/s3';
import { IMAGE_WIDTHS, isPhotoKey, makeResized, resizedKey } from '../lib/resizedPhotos';
import { MINIO_BUCKET, MINIO_PUBLIC_URL, log } from '../config';

const router = Router();

/**
 * GET /api/images/:width/:key and /api/images/:width/spots/:key
 *
 * A listing photo from the public bucket, scaled down to `width` pixels wide and served as WebP.
 *
 * Why: the bucket holds the photos exactly as hosts uploaded them, mostly 4032x3024 phone-camera
 * JPEGs of 3+ MB. A listing card paints them in a box ~170 points wide. On a phone every one
 * decodes to a ~49 MB bitmap, so a screen of cards ran budget Androids out of image memory and
 * photos stayed blank; each also cost 3 MB of mobile data. A 640-wide WebP of the same photo is
 * ~40-80 KB.
 *
 * Each size of each photo is made once (lib/resizedPhotos.ts), the common ones on upload. The
 * result is stored next to the originals under `resized/w<width>/<key>.webp` and served from there
 * afterwards (and both are cached for a year, since keys are never reused). The originals are never changed.
 *
 * Deliberately narrow: only the public bucket, only keys shaped like the ones uploads create
 * (`<uuid>.<ext>`, lib/imageUpload.ts) or the spots import does (`spots/<hash>.<ext>`), only a few
 * widths (so nobody can fill the bucket with every width from 1 to 5000). A photo this server cannot decode (HEIC: libvips here has no HEVC
 * decoder) is answered with a redirect to the original, so the caller still gets a picture.
 */
const MAX_CACHED_BYTES = 4 * 1024 * 1024;

async function servePhoto(req: Request, res: Response, key: string) {
  const width = Number(req.params.width);
  if (!(IMAGE_WIDTHS as readonly number[]).includes(width)) {
    return res.status(400).json({ detail: `Width must be one of ${IMAGE_WIDTHS.join(', ')}` });
  }
  if (!isPhotoKey(key)) return res.status(404).json({ detail: 'No such image' });

  const original = `${MINIO_PUBLIC_URL}/${MINIO_BUCKET}/${key}`;
  const send = (body: Buffer) => {
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(body);
  };

  try {
    const cached = await getPublicObject(resizedKey(width, key), MAX_CACHED_BYTES);
    if (cached) return send(cached.body);

    const body = await makeResized(key, width);
    if (!body) return res.status(404).json({ detail: 'No such image' });
    return send(body);
  } catch (err: any) {
    // Undecodable here (HEIC) or storage trouble: the original is still a picture.
    log.warn(`[images] serving the original of ${key} at w${width}: ${err?.message || err}`);
    res.set('Cache-Control', 'public, max-age=3600');
    return res.redirect(302, original);
  }
}

// Generous, because phones on one mobile network share an address and a page of listings is dozens
// of photos; the costly part, resizing, has its own queue.
const limit = rateLimiter(1800, 60_000, 'images');
router.get('/:width/spots/:key', limit, (req: Request, res: Response) => servePhoto(req, res, `spots/${req.params.key}`));
router.get('/:width/:key', limit, (req: Request, res: Response) => servePhoto(req, res, String(req.params.key)));

export default router;
