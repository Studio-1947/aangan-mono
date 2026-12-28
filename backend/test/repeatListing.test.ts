import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { compareListings, findRepeat, repeatGroups } from '../src/lib/repeatListing';
import { loginAdmin, onboardActiveProvider, registerUser } from './helpers';

const CAR = { type: 'driver', title: 'Asha Rai', location: 'Siliguri', price: 3500 };
const car = (tags: string[], extras = {}, more = {}) => ({ ...CAR, ...more, extras: { tags, ...extras } });
const STAY = { type: 'homestay', title: 'Pine View', location: 'Ghum', price: 1500, extras: { amenities: ['Hot water'] } };

describe('what counts as the same listing', () => {
  it('the same car, in whichever language it was listed', () => {
    expect(compareListings(car(['सानो गाडी', 'ठूलो गाडी (बोलेरो, इनोभा)', 'घुमाउने']), car(['छोटी गाड़ी', 'बड़ी गाड़ी (बोलेरो, इनोवा)', 'घुमाना']))).toBe('same');
    expect(compareListings(car(['Sedan: Driver + 4 passengers']), car([], { vehicle_type: 'Sedan' }))).toBe('same');
    expect(compareListings(CAR, { ...CAR, title: ' asha  rai ' })).toBe('same');
  });

  it('another car, price or service only looks alike', () => {
    expect(compareListings(car(['Small car']), car(['Big car (Bolero, Innova)']))).toBe('similar');
    expect(compareListings(CAR, { ...CAR, price: 4000 })).toBe('similar');
    expect(compareListings(STAY, { ...STAY, extras: { amenities: ['Meals'] } })).toBe('similar');
    // The same place in other words: asked about, never stopped as a full copy.
    expect(compareListings(CAR, { ...CAR, location: 'Siliguri, Matigara block' })).toBe('similar');
    expect(compareListings({ ...CAR, latitude: 26.7271, longitude: 88.3953 }, { ...CAR, location: 'सिलीगुड़ी', latitude: 26.73, longitude: 88.4 })).toBe('similar');
    expect(compareListings({ ...CAR, latitude: 26.7271, longitude: 88.3953 }, { ...CAR, location: 'Kurseong', latitude: 26.88, longitude: 88.28 })).toBeNull();
  });

  it('another type, name or place is not a match', () => {
    expect(compareListings(CAR, { ...CAR, type: 'guide' })).toBeNull();
    expect(compareListings(CAR, { ...CAR, title: 'Asha Rai (Innova)' })).toBeNull();
    expect(compareListings(STAY, { ...STAY, location: 'Mirik' })).toBeNull();
  });

  it('the number plate decides when both have one', () => {
    const a = car(['Small car'], { vehicle_number: 'WB 76 B 3293' });
    expect(compareListings(a, car(['Big car'], { vehicle_number: 'wb76b3293' }, { title: 'Other', price: 1 }))).toBe('plate');
    expect(compareListings(a, car(['Small car'], { vehicle_number: 'WB74A1234' }))).toBeNull();
  });

  it('finds the closest one, and groups copies host by host', () => {
    const own = [{ ...CAR, id: 'a', price: 9 }, { ...CAR, id: 'b' }];
    expect(findRepeat(CAR, own)).toMatchObject({ match: 'same', listing: { id: 'b' } });
    const all = [{ ...CAR, providerId: 'p1' }, { ...CAR, providerId: 'p2' }, { ...CAR, providerId: 'p1' }, { ...STAY, providerId: 'p1' }];
    expect(repeatGroups(all)).toEqual([{ exact: true, listings: [all[0], all[2]] }]);
    const plated = { ...CAR, providerId: 'p2', extras: { vehicle_number: 'WB74A1234' } };
    expect(repeatGroups([all[1], plated])).toEqual([{ exact: false, listings: [all[1], plated] }]);
  });
});

