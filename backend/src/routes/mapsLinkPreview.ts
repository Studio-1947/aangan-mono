import { Router, Request, Response } from 'express';
import { rateLimiter } from '../middleware/rateLimiter';
import { log } from '../config';
import { followMapsLink, googleMapsUrl, inListingRegion, MapsLinkError } from '../lib/mapsLink';
import { lookupPlaceByName } from '../lib/placeLookup';

const router = Router();

const OUTSIDE = 'That pin is outside India. Check you picked the right place in Google Maps.';
const NO_PIN = 'No pin found in that link. In Google Maps, open your place, tap Share, and copy the link.';

/**
 * GET /api/geocode/maps-link?url=  ->  { latitude, longitude, maps_url, approximate? }
 *
 * Where a pasted Google Maps link points, so the sign-up wizard can move its pin there before the
 * host has an account (lib/mapsLink.ts; short links are followed to Google only). Reading a link
 * verifies nothing: that happens when the listing is put up (lib/locationCheck.ts).
 *
 * Links shared from Google Maps on iPhone, and share.google links, name the place but carry no pin.
 * Those are found by name (lib/placeLookup.ts); a rough match is answered with `approximate: true`,
 * so the wizard asks the host to drag the pin onto their door.
 */
router.get('/maps-link', rateLimiter(20, 60_000, 'maps-link'), async (req: Request, res: Response) => {
  const url = typeof req.query.url === 'string' ? req.query.url.trim().slice(0, 2000) : '';
  if (!url) return res.status(400).json({ detail: 'Paste a Google Maps link.' });
  try {
    const found = await followMapsLink(url);
    if ('latitude' in found) {
      if (!inListingRegion(found)) return res.status(400).json({ detail: OUTSIDE, code: 'outside' });
      return res.json({ latitude: found.latitude, longitude: found.longitude, maps_url: googleMapsUrl(found) });
    }
    if (!found.placeName) return res.status(400).json({ detail: NO_PIN });
    const hit = await lookupPlaceByName(found.placeName);
    if (!hit) {
      log.warn('[maps-link] a link with a place name but no pin, and no match for the name');
      return res.status(400).json({ detail: NO_PIN, code: 'name_not_found' });
    }
    if (!inListingRegion(hit.pin)) return res.status(400).json({ detail: OUTSIDE, code: 'outside' });
    const { latitude, longitude } = hit.pin;
    res.json({ latitude, longitude, maps_url: googleMapsUrl(hit.pin), ...(hit.exact ? {} : { approximate: true }) });
  } catch (err) {
    if (err instanceof MapsLinkError) return res.status(400).json({ detail: err.message, ...(err.code ? { code: err.code } : {}) });
    log.warn(`[maps-link] could not read a link: ${(err as Error).message}`);
    res.status(502).json({ detail: 'Could not read that link. Try again.' });
  }
});

export default router;
