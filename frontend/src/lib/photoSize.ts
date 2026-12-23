import { API_BASE } from '@/lib/api';

/**
 * Photos stored on our own server, asked for at the size they are shown.
 *
 * Hosts upload straight from the camera, so an original can be 3 to 12 MB; the same photo at card
 * size is 40 to 80 KB. The server makes the smaller WebP copies (backend routes/images.ts) for
 * uploads (`/one-darjeeling/<uuid>.<ext>`) and the imported spot photos
 * (`/one-darjeeling/spots/<hash>.<ext>`). The app has the same rule in src/lib/photoSize.ts.
 */

/** The widths the server makes (IMAGE_WIDTHS in backend lib/resizedPhotos.ts). */
const WIDTHS = [320, 480, 640, 960, 1280, 1600];

const KEY = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(?:jpe?g|png|webp|gif|avif|heic|heif)|spots/[0-9a-f]{32}\\.(?:jpe?g|png|webp)';
const ORIGINAL = new RegExp(`^/one-darjeeling/(${KEY})$`, 'i');
const RESIZED = new RegExp(`^/api/images/\\d+/(${KEY})$`, 'i');

const bare = (host: string) => host.replace(/^www\./, '');

/**
 * The address of one of our own photos at (at least) `w` pixels wide; null for any other address,
 * which the caller then leaves as it is. A photo already resized is asked for at the new size.
 */
export function ownPhotoAt(url: string, w: number, page: string | undefined = globalThis.location?.origin): string | null {
  if (!page) return null;
  try {
    const photo = new URL(url);
    const api = new URL(API_BASE, page);
    // Only our own server's photos: an old address on another host is not in this server's storage.
    if (bare(photo.hostname) !== bare(api.hostname)) return null;
    const key = (ORIGINAL.exec(photo.pathname) || RESIZED.exec(photo.pathname))?.[1];
    if (!key) return null;
    const width = WIDTHS.find((x) => x >= w) ?? WIDTHS[WIDTHS.length - 1];
    return `${api.origin}/api/images/${width}/${key}`;
  } catch {
    return null; // a relative path, a data: preview, or not an address at all
  }
}

/** Two addresses of the same photo, whatever size each asks for. */
export function samePhoto(a = '', b = ''): boolean {
  if (a === b) return true;
  const key = (u: string) => {
    try {
      const { pathname } = new URL(u);
      return (ORIGINAL.exec(pathname) || RESIZED.exec(pathname))?.[1];
    } catch { return undefined; }
  };
  const k = key(a);
  return !!k && k === key(b);
}

/**
 * Bare Unsplash/Pexels URLs (as stored in seed data) serve the full-resolution
 * original - several MB per photo, which janks scrolling while cards decode.
 * Both CDNs resize on the fly via query params. Our own photos (uploads and spots) go to our own
 * resizer (ownPhotoAt); other hosts pass through as-is.
 */
export function sizedImage(url: string, w = 800): string {
  if (!url) return url;
  const sep = url.includes('?') ? '&' : '?';
  if (url.includes('images.unsplash.com')) return `${url}${sep}auto=format&fit=crop&w=${w}&q=75`;
  if (url.includes('images.pexels.com')) return `${url}${sep}auto=compress&cs=tinysrgb&w=${w}`;
  if (url.includes('res.cloudinary.com') && url.includes('/image/upload/') && !/\/upload\/[^/]*[wqf]_/.test(url)) {
    return url.replace('/image/upload/', `/image/upload/w_${w},c_limit,q_auto,f_auto/`);
  }
  return ownPhotoAt(url, w) ?? url;
}
