import { normaliseVehicleNumber } from './vehicleNumber';

/**
 * Is a host adding a listing they already have? (user decision 2026-12-28)
 *
 * The same name is always allowed: a driver's cars usually all carry the driver's name. What counts:
 *   plate    the same number plate as one of their cars: the same car
 *   same     the same type, name, place, price, and the same car (drivers) or services (the rest)
 *   similar  the same type, name and place, with a different price, car or services, or with the place
 *            in other words ("Siliguri" and "Siliguri, Matigara block", or two pins close together):
 *            the search, a pin and a Maps link each name one spot differently
 * Two cars with two different plates are never a match, however alike the rest is.
 */

export type RepeatMatch = 'plate' | 'same' | 'similar';
export type RepeatMode = 'off' | 'watch' | 'warn' | 'block';
export const REPEAT_MODES: readonly RepeatMode[] = ['off', 'watch', 'warn', 'block'];

export type Comparable = {
  type: string; title: string; location: string; price: number;
  latitude?: number | null; longitude?: number | null;
  tags?: unknown; extras?: Record<string, any> | null;
};

// NFC: ड़ and ড় can be typed as one character or two.
const words = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase() : '');

/**
 * The car types the sign-up wizards save as tags, in the language the host used (the app's
 * src/lib/carType.ts): the words before the ":" or "(" in en, hi, bn and ne.
 */
const CARS: Record<string, string[]> = {
  hatchback: ['hatchback', 'हैचबैक', 'হ্যাচব্যাক', 'ह्याचब्याक'],
  sedan: ['sedan', 'सेडान', 'সেডান'],
  suv: ['suv', 'एसयूवी', 'এসইউভি', 'एसयूभी'],
  muv: ['muv', 'एमयूवी', 'এমইউভি', 'एमयूभी'],
  jeep: ['jeep', 'जीप', 'জিপ', 'जिप'],
  traveller: ['tempo traveller', 'टेम्पो ट्रैवलर', 'টেম্পো ট্রাভেলার', 'टेम्पो ट्राभलर'],
  small: ['small car', 'छोटी गाड़ी', 'ছোট গাড়ি', 'सानो गाडी'],
  big: ['big car', 'बड़ी गाड़ी', 'বড় গাড়ি', 'ठूलो गाडी'],
};
const CAR_BY_WORD = new Map(Object.entries(CARS).flatMap(([key, list]) => list.map((w) => [words(w), key] as const)));
const carNamed = (v: unknown): string | undefined => CAR_BY_WORD.get(words(typeof v === 'string' ? v.split(/[:(]/)[0] : v));

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const setOf = (values: (string | undefined)[]): string => [...new Set(values.filter(Boolean))].sort().join('|');

/** What the listing is, beyond its name, place and price: the car for a driver, the services otherwise. */
function offerKey(l: Comparable): string {
  const ex = l.extras ?? {};
  const said = [...list(l.tags), ...list(ex.tags), ...list(ex.amenities)];
  if (l.type !== 'driver') return setOf(said.map(words));
  const type = words(ex.vehicle_type) ? [carNamed(ex.vehicle_type) ?? words(ex.vehicle_type)] : said.map(carNamed);
  return JSON.stringify([setOf(type), words(ex.car_model), words(ex.vehicle)]);
}

const plateOf = (l: Comparable): string | null => (l.type === 'driver' ? normaliseVehicleNumber(l.extras?.vehicle_number) : null);

/** Two pins this close are one place, whatever each is called. */
const NEAR_KM = 2;
function pinsNear(a: Comparable, b: Comparable): boolean {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) return false;
  const north = (a.latitude - b.latitude) * 111.32;
  const east = (a.longitude - b.longitude) * 111.32 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(north, east) <= NEAR_KM;
}
const townOf = (l: Comparable): string => words(l.location).split(',')[0].trim();

/** The same words for the place, the same place in other words, or another place (null). */
function placeMatch(a: Comparable, b: Comparable): 'same' | 'like' | null {
  if (words(a.location) === words(b.location)) return 'same';
  return (townOf(a) && townOf(a) === townOf(b)) || pinsNear(a, b) ? 'like' : null;
}

