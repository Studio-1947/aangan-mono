import { eq } from 'drizzle-orm';
import { db, schema } from '../db';

/**
 * One profile photo per person (decision 2026-11-30). Hosts kept confusing their traveller photo
 * (users.avatar) with their business photo (providers.extras.host_avatar, copied onto every
 * listing's extras), so a change to either now writes both.
 *
 * Only a business's MAIN owner is the same person as the business photo. A co-owner keeps their
 * own account photo; changing the business photo from their login changes the business's only,
 * and their own account photo never reaches the business.
 */

/** The account photo changed: the business this person owns (if any) and its listings follow. */
export async function businessFollowsAccountPhoto(userId: string, avatar: string | null): Promise<void> {
  const owned = await db.select().from(schema.providers).where(eq(schema.providers.userId, userId));
  for (const p of owned) {
    const extras = { ...(p.extras || {}) } as Record<string, unknown>;
    if ((extras.host_avatar || null) === avatar) continue;
    if (avatar) extras.host_avatar = avatar;
    else delete extras.host_avatar;
    await db.update(schema.providers).set({ extras }).where(eq(schema.providers.id, p.id));
    const listings = await db.select().from(schema.listings).where(eq(schema.listings.providerId, p.id));
    for (const l of listings) {
      const le = { ...(l.extras || {}) } as Record<string, unknown>;
      if (avatar) le.host_avatar = avatar;
      else delete le.host_avatar;
      await db.update(schema.listings).set({ extras: le }).where(eq(schema.listings.id, l.id));
    }
  }
}

/** The business photo changed: the main owner's account photo follows. */
export async function accountFollowsBusinessPhoto(ownerId: string, hostAvatar: string): Promise<void> {
  await db.update(schema.users).set({ avatar: hostAvatar || null }).where(eq(schema.users.id, ownerId));
}
