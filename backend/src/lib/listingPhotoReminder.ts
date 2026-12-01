import { and, eq, inArray, lt } from 'drizzle-orm';
import { db, schema } from '../db';
import { log } from '../config';
import { realHostIds } from './bookingApproval';
import { addHostNotification } from './inApp';

/**
 * Hosts whose listing still has no photo hear about it: a card with a grey placeholder gets far
 * fewer taps. The first reminder comes a day after the listing was made, then every few days,
 * and it stops after a few, so no one is nagged forever. Only real hosts' listings (a providers
 * row): admin spots and older admin-authored listings have no one to tell.
 */
export const FIRST_AFTER_HOURS = 24;
export const EVERY_DAYS = 3;
export const MAX_REMINDERS = 3;
export const KIND = 'listing_photos';

/** A listing has a photo when its main image or any gallery photo is set (as the cards show it). */
export function hasPhoto(l: { image?: string | null; extras?: Record<string, any> | null }): boolean {
  if (typeof l.image === 'string' && l.image.trim()) return true;
  const imgs = l.extras?.images;
  return Array.isArray(imgs) && imgs.some((u) => typeof u === 'string' && u.trim());
}

/** Whether a reminder is due now, given the ones already sent for that listing. */
export function reminderDue(sent: string[], now: Date): boolean {
  if (sent.length >= MAX_REMINDERS) return false;
  if (!sent.length) return true;
  const last = Math.max(...sent.map((s) => new Date(s).getTime()));
  return now.getTime() - last >= EVERY_DAYS * 24 * 3600_000;
}

export async function remindMissingPhotos(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - FIRST_AFTER_HOURS * 3600_000).toISOString();
  const rows = await db.select({
    id: schema.listings.id,
    title: schema.listings.title,
    image: schema.listings.image,
    extras: schema.listings.extras,
    providerId: schema.listings.providerId,
  }).from(schema.listings).where(lt(schema.listings.createdAt, cutoff));
  const bare = rows.filter((l) => !hasPhoto(l));
  if (!bare.length) return 0;

  const hosts = await realHostIds(bare.map((l) => l.providerId));
  const mine = bare.filter((l) => hosts.has(l.providerId));
  if (!mine.length) return 0;

  const past = await db.select({ refId: schema.notifications.refId, createdAt: schema.notifications.createdAt })
    .from(schema.notifications)
    .where(and(eq(schema.notifications.kind, KIND), inArray(schema.notifications.refId, mine.map((l) => l.id))));
  // One row per person told (owner and co-owners), so count distinct send times per listing.
  const sentAt = new Map<string, Set<string>>();
  for (const p of past) {
    if (!p.refId) continue;
    const day = p.createdAt.slice(0, 13); // to the hour: one sweep's rows share it
    sentAt.set(p.refId, (sentAt.get(p.refId) || new Set()).add(day));
  }

  let sent = 0;
  for (const l of mine) {
    const times = [...(sentAt.get(l.id) || [])].map((h) => `${h}:00:00.000Z`);
    if (!reminderDue(times, now)) continue;
    await addHostNotification(l.providerId, {
      kind: KIND,
      title: 'Add photos to your listing',
      body: `${l.title} has no photos yet. Listings with photos get many more requests. Tap to add some.`,
      msg: { key: 'listing_photos_host', params: { place: l.title } },
      refId: l.id,
    });
    sent++;
  }
  if (sent) log.info(`[photos] reminded hosts about ${sent} listing(s) without photos`);
  return sent;
}

/** Runs the sweep now and every 6 hours. Never throws: a failed sweep waits for the next one. */
export function startPhotoReminders(): NodeJS.Timeout {
  const run = () => remindMissingPhotos()
    .catch((err) => log.warn(`[photos] reminder sweep failed: ${(err as Error).message}`));
  void run();
  const timer = setInterval(run, 6 * 60 * 60 * 1000);
  timer.unref();
  return timer;
}