export function compareListings(a: Comparable, b: Comparable): RepeatMatch | null {
  if (a.type !== b.type) return null;
  const [pa, pb] = [plateOf(a), plateOf(b)];
  if (pa && pb) return pa === pb ? 'plate' : null;
  const place = words(a.title) === words(b.title) ? placeMatch(a, b) : null;
  if (!place) return null;
  return place === 'same' && Number(a.price) === Number(b.price) && offerKey(a) === offerKey(b) ? 'same' : 'similar';
}

const RANK: Record<RepeatMatch, number> = { plate: 0, same: 1, similar: 2 };

/** The closest of the host's listings to the new one, or null. */
export function findRepeat<T extends Comparable>(next: Comparable, own: T[]): { match: RepeatMatch; listing: T } | null {
  let best: { match: RepeatMatch; listing: T } | null = null;
  for (const listing of own) {
    const match = compareListings(next, listing);
    if (match && (!best || RANK[match] < RANK[best.match])) best = { match, listing };
  }
  return best;
}

/** What the host must give before the listing can go up: a plate, another name, or just a yes. */
export type RepeatNeeds = 'plate' | 'name' | 'confirm';
export const needsFor = (type: string, match: RepeatMatch): RepeatNeeds =>
  match === 'similar' ? 'confirm' : type === 'driver' ? 'plate' : 'name';

/**
 * Whether this add is refused.
 * `aware`: the client shows the "You already have this listing" card (it sends repeat_check: true).
 * An older app cannot say "this is a different one", so it is only refused a full copy, and only in
 * 'block'. `confirmed`: the host said it is a different one.
 */
export function refusesRepeat(o: { mode: RepeatMode; aware: boolean; confirmed: boolean; next: Comparable; match: RepeatMatch }): boolean {
  if (o.mode === 'off' || o.mode === 'watch') return false;
  if (!o.aware) return o.mode === 'block' && o.match !== 'similar';
  if (!o.confirmed) return true;
  const needs = needsFor(o.next.type, o.match);
  if (needs === 'confirm') return false;
  // A plate no other car of theirs has (a taken one is a 'plate' match) tells two like cars apart.
  return !(needs === 'plate' && o.match === 'same' && plateOf(o.next));
}

/**
 * The refusal in words, for clients that only show `detail`. It opens with "Name" so older apps
 * offer their "change the name" button beside it.
 */
export function repeatDetail(next: Comparable, match: RepeatMatch): string {
  if (match === 'plate') return 'This vehicle number is already on one of your listings. Open My listings to change that one.';
  const example = next.type === 'driver' ? `${next.title} (Innova)` : `${next.title} 2`;
  const room = next.type === 'homestay' ? ' To add a room, edit the listing you have.' : '';
  return `Name already used: you already have this listing. Open My listings to change it.${room} To add a different one, change its name, for example "${example}".`;
}

/**
 * Listings that look like copies of each other, host by host, for the team's report. A car given its
 * own plate beside one without is only a look-alike: the host has said it is another car.
 */
export function repeatGroups<T extends Comparable & { providerId: string }>(all: T[]): { exact: boolean; listings: T[] }[] {
  const byHost = new Map<string, T[]>();
  for (const l of all) byHost.set(l.providerId, [...(byHost.get(l.providerId) ?? []), l]);
  const out: { exact: boolean; listings: T[] }[] = [];
  for (const own of byHost.values()) {
    const groups: { exact: boolean; listings: T[] }[] = [];
    for (const l of own) {
      const matches = groups.map((g) => g.listings.map((x) => {
        const m = compareListings(l, x);
        return m === 'same' && plateOf(l) !== plateOf(x) ? 'similar' : m;
      }));
      const at = matches.findIndex((m) => m.some(Boolean));
      if (at < 0) { groups.push({ exact: false, listings: [l] }); continue; }
      groups[at].listings.push(l);
      if (matches[at].some((m) => m === 'same' || m === 'plate')) groups[at].exact = true;
    }
    out.push(...groups.filter((g) => g.listings.length > 1));
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact));
}
