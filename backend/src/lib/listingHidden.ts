import { isNull } from 'drizzle-orm';
import { schema } from '../db';

/**
 * A listing the aangan team has hidden (admin console, PATCH /admin/listings/:id). It leaves search,
 * the feed, the host's public page and bookings exactly as a lapsed plan does, but it is its own
 * flag so the host is never told to renew a plan that is fine. The host still sees it.
 */
export function isListingHidden(l: { hiddenAt?: string | null }): boolean {
  return !!l.hiddenAt;
}

/** The public-read predicate: not hidden by the team. Used beside listingPlanVisibility(). */
export function listingShownSql() {
  return isNull(schema.listings.hiddenAt);
}
