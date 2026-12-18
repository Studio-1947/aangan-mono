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

/** Whether this kind of listing can carry the badge (where the "Verified only" filter is offered). */
export const canBeVerified = (type: string | null | undefined) => VERIFIED_TYPES.includes(String(type));
