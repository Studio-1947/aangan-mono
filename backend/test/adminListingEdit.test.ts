import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { loginAdmin, onboardActiveProvider } from './helpers';

/** A live guide host and their listing. */
async function hostWithListing() {
  const { token, providerId } = await onboardActiveProvider({ name: `Edit host ${Date.now()}`, businessType: 'guide' });
  const [listing] = await db.select().from(schema.listings).where(eq(schema.listings.providerId, providerId));
  return { token, providerId, listing };
}

const patch = (admin: string, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/api/admin/listings/${id}`).set('Authorization', `Bearer ${admin}`).send(body);

describe('PATCH /admin/listings/:id', () => {
  it('is for admins only', async () => {
    const { token, listing } = await hostWithListing();
    const res = await request(app).patch(`/api/admin/listings/${listing.id}`).set('Authorization', `Bearer ${token}`).send({ price: 1, asked_by: 'x' });
    expect(res.status).toBe(403);
  });

  it('changes the fields asked for and records who asked in the host notes', async () => {
    const admin = await loginAdmin();
    const { providerId, listing } = await hostWithListing();
    const res = await patch(admin, listing.id, { price: 1500, title: 'Tiger Hill sunrise walks', asked_by: 'Host on WhatsApp', request: 'please fix my price' });
    expect(res.status).toBe(200);
    expect(res.body.item.price).toBe(1500);
    expect(res.body.item.title).toBe('Tiger Hill sunrise walks');
    expect(res.body.note.text).toContain('price');
    expect(res.body.note.text).toContain('Asked by: Host on WhatsApp ("please fix my price")');

    const notes = await request(app).get(`/api/admin/providers/${providerId}/notes`).set('Authorization', `Bearer ${admin}`);
    expect(notes.status).toBe(200);
    expect(notes.body.notes[0].id).toBe(res.body.note.id);
    expect(notes.body.notes[0].listing_id).toBe(listing.id);
  });

  it('refuses a type change, unknown fields, a missing "asked by" and invalid values', async () => {
    const admin = await loginAdmin();
    const { listing } = await hostWithListing();
    expect((await patch(admin, listing.id, { type: 'homestay', asked_by: 'Host on a call' })).body.code).toBe('not_editable');
    expect((await patch(admin, listing.id, { price: 100 })).body.code).toBe('asked_by_required');
    expect((await patch(admin, listing.id, { price: -5, asked_by: 'Host on a call' })).status).toBe(400);
    expect((await patch(admin, listing.id, { title: '', asked_by: 'Host on a call' })).status).toBe(400);
    expect((await patch(admin, listing.id, { price: listing.price, asked_by: 'Host on a call' })).body.code).toBe('no_change');
    expect((await patch(admin, 'no-such-listing', { price: 1, asked_by: 'Host on a call' })).status).toBe(404);
  });

  it('hides a listing from travellers but not from its host, and shows it again', async () => {
    const admin = await loginAdmin();
    const { token, listing } = await hostWithListing();
    const hide = await patch(admin, listing.id, { hidden: true, asked_by: 'Team found a mistake' });
    expect(hide.status).toBe(200);
    expect(hide.body.item.hidden).toBe(true);

    const list = await request(app).get('/api/listings').query({ type: 'guide', limit: 200 });
    expect(list.body.items.map((i: any) => i.id)).not.toContain(listing.id);
    expect((await request(app).get(`/api/listings/${listing.id}`)).status).toBe(404);
    const own = await request(app).get(`/api/listings/${listing.id}`).set('Authorization', `Bearer ${token}`);
    expect(own.status).toBe(200);
    expect(own.body.item.not_live).toBe(true);

    const adminList = await request(app).get('/api/admin/listings').set('Authorization', `Bearer ${admin}`);
    expect(adminList.body.items.find((i: any) => i.id === listing.id).hidden).toBe(true);

    expect((await patch(admin, listing.id, { hidden: false, asked_by: 'Host on a call' })).status).toBe(200);
    expect((await request(app).get(`/api/listings/${listing.id}`)).status).toBe(200);
  });
});

describe('admin host notes', () => {
  it('adds a note any admin can read, newest first', async () => {
    const admin = await loginAdmin();
    const { providerId } = await hostWithListing();
    const add = await request(app).post(`/api/admin/providers/${providerId}/notes`).set('Authorization', `Bearer ${admin}`).send({ text: 'Called on 18 Dec, sending licence tomorrow' });
    expect(add.status).toBe(200);
    const list = await request(app).get(`/api/admin/providers/${providerId}/notes`).set('Authorization', `Bearer ${admin}`);
    expect(list.body.notes[0].text).toBe('Called on 18 Dec, sending licence tomorrow');
    expect((await request(app).post(`/api/admin/providers/${providerId}/notes`).set('Authorization', `Bearer ${admin}`).send({ text: '  ' })).status).toBe(400);
    expect((await request(app).post('/api/admin/providers/nope/notes').set('Authorization', `Bearer ${admin}`).send({ text: 'x' })).status).toBe(404);
  });
});
