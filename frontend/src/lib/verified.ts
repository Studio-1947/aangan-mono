/** Anything with a kind and the server's badge flags: an API listing, a card's item. */
type Verifiable = { type?: string | null; aangan_verified?: boolean | null; provider_verified?: boolean | null };

/**
 * The aangan Verified badge: aangan has checked the host's ID and business documents. It is shown
 * for the people a traveller books and rides with: homestays, drivers and guides. Cafés, shops,
 * spots and events never carry it. The server decides (backend lib/aanganVerified.ts,
 * `aangan_verified`); the type list is the fallback for a payload without that field.
 * The mobile app keeps the same rule in src/lib/verified.ts.
 */
export const VERIFIED_TYPES: readonly string[] = ['homestay', 'driver', 'guide'];

/** Whether this listing shows the aangan Verified badge. */
export function showsVerified(it: Verifiable | null | undefined): boolean {
  if (!it) return false;
  if (typeof it.aangan_verified === 'boolean') return it.aangan_verified;
  return !!it.provider_verified && VERIFIED_TYPES.includes(String(it.type));
}

/** Whether this kind of listing can carry the badge. */
export const canBeVerified = (type: string | null | undefined) => VERIFIED_TYPES.includes(String(type));

/** Whether a list of this kind offers "Verified only": the badge's own kinds, and '' (every kind), which holds them. */
export const offersVerified = (type: string | null | undefined): boolean => !type || canBeVerified(type);

/**
 * The trip planner's stay and driver list: places on the route first, then verified hosts, then by
 * name. A typed search keeps the server's best match first within each group, as search does elsewhere.
 */
export function orderPicks<T extends Verifiable & { title: string }>(items: readonly T[], onRoute: (it: T) => boolean, searching: boolean): T[] {
  return items.slice().sort((a, b) =>
    Number(onRoute(b)) - Number(onRoute(a))
    || (searching ? 0 : Number(showsVerified(b)) - Number(showsVerified(a)) || a.title.localeCompare(b.title)));
}
