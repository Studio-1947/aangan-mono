/**
 * Road distance and time between two points, from our own OSRM server (OpenStreetMap roads).
 *
 * OSRM_URL points at it, e.g. http://localhost:5000 in development (docker-compose `osrm`, data
 * built by deploy/osrm/prepare.sh). Unset, or when the server does not answer in time, this
 * returns null and callers fall back to straight-line km × a hill factor. The public demo server
 * (router.project-osrm.org) forbids production use, so it is never the default.
 */
import type { LatLng } from './places';

const TIMEOUT_MS = 2500;
const CACHE_MAX = 500;
/** How far (metres) an end may sit from the nearest road OSRM knows: a tea garden, not another town. */
const MAX_SNAP_M = 2000;
const cache = new Map<string, Road | null>();

export type Road = { km: number; hours: number };

// ~11 m: two searches for the same place land on the same entry.
const key = (a: LatLng, b: LatLng) => [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(',');

export async function roadBetween(a: LatLng, b: LatLng): Promise<Road | null> {
  const base = process.env.OSRM_URL?.replace(/\/+$/, '');
  if (!base) return null;

  const k = key(a, b);
  if (cache.has(k)) return cache.get(k)!;

  let road: Road | null = null;
  try {
    // OSRM takes lon,lat.
    const url = `${base}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false&alternatives=false&steps=false`;
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (r.ok) {
      const data = (await r.json()) as {
        code?: string;
        routes?: Array<{ distance: number; duration: number }>;
        waypoints?: Array<{ distance?: number }>;
      };
      const best = data.code === 'Ok' ? data.routes?.[0] : undefined;
      // OSRM snaps each end to its nearest road. A point outside the map's area (Kolkata) snaps to
      // the edge of it, so a far snap means "no route" rather than a made-up one.
      const snappedFar = (data.waypoints ?? []).some((w) => (w.distance ?? 0) > MAX_SNAP_M);
      if (best && best.distance > 0 && !snappedFar) road = { km: best.distance / 1000, hours: best.duration / 3600 };
    }
  } catch {
    // Server down or slow: not cached, so the next request tries again.
    return null;
  }

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(k, road);
  return road;
}
