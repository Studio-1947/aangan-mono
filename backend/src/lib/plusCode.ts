/**
 * Google Plus Codes (Open Location Code, an open standard: https://github.com/google/open-location-code).
 *
 * Links shared from Google Maps on iPhone often name the place by its plus code instead of
 * coordinates: `maps.google.com?q=V5JP+V64 Mirik Helipad, Mirik, West Bengal 734214&ftid=…`.
 * A plus code is the place's exact spot (about 14 m square for 10 digits, 3 m for 11), so it
 * decodes to the same pin Google shows. A short code (`V5JP+V64`) leaves off the first digits;
 * they are recovered from any point within about 50 km, such as the town named after it.
 */
import type { Pin } from './mapsLink';

const ALPHABET = '23456789CFGHJMPQRVWX';
const PAIR_RES = [20, 1, 0.05, 0.0025, 0.000125];
const GRID_ROWS = 5;
const GRID_COLS = 4;

/** A plus code at the start of a place name, e.g. "V5JP+V64 Mirik Helipad, Mirik" (the '+' may
 *  have become a space when the link was decoded). Codes are only ever at the start in Google's links. */
const PLUS_CODE = /^\s*([23456789CFGHJMPQRVWX]{2,8})[+ ]([23456789CFGHJMPQRVWX]{2,7})(?=$|[\s,])/i;

export type PlusCode = { code: string; /** what follows the code, e.g. "Mirik Helipad, Mirik, West Bengal" */ rest: string };

export function plusCodeIn(name: string): PlusCode | null {
  const m = PLUS_CODE.exec(name);
  if (!m) return null;
  const before = m[1].toUpperCase();
  const after = m[2].toUpperCase();
  // Before the '+': an even count, 2 to 8 (shorter ones are short codes); after it: at least 2.
  if (before.length % 2 !== 0 || after.length < 2) return null;
  return { code: `${before}+${after}`, rest: name.slice(m[0].length).replace(/^[\s,]+/, '').trim() };
}

export const isFullCode = (code: string) => code.indexOf('+') === 8;

/** The centre of a full plus code. */
export function decodePlusCode(code: string): Pin | null {
  const clean = code.toUpperCase().replace('+', '');
  if (code.indexOf('+') !== 8 || clean.length < 10 || /[^23456789CFGHJMPQRVWX]/.test(clean)) return null;
  let lat = -90;
  let lng = -180;
  for (let i = 0; i < 5; i++) {
    lat += ALPHABET.indexOf(clean[2 * i]) * PAIR_RES[i];
    lng += ALPHABET.indexOf(clean[2 * i + 1]) * PAIR_RES[i];
  }
  let latRes = PAIR_RES[4];
  let lngRes = PAIR_RES[4];
  for (const ch of clean.slice(10, 15)) {
    latRes /= GRID_ROWS;
    lngRes /= GRID_COLS;
    const idx = ALPHABET.indexOf(ch);
    lat += Math.floor(idx / GRID_COLS) * latRes;
    lng += (idx % GRID_COLS) * lngRes;
  }
  const latitude = Math.min(90, lat + latRes / 2);
  const longitude = ((lng + lngRes / 2 + 540) % 360) - 180;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude: round(latitude), longitude: round(longitude) };
}

/** The leading `digits` characters of the plus code for a point. */
function prefixFor(lat: number, lng: number, digits: number): string {
  let la = Math.min(Math.max(lat, -90), 90 - 1e-9) + 90;
  let ln = ((((lng + 180) % 360) + 360) % 360);
  let out = '';
  for (let i = 0; i < digits / 2; i++) {
    const res = PAIR_RES[i];
    const a = Math.floor(la / res);
    const b = Math.floor(ln / res);
    la -= a * res;
    ln -= b * res;
    out += ALPHABET[a] + ALPHABET[b];
  }
  return out;
}

/** A short code made whole using a nearby point (the standard "recover nearest" rule). */
export function recoverPlusCode(code: string, near: Pin): Pin | null {
  const sep = code.indexOf('+');
  if (sep === 8) return decodePlusCode(code);
  if (sep < 2 || sep % 2 !== 0) return null;
  const missing = 8 - sep;
  const res = Math.pow(20, 2 - missing / 2);
  const half = res / 2;
  const pin = decodePlusCode(prefixFor(near.latitude, near.longitude, missing) + code.toUpperCase());
  if (!pin) return null;
  let { latitude, longitude } = pin;
  if (near.latitude + half < latitude && latitude - res >= -90) latitude -= res;
  else if (near.latitude - half > latitude && latitude + res <= 90) latitude += res;
  if (near.longitude + half < longitude) longitude -= res;
  else if (near.longitude - half > longitude) longitude += res;
  return { latitude: round(latitude), longitude: round(longitude) };
}

const round = (n: number) => Math.round(n * 1e7) / 1e7;
