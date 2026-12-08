/**
 * Finding a place by the name a Google Maps link carries, for links with no pin in them: links
 * shared from Google Maps on iPhone (`maps.google.com/?q=<name, address>&ftid=…`) and share.google
 * links (a Google Search for the place). See lib/mapsLink.ts followMapsLink.
 *
 *   - A name that starts with a plus code ("V5JP+V64 Mirik Helipad, Mirik, …") is decoded to
 *     Google's exact spot (lib/plusCode.ts): free, and it confirms the listing.
 *   - With GOOGLE_MAPS_API_KEY set, Google Places Text Search finds the place Google itself holds.
 *     When the link gave the name with its address (the iPhone links do), that is the place the
 *     host shared, so it is `exact` and can confirm the listing (resolveMapsLink).
 *   - Otherwise, or when Places finds nothing, the free OpenStreetMap geocoder (routes/geocode.ts)
 *     places the pin near the road or town. That is never `exact`: the host drags the pin onto
 *     their door, and the link does not confirm the place.
 */
import { GOOGLE_MAPS_API_KEY, log } from '../config';
import { searchPlaces } from '../routes/geocode';
import type { NameLookup, Pin } from './mapsLink';
import { decodePlusCode, isFullCode, plusCodeIn, recoverPlusCode } from './plusCode';

const PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';
const PLACES_TIMEOUT_MS = 5000;

/**
 * The searches to try on OpenStreetMap, most exact first: the whole "Name, Road, Town, State PIN",
 * then dropping from the front, ending on the town and state. OpenStreetMap rarely knows a
 * homestay's own name, and finds nothing for Google's "Rd" or a house number, but it knows the road
 * or the town. At most four (Nominatim allows one request a second).
 */
export function nameSearches(name: string): string[] {
  const parts = name
    .split(',')
    .map((p) => p.trim().replace(/\bRd\b\.?/g, 'Road').replace(/\s+/g, ' '))
    // House and plot numbers ("26", "No. 4", "12/3A") stop Nominatim matching anything.
    .filter((p) => p && !/^(no\.?\s*)?[\d/-]+[a-z]?$/i.test(p));
  const all: string[] = [];
  for (let drop = 0; drop === 0 || parts.length - drop >= 2; drop++) all.push(parts.slice(drop).join(', '));
  const out = all.length > 4 ? [...all.slice(0, 3), all[all.length - 1]] : all;
  return [...new Set(out)].filter((q) => q.length >= 3);
}

async function onGooglePlaces(name: string): Promise<Pin | null> {
  const res = await fetch(PLACES_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(PLACES_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': 'places.location',
    },
    body: JSON.stringify({ textQuery: name, regionCode: 'IN', languageCode: 'en' }),
  });
  if (!res.ok) throw new Error(`Places responded ${res.status}`);
  const data = (await res.json()) as { places?: Array<{ location?: { latitude?: number; longitude?: number } }> };
  const loc = data.places?.[0]?.location;
  if (typeof loc?.latitude !== 'number' || typeof loc?.longitude !== 'number') return null;
  return { latitude: loc.latitude, longitude: loc.longitude };
}

async function onOpenStreetMap(name: string): Promise<Pin | null> {
  for (const q of nameSearches(name)) {
    const hit = (await searchPlaces(q, 1))[0];
    if (hit && Number.isFinite(hit.lat) && Number.isFinite(hit.lon)) return { latitude: hit.lat, longitude: hit.lon };
  }
  return null;
}

/**
 * The place a link names: exact from its plus code when it has one (most iPhone links for places
 * without a street address), exact from Google Places when a key is set, else rough from
 * OpenStreetMap.
 */
export const lookupPlaceByName: NameLookup = async (name) => {
  const pc = plusCodeIn(name);
  if (pc) {
    if (isFullCode(pc.code)) {
      const pin = decodePlusCode(pc.code);
      if (pin) return { pin, exact: true };
    } else if (pc.rest) {
      // A short code needs a point near it: the town named after it is always close enough.
      try {
        const near = await onOpenStreetMap(pc.rest);
        const pin = near ? recoverPlusCode(pc.code, near) : null;
        if (pin) return { pin, exact: true };
      } catch (err) {
        log.warn(`[place-lookup] could not place a short plus code: ${(err as Error).message}`);
      }
    }
    name = pc.rest || name;
  }
  if (GOOGLE_MAPS_API_KEY) {
    try {
      const pin = await onGooglePlaces(name);
      // A bare name ("Nawang Homestay 2") could match a namesake; with its address it is that place.
      if (pin) return { pin, exact: name.includes(',') };
    } catch (err) {
      log.warn(`[place-lookup] Google Places failed: ${(err as Error).message}`);
    }
  }
  try {
    const pin = await onOpenStreetMap(name);
    return pin ? { pin, exact: false } : null;
  } catch (err) {
    log.warn(`[place-lookup] OpenStreetMap failed: ${(err as Error).message}`);
    return null;
  }
};
