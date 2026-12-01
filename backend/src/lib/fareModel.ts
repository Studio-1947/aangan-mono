/**
 * Fare and travel time for a trip the route table does not list, from its road distance.
 *
 * The constants are fitted to the 28 checked routes in routes/routeEstimator.ts (least squares on
 * log fare against log km). A power curve, not a flat per-km rate, because short hops cost more per
 * km than long climbs: 8 km is ₹400 by sedan, 68 km is ₹2,800. The curve reproduces every checked
 * route within about 20%. Refit when the table's fares change.
 */

/** fare = a × km^p, in rupees. `high` is the top of the usual range (the table's maxFare). */
const CURVES = {
  sedan: { a: 81.1, p: 0.847 },
  suv: { a: 160.5, p: 0.788 },
  high: { a: 186.7, p: 0.773 },
} as const;

/** Nobody drives for less, however short the hop (the table's shortest trip). */
const MIN_FARE = { sedan: 400, suv: 700 } as const;

/**
 * Average speed on the checked hill routes, 23–27 km/h by terrain. Routing data assumes posted
 * speeds, which hairpins and traffic through the bazaars never reach, so the slower of the two wins.
 */
const HILL_KMH = 25;
/** A long trip down on the plains (NH27 / NH12 with towns and trucks). */
const PLAINS_KMH = 45;

/** Rupees rounded to ₹50, the way drivers quote. */
const round50 = (n: number) => Math.round(n / 50) * 50;

export type ModelFares = { hatchbackFare: number; suvFare: number; minFare: number; maxFare: number };

export function modelFares(km: number): ModelFares {
  const at = (c: { a: number; p: number }) => c.a * Math.pow(Math.max(km, 1), c.p);
  const hatchbackFare = Math.max(MIN_FARE.sedan, round50(at(CURVES.sedan)));
  const suvFare = Math.max(MIN_FARE.suv, round50(at(CURVES.suv)));
  const maxFare = Math.max(suvFare, round50(at(CURVES.high)));
  return { hatchbackFare, suvFare, minFare: hatchbackFare, maxFare };
}

/** Hours on the road: the routing engine's time, but never faster than the hills allow. */
export function hillHours(km: number, routedHours?: number | null): number {
  // Unrouted long trips are mostly plains highway; routed ones keep the hill floor (OSRM's times
  // run about twice too fast up here, e.g. Darjeeling–Gangtok).
  const floor = km / (!routedHours && km >= 80 ? PLAINS_KMH : HILL_KMH);
  const h = routedHours && routedHours > floor ? routedHours : floor;
  return Math.round(h * 10) / 10;
}

/**
 * Road km from straight-line km when no routing engine answers. Hill roads here run about 1.7×
 * the straight line (Bagdogra–Darjeeling: 40 km apart, 68 km by road); a long trip is mostly
 * plains highway, about 1.3× (Darjeeling–Kolkata: 500 km apart, ~600 km by road).
 */
export const roadKmFromStraight = (km: number) => km * (km < 80 ? 1.7 : 1.3);
