import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { onboardActiveProvider } from './helpers';
import { isAanganVerified } from '../src/lib/aanganVerified';

/** An active host of this type, with documents approved or not, and the id of their listing. */
async function host(type: string, verified: boolean) {
  const { providerId } = await onboardActiveProvider({ name: `AV ${type} ${verified ? 'yes' : 'no'} ${Date.now()}`, businessType: type });
  if (verified) await db.update(schema.providers).set({ kycStatus: 'verified' }).where(eq(schema.providers.id, providerId));
  const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.providerId, providerId));
  return { providerId, listingId: listing.id };
}

describe('aangan Verified rule', () => {
  it('is for homestays, drivers and guides with a verified, active host only', () => {
    const ok = { kycStatus: 'verified', status: 'active' };
    expect(isAanganVerified('homestay', ok)).toBe(true);
    expect(isAanganVerified('driver', ok)).toBe(true);
    expect(isAanganVerified('guide', ok)).toBe(true);
    expect(isAanganVerified('shop', ok)).toBe(false);
    expect(isAanganVerified('cafe', ok)).toBe(false);
    expect(isAanganVerified('guide', { kycStatus: 'verified', status: 'suspended' })).toBe(false);
    expect(isAanganVerified('guide', { kycStatus: 'pending', status: 'active' })).toBe(false);
  });
});

describe('GET /listings and aangan Verified', () => {
  it('lists verified guides before unverified ones, even when the unverified one is older', async () => {
    const older = await host('guide', false);
    const newer = await host('guide', true);
    const res = await request(app).get('/api/listings').query({ type: 'guide', limit: 200 });
    expect(res.status).toBe(200);
    const items: any[] = res.body.items;
    const firstUnverified = items.findIndex((i) => !i.aangan_verified);
    const lastVerified = items.map((i) => i.aangan_verified).lastIndexOf(true);
    expect(lastVerified).toBeGreaterThanOrEqual(0);
    if (firstUnverified >= 0) expect(lastVerified).toBeLessThan(firstUnverified);
    const at = (id: string) => items.findIndex((i) => i.id === id);
    expect(at(newer.listingId)).toBeGreaterThanOrEqual(0);
    if (at(older.listingId) >= 0) expect(at(newer.listingId)).toBeLessThan(at(older.listingId));
  });

  it('verified=1 keeps only aangan Verified listings', async () => {
    const yes = await host('guide', true);
    const no = await host('guide', false);
    const res = await request(app).get('/api/listings').query({ type: 'guide', verified: '1', limit: 200 });
    expect(res.status).toBe(200);
    const ids = res.body.items.map((i: any) => i.id);
    expect(ids).toContain(yes.listingId);
    expect(ids).not.toContain(no.listingId);
    expect(res.body.items.every((i: any) => i.aangan_verified)).toBe(true);
    expect(res.body.total).toBe(res.body.items.length);
  });

  it('a verified shop keeps provider_verified but carries no aangan Verified badge and is left out of verified=1', async () => {
    const shop = await host('shop', true);
    const one = await request(app).get(`/api/listings/${shop.listingId}`);
    expect(one.body.item.provider_verified).toBe(true);
    expect(one.body.item.aangan_verified).toBe(false);
    const res = await request(app).get('/api/listings').query({ type: 'shop', verified: '1', limit: 200 });
    expect(res.body.items.map((i: any) => i.id)).not.toContain(shop.listingId);
  });
});