describe('adding a listing the host already has', () => {
  let token: string;
  let providerId: string;
  const add = (body: object, as = token) => request(app).post('/api/listings').set('Authorization', `Bearer ${as}`)
    .send({ description: 'A comfortable ride in the hills', ...body });
  const mine = () => db.select().from(schema.listings).where(eq(schema.listings.providerId, providerId));

  beforeEach(async () => {
    ({ token, providerId } = await onboardActiveProvider({ name: 'Asha', businessType: 'driver' }));
  });
  afterEach(() => { delete process.env.REPEAT_LISTINGS; });

  it('watch, the default, stops nobody', async () => {
    expect((await add(CAR)).status).toBe(200);
    expect((await add(CAR)).status).toBe(200);
    expect((await add({ ...CAR, repeat_check: true })).status).toBe(200);
  });

  it('warn asks clients that can show the card, and leaves older apps alone', async () => {
    process.env.REPEAT_LISTINGS = 'warn';
    const first = await add({ ...CAR, repeat_check: true });
    expect(first.status).toBe(200);
    expect((await add(CAR)).status).toBe(200);
    const res = await add({ ...CAR, repeat_check: true });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'repeat_listing', repeat: { match: 'same', needs: 'plate', listing: { id: first.body.item.id, title: 'Asha Rai' } } });
  });

  it('block refuses an older app a full copy, in words it can show, but not a look-alike', async () => {
    process.env.REPEAT_LISTINGS = 'block';
    await add(CAR);
    const res = await add(CAR);
    expect(res.status).toBe(409);
    expect(res.body.detail).toMatch(/^Name already used.*Asha Rai \(Innova\)/);
    expect((await add({ ...CAR, title: 'Asha Rai (Innova)' })).status).toBe(200);
    expect((await add({ ...CAR, price: 4000 })).status).toBe(200);
  });

  it('a like car goes up with its own number plate, and only with one', async () => {
    process.env.REPEAT_LISTINGS = 'block';
    await add(CAR);
    const again = (extras: object) => add({ ...CAR, extras, repeat_check: true, confirm_different: true });
    expect((await again({})).status).toBe(409);
    expect((await again({ vehicle_number: 'my car' })).body.code).toBe('bad_plate');
    const ok = await again({ vehicle_number: 'wb 74 a 1234' });
    expect(ok.status).toBe(200);
    expect(ok.body.item.extras.vehicle_number).toBe('WB74A1234');
    const taken = await again({ vehicle_number: 'WB74A1234' });
    expect(taken.status).toBe(409);
    expect(taken.body.repeat).toMatchObject({ match: 'plate', needs: 'plate' });
  });

  it('a look-alike goes up once the host says it is different; a like homestay needs its own name', async () => {
    process.env.REPEAT_LISTINGS = 'block';
    await add(CAR);
    const other = { ...CAR, price: 4000, repeat_check: true };
    expect((await add(other)).body.repeat.needs).toBe('confirm');
    expect((await add({ ...other, confirm_different: true })).status).toBe(200);
    await add(STAY);
    const stay = await add({ ...STAY, repeat_check: true, confirm_different: true });
    expect(stay.body.repeat.needs).toBe('name');
    expect((await add({ ...STAY, title: 'Pine View Annexe', repeat_check: true })).status).toBe(200);
  });

  it('the same form sent several times at once makes one listing', async () => {
    process.env.REPEAT_LISTINGS = 'block';
    const before = (await mine()).length;
    const out = await Promise.all([1, 2, 3, 4].map(() => add(CAR)));
    expect(out.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect((await mine()).length).toBe(before + 1);
    // One announcement in the feed too, for the one that went up.
    expect((await db.select().from(schema.hostPosts).where(eq(schema.hostPosts.providerId, providerId))).filter((p) => p.body.includes('Asha Rai'))).toHaveLength(1);
  });

  it('counts a listing the team hid, never another host\'s, and leaves edits alone', async () => {
    process.env.REPEAT_LISTINGS = 'block';
    const first = (await add(CAR)).body.item;
    await db.update(schema.listings).set({ hiddenAt: new Date().toISOString() }).where(eq(schema.listings.id, first.id));
    expect((await add(CAR)).status).toBe(409);
    const other = await onboardActiveProvider({ name: 'Bina', businessType: 'driver' });
    expect((await add(CAR, other.token)).status).toBe(200);
    const second = (await add({ ...CAR, title: 'Second car' })).body.item;
    const edit = await request(app).patch(`/api/listings/${second.id}`).set('Authorization', `Bearer ${token}`).send({ title: CAR.title });
    expect(edit.status).toBe(200);
  });

  it('the team can switch it, read the report, and add what it likes', async () => {
    const admin = await loginAdmin();
    const as = { Authorization: `Bearer ${admin}` };
    const url = '/api/admin/settings/repeat-listings';
    expect((await request(app).get(url).set(as)).body).toMatchObject({ mode: 'watch', source: 'env' });
    await add(CAR);
    await add(CAR);
    const groups = (await request(app).get('/api/admin/listings/repeats').set(as)).body.groups;
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ exact: true, provider_id: providerId, listings: [{ title: 'Asha Rai', bookings: 0, paid: false }, { title: 'Asha Rai' }] });

    expect((await request(app).put(url).set(as).send({ mode: 'loud' })).status).toBe(400);
    expect((await request(app).put(url).set(as).send({ mode: 'block' })).body).toMatchObject({ mode: 'block', source: 'admin' });
    expect((await add(CAR)).status).toBe(409);
    expect((await add({ ...CAR, provider_id: providerId }, admin)).status).toBe(200);
    expect((await request(app).put(url).set(as).send({ mode: null })).body.mode).toBe('watch');

    const { token: traveller } = await registerUser({ name: 'Traveller' });
    for (const path of [url, '/api/admin/listings/repeats']) {
      expect((await request(app).get(path).set('Authorization', `Bearer ${traveller}`)).status).toBe(403);
    }
  });
});
