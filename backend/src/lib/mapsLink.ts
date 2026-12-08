/**
 * Turns a Google Maps link (or a bare "lat, lng") into coordinates, for verifying a listing's pin.
 *
 * The host shares their place from Google Maps; we read the pin out of the link, so the location
 * we show travellers is the one the host actually dropped on Google's map rather than something
 * typed in. Nothing here calls a paid Google API.
 */

export class MapsLinkError extends Error {
  /** A reason the app can show in the host's language; unset for the plain errors. */
  code?: 'name_only';
  constructor(message: string, code?: 'name_only') {
    super(message);
    this.name = 'MapsLinkError';
    this.code = code;
  }
}

/**
 * `share.google/...` links (shared from the Google app or a Google Search result) open a Google
 * Search page for the place, not a map. That page carries a place id and the place's name but no
 * coordinates, and it only renders with JavaScript. followMapsLink reads the name from it, so the
 * place is looked up by name like an iPhone Maps link (lib/placeLookup.ts).
 */
export function isGoogleSearchShareLink(url: URL): boolean {
  if (url.protocol !== 'https:') return false;
  if (url.hostname === 'share.google') return true;
  return GOOGLE_HOST.test(url.hostname) && (url.pathname === '/share.google' || url.pathname === '/search');
}

/** google.com and Google's country domains (google.co.in, google.in, google.co.uk, google.com.np …). */
const GOOGLE_HOST = /^(www\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const MAPS_GOOGLE_HOST = /^maps\.google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;

export type Pin = { latitude: number; longitude: number };

/**
 * The area aangan serves: Darjeeling district and its immediate neighbours (Siliguri, Kalimpong,
 * Mirik, the Sikkim border). A pin outside it is almost certainly a mistake, not a listing.
 */
export const SERVICE_REGION = { minLat: 26.35, maxLat: 27.4, minLng: 87.85, maxLng: 89.0 } as const;

/**
 * Where hosts can list: anywhere in India (a box around the mainland, Ladakh and the islands).
 * Wider than SERVICE_REGION, which stays the Darjeeling box for curated spots and map tiles.
 * Mirrored in frontend/src/lib/places.ts LISTING_REGION.
 */
export const LISTING_REGION = { minLat: 6.4, maxLat: 37.2, minLng: 68.0, maxLng: 97.5 } as const;

export function inListingRegion(pin: Pin): boolean {
  return (
    pin.latitude >= LISTING_REGION.minLat &&
    pin.latitude <= LISTING_REGION.maxLat &&
    pin.longitude >= LISTING_REGION.minLng &&
    pin.longitude <= LISTING_REGION.maxLng
  );
}

export function inServiceRegion(pin: Pin): boolean {
  return (
    pin.latitude >= SERVICE_REGION.minLat &&
    pin.latitude <= SERVICE_REGION.maxLat &&
    pin.longitude >= SERVICE_REGION.minLng &&
    pin.longitude <= SERVICE_REGION.maxLng
  );
}

function validPin(lat: number, lng: number): Pin | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  // 0,0 is what a missing value coerces to; it is never a listing.
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PAIR = new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`);
const PLACE_PIN = new RegExp(`!3d${NUM}!4d${NUM}`);
const VIEWPORT = new RegExp(`@${NUM},${NUM}`);
const COORD_PARAMS = ['q', 'query', 'll', 'destination', 'daddr', 'center'];
// 27°02'13.0"N 88°15'47.0"E, as Google names a dropped pin.
const DMS = /(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*([NS])[\s,]*(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*([EW])/i;

function fromDms(m: RegExpExecArray): Pin | null {
  const deg = (d: string, mi: string, se: string, h: string) =>
    (Number(d) + Number(mi) / 60 + Number(se) / 3600) * (/[SW]/i.test(h) ? -1 : 1);
  return validPin(deg(m[1], m[2], m[3], m[4]), deg(m[5], m[6], m[7], m[8]));
}

/** Coordinates in a link or pasted text, or null. The place pin beats the map viewport centre. */
export function extractCoordinates(text: string): Pin | null {
  const direct = PAIR.exec(text);
  if (direct) return validPin(Number(direct[1]), Number(direct[2]));

  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }

  const place = PLACE_PIN.exec(decoded);
  if (place) {
    const pin = validPin(Number(place[1]), Number(place[2]));
    if (pin) return pin;
  }

  try {
    const url = new URL(text);
    for (const key of COORD_PARAMS) {
      const value = url.searchParams.get(key);
      const match = value ? PAIR.exec(value) : null;
      if (match) {
        const pin = validPin(Number(match[1]), Number(match[2]));
        if (pin) return pin;
      }
    }
  } catch {
    /* not a URL; fall through to the viewport pattern on the text */
  }

  const dms = DMS.exec(decoded.replace(/\+/g, ' '));
  if (dms) {
    const pin = fromDms(dms);
    if (pin) return pin;
  }

  const view = VIEWPORT.exec(decoded);
  if (view) return validPin(Number(view[1]), Number(view[2]));
  return null;
}

function isShortLink(url: URL): boolean {
  if (url.hostname === 'maps.app.goo.gl') return true;
  return url.hostname === 'goo.gl' && url.pathname.startsWith('/maps');
}

/** Only Google Maps hosts, over https. Redirects are held to the same rule so a short link
 *  cannot be used to make the server fetch an arbitrary address. */
export function isGoogleMapsUrl(url: URL): boolean {
  if (url.protocol !== 'https:') return false;
  if (isShortLink(url)) return true;
  const host = url.hostname;
  // maps.google.com is the Maps host itself, and its links live at the root (`/?q=lat,lng`);
  // on the main google domains Maps is only under /maps.
  if (MAPS_GOOGLE_HOST.test(host)) return true;
  return GOOGLE_HOST.test(host) && url.pathname.startsWith('/maps');
}

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

const MAX_HOPS = 5;
const HOP_TIMEOUT_MS = 5000;

export type ResolvedPin = Pin & { url: string };

/** Finds a place by the name a link carries (lib/placeLookup.ts); null when nothing matches. */
export type NameLookup = (name: string) => Promise<{ pin: Pin; exact: boolean } | null>;

/**
 * The pin behind a pasted Google Maps link or "lat, lng", to confirm a place. Short links are
 * followed (by hand, host by host) until one carries coordinates. A link that only names the place
 * (shared from Google Maps on iPhone, or a share.google link) counts only when `lookup` finds that
 * exact place on Google; a rough match never confirms a place.
 */
export async function resolveMapsLink(input: string, fetchFn: FetchFn = fetch, lookup?: NameLookup): Promise<ResolvedPin> {
  const text = String(input ?? '').trim();
  if (!text || text.length > 2000) throw new MapsLinkError('Paste the Google Maps link for your place.');

  const found = await followMapsLink(text, fetchFn);
  if ('latitude' in found) return found;
  if (found.placeName && lookup) {
    const hit = await lookup(found.placeName);
    if (hit?.exact) return { ...hit.pin, url: googleMapsUrl(hit.pin) };
  }
  if (found.placeName) throw new MapsLinkError(NAME_ONLY_MESSAGE, 'name_only');
  throw new MapsLinkError(NO_PIN_MESSAGE);
}

const NO_PIN_MESSAGE = 'No pin found in that link. In Google Maps, open your place, tap Share, and copy the link.';
export const NAME_ONLY_MESSAGE =
  'That link only names your place, without its exact pin. Use My location at your door, or in Google Maps press and hold on your door to drop a pin, then share that pin.';

/**
 * Where a Google Maps link leads: its pin, or else the place name Google put in it.
 *
 * Links shared from the Google Maps app on iPhone resolve to `maps.google.com/?q=<name, address>&ftid=…`:
 * a place id and a name but no coordinates, and Google only fills the place in with JavaScript, so
 * a server cannot read the pin. The name is still worth having to place the pin roughly
 * (routes/mapsLinkPreview.ts); it never counts as a confirmed pin (resolveMapsLink refuses it).
 */
export async function followMapsLink(
  input: string,
  fetchFn: FetchFn = fetch
): Promise<ResolvedPin | { placeName: string | null }> {
  let text = String(input ?? '').trim();
  if (!text || text.length > 2000) throw new MapsLinkError('Paste the Google Maps link for your place.');

  const bare = PAIR.exec(text) ? extractCoordinates(text) : null;
  if (bare) return { ...bare, url: googleMapsUrl(bare) };

  // The iPhone share sheet often copies the place name along with the link ("Name\nhttps://…").
  if (!/^https?:\/\//i.test(text)) {
    const inText = /https?:\/\/\S+/i.exec(text);
    if (inText) text = inText[0];
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new MapsLinkError('That does not look like a Google Maps link.');
  }
  if (!isGoogleMapsUrl(url) && !isGoogleSearchShareLink(url)) throw new MapsLinkError('That is not a Google Maps link.');

  let current = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const pin = extractCoordinates(current.href);
    if (pin) return { ...pin, url: googleMapsUrl(pin) };
    // Only a redirecting link needs following; a full google.com/maps URL either has the pin or never will.
    if (!needsFollowing(current)) break;

    let res: Response;
    try {
      res = await fetchFn(current.href, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(HOP_TIMEOUT_MS),
        headers: { 'User-Agent': 'aangan/1.0 (team@1947.io)' },
      });
    } catch {
      throw new MapsLinkError('Could not open that link. Check it and try again.');
    }
    const location = res.headers.get('location');
    if (res.status < 300 || res.status >= 400 || !location) break;
    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      break;
    }
    if (!isGoogleMapsUrl(next) && !isGoogleSearchShareLink(next)) break;
    current = next;
  }

  return { placeName: needsFollowing(current) ? null : placeNameIn(current) };
}

/** A link that only redirects: Maps short links, and share.google (to google.com/share.google, then
 *  to a Google Search for the place, whose `q=` is its name). Only these hosts are ever fetched. */
function needsFollowing(url: URL): boolean {
  return isShortLink(url) || url.hostname === 'share.google' || (GOOGLE_HOST.test(url.hostname) && url.pathname === '/share.google');
}

/** The place name a Maps URL searches for (`q=` / `query=`), when it is words rather than coordinates. */
export function placeNameIn(url: URL): string | null {
  for (const key of ['q', 'query']) {
    const value = url.searchParams.get(key)?.replace(/\s+/g, ' ').trim();
    if (value && value.length >= 3 && !PAIR.test(value)) return value.slice(0, 300);
  }
  // /maps/place/<Name>/… without an @lat,lng
  const m = /\/maps\/place\/([^/]+)/.exec(url.pathname);
  if (m) {
    try {
      const name = decodeURIComponent(m[1]).replace(/\+/g, ' ').trim();
      if (name.length >= 3) return name.slice(0, 300);
    } catch {
      /* not decodable */
    }
  }
  return null;
}

/** A canonical link to the exact pin, stored with the verification so it can be re-opened. */
export function googleMapsUrl(pin: Pin): string {
  return `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`;
}
