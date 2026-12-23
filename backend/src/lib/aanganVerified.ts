import { inArray, sql, type SQL } from 'drizzle-orm';
import { schema } from '../db';

/**
 * The aangan Verified badge: aangan has checked the host's ID and business documents. It is shown
 * for the people a traveller books and rides with: homestays, drivers and guides. Cafés, shops,
 * spots and events never carry it (their host may still be verified: provider_verified says so).
 *
 * One rule for every client. The mobile app keeps the same list in src/lib/verified.ts for builds
 * that predate the `aangan_verified` field.
 */
export const VERIFIED_TYPES: readonly string[] = ['homestay', 'driver', 'guide'];

type ProviderFlags = { kycStatus?: string | null; status?: string | null } | null | undefined;

/** The host's documents are approved and an admin has not suspended them. */
export function providerIsVerified(p: ProviderFlags): boolean {
  return p?.kycStatus === 'verified' && p?.status === 'active';
}

/** Whether a listing of this type, owned by this provider, shows the aangan Verified badge. */
export function isAanganVerified(type: string | null | undefined, p: ProviderFlags): boolean {
  return VERIFIED_TYPES.includes(String(type)) && providerIsVerified(p);
}

/** The same rule as SQL on a listings row, for ordering and the verified-only filter. */
export function aanganVerifiedSql(): SQL {
  return sql`(${inArray(schema.listings.type, [...VERIFIED_TYPES])} and exists (
    select 1 from ${schema.providers}
    where ${schema.providers.id} = ${schema.listings.providerId}
      and ${schema.providers.kycStatus} = 'verified'
      and ${schema.providers.status} = 'active'
  ))`;
}
