import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { nextPhone, onboardActiveProvider } from './helpers';

/** One photo per person (lib/profilePhoto.ts, 2026-11-30): account and business photo stay equal. */

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const A = 'https://cdn.example.com/a.jpg';
const B = 'https://cdn.example.com/b.jpg';
const accountPhoto = async (token: string) => (await request(app).get('/api/auth/me').set(auth(token))).body.user.avatar;
const businessPhoto = async (token: string) => (await request(app).get('/api/providers/me').set(auth(token))).body.provider.extras.host_avatar;
const listingPhotos = async (providerId: string) =>
  (await db.select().from(schema.listings).where(eq(schema.listings.providerId, providerId))).map((l) => (l.extras as any)?.host_avatar);

describe('one profile photo', () => {
  it('copies the account photo to the business and its listings, and back', async () => {
    const host = await onboardActiveProvider({ name: 'Photo Host' });

    expect((await request(app).patch('/api/users/me').set(auth(host.token)).send({ avatar: A })).status).toBe(200);
    expect(await businessPhoto(host.token)).toBe(A);
    expect(await listingPhotos(host.providerId)).toEqual(expect.arrayContaining([A]));

    expect((await request(app).patch('/api/providers/me').set(auth(host.token)).send({ profile: { host_avatar: B } })).status).toBe(200);
    expect(await accountPhoto(host.token)).toBe(B);
    expect(await listingPhotos(host.providerId)).toEqual(expect.arrayContaining([B]));

    // A business save that sends the same photo again leaves the account alone.
    await request(app).patch('/api/users/me').set(auth(host.token)).send({ avatar: A });
    await request(app).patch('/api/providers/me').set(auth(host.token)).send({ profile: { host_avatar: A, host_bio: 'Hi' } });
    expect(await accountPhoto(host.token)).toBe(A);

    // Removing it removes the one photo.
    await request(app).patch('/api/users/me').set(auth(host.token)).send({ avatar: null });
    expect(await businessPhoto(host.token)).toBeUndefined();
  });

  it("keeps a co-owner's own photo apart from the business", async () => {
    const owner = await onboardActiveProvider({ name: 'Main Owner' });
    await request(app).patch('/api/users/me').set(auth(owner.token)).send({ avatar: A });
    const phone = nextPhone();
    await request(app).post('/api/providers/me/owners').set(auth(owner.token)).send({ phone, name: 'Sonam' });
    const co = (await request(app).post('/api/auth/otp/verify').send({ phone, otp: '123456', name: 'Sonam' })).body.token as string;

    await request(app).patch('/api/users/me').set(auth(co)).send({ avatar: B });
    expect(await businessPhoto(owner.token)).toBe(A);

    await request(app).patch('/api/providers/me').set(auth(co)).send({ profile: { host_avatar: B } });
    expect(await businessPhoto(owner.token)).toBe(B);
    expect(await accountPhoto(owner.token)).toBe(A);
  });
});
