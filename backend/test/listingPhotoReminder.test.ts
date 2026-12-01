import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { hasPhoto, reminderDue, remindMissingPhotos, MAX_REMINDERS, EVERY_DAYS, KIND } from '../src/lib/listingPhotoReminder';
import { onboardActiveProvider, loginAdmin } from './helpers';

/** Hosts whose listing has no photo get a reminder a day later, then every few days, a few times. */
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

async function bareListing(name: string, image = '') {
  const { providerId } = await onboardActiveProvider({ name });
  const admin = await loginAdmin();
  const res = await request(app).post('/api/listings').set(auth(admin)).send({
    title: `${name} car`, type: 'driver', description: 'x', location: 'Mirik', price: 2500, provider_id: providerId, image,
  });
  const id = res.body.item.id as string;
  await db.update(schema.listings).set({ image, extras: {}, createdAt: ago(48) }).where(eq(schema.listings.id, id));
  return id;
}
const reminders = async (id: string) => db.select().from(schema.notifications)
  .where(and(eq(schema.notifications.kind, KIND), eq(schema.notifications.refId, id)));

describe('listing photo reminder', () => {
  it('knows a photo from the main image or the gallery', () => {
    expect(hasPhoto({ image: '', extras: {} })).toBe(false);
    expect(hasPhoto({ image: '  ', extras: { images: [''] } })).toBe(false);
    expect(hasPhoto({ image: 'a.jpg', extras: {} })).toBe(true);
    expect(hasPhoto({ image: '', extras: { images: ['b.jpg'] } })).toBe(true);
  });

  it('spaces reminders out and stops after a few', () => {
    const now = new Date();
    expect(reminderDue([], now)).toBe(true);
    expect(reminderDue([ago(24)], now)).toBe(false);
    expect(reminderDue([ago(EVERY_DAYS * 24 + 1)], now)).toBe(true);
    expect(reminderDue(Array.from({ length: MAX_REMINDERS }, (_, i) => ago((i + 1) * 100 * 24)), now)).toBe(false);
  });

  it('tells the host once per round, and not about a listing with photos', async () => {
    const bare = await bareListing('Photoless Pema');
    const shown = await bareListing('Pictured Pasang', 'https://example.org/car.jpg');
    await remindMissingPhotos();
    expect((await reminders(bare)).length).toBe(1);
    expect((await reminders(shown)).length).toBe(0);
    // A second sweep the same day sends nothing more.
    await remindMissingPhotos();
    expect((await reminders(bare)).length).toBe(1);
  });
});
