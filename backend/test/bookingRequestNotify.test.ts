import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';

/**
 * With host approval, a booking only moves when the host presses Accept and then the guest
 * confirms. Both of those people used to hear about it only inside the app (and the push copy
 * only reaches the mobile app), so a website host never knew a request was waiting.
 * Now the request reaches the host, and the host's yes reaches the guest, by WhatsApp.
 */

const sent: Array<{ phone: string; template: string; vars: Record<string, string>; text: string; callbackData?: string }> = [];
vi.mock('../src/messaging', async (orig) => ({
  ...(await orig<typeof import('../src/messaging')>()),
  sendNotification: vi.fn(async (msg: any) => { sent.push(msg); return { ref: 'test', channel: 'whatsapp' }; }),
}));

let app: any;
let helpers: typeof import('./helpers');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  vi.stubEnv('NOTIFY_BOOKINGS', 'true');
  vi.resetModules();
  app = (await import('../src/app')).app;
  helpers = await import('./helpers');
});

const settle = () => new Promise((r) => setTimeout(r, 300)); // the sends are not awaited by the route

describe('request and acceptance reach people outside the app', () => {
  it('messages the host about a new request, and both sides once the host accepts (which confirms)', async () => {
    const { token: hostToken, providerId } = await helpers.onboardActiveProvider({ name: 'Notify Host' });
    const admin = await helpers.loginAdmin();
    const listing = (await request(app).post('/api/listings').set(auth(admin)).send({
      title: 'Notify Homestay', type: 'homestay', description: 'x', location: 'Darjeeling', price: 1500, provider_id: providerId,
    })).body.item;
    const { token: guest } = await helpers.registerUser({ name: 'Notify Guest' });
    const [from, to] = [helpers.inDays(10), helpers.inDays(12)];

    sent.length = 0;
    const made = await request(app).post('/api/bookings').set(auth(guest)).send({
      listing_id: listing.id, listing_type: 'homestay', check_in: from, check_out: to,
    });
    expect(made.body.booking.awaiting_host).toBe(true);
    await settle();
    const toHost = sent.filter((m) => m.template === 'booking_request_host');
    expect(toHost.length).toBeGreaterThan(0);
    // Positional contract with the approved template: listing, guest, stay.
    expect(Object.keys(toHost[0].vars)).toEqual(['listing', 'guest', 'stay']);
    expect(toHost[0].vars).toMatchObject({ listing: 'Notify Homestay', guest: 'Notify Guest', stay: `${from} to ${to}` });
    // The WhatsApp Accept / Decline buttons come back with this reference (routes/interaktWebhook.ts).
    expect(toHost[0].callbackData).toBe(`aangan:req:${made.body.booking.id}`);

    sent.length = 0;
    const ok = await request(app).patch(`/api/bookings/${made.body.booking.id}/confirm`).set(auth(hostToken));
    expect(ok.body.booking.status).toBe('confirmed');
    await settle();
    // No "come back and confirm" message any more: the guest is told it is confirmed.
    expect(sent.filter((m) => m.template === 'booking_accepted_guest')).toHaveLength(0);
    const toGuest = sent.filter((m) => m.template === 'booking_confirmed_guest');
    expect(toGuest).toHaveLength(1);
    expect(toGuest[0].vars.name).toBe('Notify Guest');
    expect(sent.filter((m) => m.template === 'booking_confirmed_host').length).toBeGreaterThan(0);
  });

  it('messages a host once when their contact line and account are the same number, spelled differently', async () => {
    const { phone, providerId } = await helpers.onboardActiveProvider({ name: 'One Number Host' });
    const { db, schema } = await import('../src/db');
    const { eq } = await import('drizzle-orm');
    // The account says +91XXXXXXXXXX; the listing's contact line was typed without the +91.
    await db.update(schema.providers).set({ contactPhone: phone.replace(/^\+91/, '') }).where(eq(schema.providers.id, providerId));
    const admin = await helpers.loginAdmin();
    const listing = (await request(app).post('/api/listings').set(auth(admin)).send({
      title: 'One Number Homestay', type: 'homestay', description: 'x', location: 'Darjeeling', price: 1500, provider_id: providerId,
    })).body.item;
    const { token: guest } = await helpers.registerUser({ name: 'One Number Guest' });
    sent.length = 0;
    await request(app).post('/api/bookings').set(auth(guest)).send({
      listing_id: listing.id, listing_type: 'homestay', check_in: helpers.inDays(20), check_out: helpers.inDays(22),
    });
    await settle();
    expect(sent.filter((m) => m.template === 'booking_request_host')).toHaveLength(1);
  });

  it('sends nothing to a host for a team-run listing, which confirms at once', async () => {
    const listing = await helpers.createListing({ title: 'Team Spot Notify' });
    const { token: guest } = await helpers.registerUser({ name: 'Spot Notify Guest' });
    sent.length = 0;
    await request(app).post('/api/bookings').set(auth(guest)).send({ listing_id: listing.id, listing_type: listing.type, check_in: helpers.inDays(10) });
    await settle();
    expect(sent.filter((m) => m.template === 'booking_request_host')).toHaveLength(0);
  });
});
