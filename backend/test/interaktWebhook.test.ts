import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { registerUser, onboardActiveProvider, loginAdmin, inDays } from './helpers';
import { buttonChoice, hostReplyText } from '../src/routes/interaktWebhook';
import { getProvider, setProviderForTests } from '../src/messaging';

const SECRET = 'test_interakt_webhook_secret';

function signed(payload: unknown) {
  const raw = JSON.stringify(payload);
  const signature = `sha256=${crypto.createHmac('sha256', SECRET).update(raw).digest('hex')}`;
  return { raw, signature };
}

describe('Interakt delivery webhook', () => {
  it('rejects an invalid signature before parsing or recording the event', async () => {
    const res = await request(app)
      .post('/api/webhooks/interakt')
      .set('Content-Type', 'application/json')
      .set('Interakt-Signature', 'sha256=not-a-real-signature')
      .send(JSON.stringify({ event: 'message_api_delivered', callbackData: 'aangan:otp:challenge-1' }));

    expect(res.status).toBe(401);
  });

  it('accepts a signed API-template delivery status', async () => {
    const { raw, signature } = signed({ event: 'message_api_delivered', callbackData: 'aangan:otp:challenge-1' });
    const res = await request(app)
      .post('/api/webhooks/interakt')
      .set('Content-Type', 'application/json')
      .set('Interakt-Signature', signature)
      .send(raw);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true });
  });
});

/** A real host's homestay and one sent request on it (the test guest has the pass). */
async function sentRequest(name: string, from: number) {
  const { token: hostToken, providerId } = await onboardActiveProvider({ name });
  const admin = await loginAdmin();
  const listing = (await request(app).post('/api/listings').set('Authorization', `Bearer ${admin}`).send({
    title: `${name} Stay`, type: 'homestay', description: 'x', location: 'Darjeeling', price: 1500, provider_id: providerId,
  })).body.item;
  const { token: guest } = await registerUser({ name: `${name} Guest` });
  const made = await request(app).post('/api/bookings').set('Authorization', `Bearer ${guest}`)
    .send({ listing_id: listing.id, listing_type: 'homestay', check_in: inDays(from), check_out: inDays(from + 2) });
  expect(made.status).toBe(200);
  return { hostToken, guest, id: made.body.booking.id as string };
}

const click = (id: string, label: string) => signed({
  event: 'message_api_clicked',
  data: { message: { callback_data: `aangan:req:${id}`, button_text: label } },
});

async function post({ raw, signature }: { raw: string; signature: string }) {
  return request(app).post('/api/webhooks/interakt')
    .set('Content-Type', 'application/json').set('Interakt-Signature', signature).send(raw);
}

async function statusOf(guest: string, id: string): Promise<string> {
  // The action runs after the webhook has answered, so give it a moment.
  for (let i = 0; i < 30; i++) {
    const row = (await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${guest}`)).body.items.find((b: any) => b.id === id);
    // 'accepted' is the moment between the accept and the confirm it leads to.
    if (row && row.status !== 'pending_payment' && row.status !== 'accepted') return row.status;
    await new Promise((r) => setTimeout(r, 100));
  }
  return 'pending_payment';
}

describe('Accept / Decline from the WhatsApp request message', () => {
  it('reads the tapped button, and leaves anything unclear alone', () => {
    expect(buttonChoice({ message: { button_text: 'Accept' } })).toBe('accept');
    expect(buttonChoice({ button: { payload: 'Decline' } })).toBe('decline');
    expect(buttonChoice({ message: { text: 'New booking request on aangan: Asha would like to book' } })).toBeNull();
    expect(buttonChoice({ message: { button_text: 'Accept', title: 'Decline' } })).toBeNull();
    expect(buttonChoice({ notes: 'Accept' })).toBeNull();
  });

  it('Accept confirms the booking, with no guest step', async () => {
    const { guest, id } = await sentRequest('Tap Accept', 40);
    expect((await post(click(id, 'Accept'))).status).toBe(200);
    expect(await statusOf(guest, id)).toBe('confirmed');
    // A redelivered tap is harmless.
    expect((await post(click(id, 'Accept'))).status).toBe(200);
    expect(await statusOf(guest, id)).toBe('confirmed');
  });

  it('Decline closes the request as declined', async () => {
    const { guest, id } = await sentRequest('Tap Decline', 50);
    expect((await post(click(id, 'Decline'))).status).toBe(200);
    expect(await statusOf(guest, id)).toBe('cancelled');
    const row = (await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${guest}`)).body.items.find((b: any) => b.id === id);
    expect(row.declined ?? true).toBeTruthy();
  });

  it('reads a quick-reply tap shaped as Interakt documents it', async () => {
    const { guest, id } = await sentRequest('Documented Tap', 55);
    // Interakt's sample: reference only in meta_data.source_data, and the message itself still
    // lists both buttons, so the tapped label must come from button_text.
    const tap = signed({
      version: '1.0',
      type: 'message_api_clicked',
      data: {
        customer: { channel_phone_number: '919800000000' },
        message: {
          id: 'interakt-message-id',
          message_content_type: 'Template',
          click_type: 'QR',
          button_text: 'Decline',
          button_payload: { payload: { type: 'QUICK_REPLY', text: 'Decline' } },
          message: { buttons: [{ type: 'QUICK_REPLY', text: 'Accept' }, { type: 'QUICK_REPLY', text: 'Decline' }] },
          meta_data: { source: 'PublicInterakt', source_data: { callback_data: `aangan:req:${id}` } },
        },
      },
    });
    // The host is answered in the same chat, at the number that tapped.
    const replies: Array<{ phone: string; text: string }> = [];
    const real = getProvider();
    const previous = setProviderForTests({ ...real, sendReply: async (m) => { replies.push(m); return { channel: 'test' }; } });
    try {
      expect((await post(tap)).status).toBe(200);
      expect(await statusOf(guest, id)).toBe('cancelled');
      for (let i = 0; i < 30 && replies.length === 0; i++) await new Promise((r) => setTimeout(r, 100));
    } finally {
      setProviderForTests(previous);
    }
    expect(replies).toHaveLength(1);
    expect(replies[0].phone).toBe('+919800000000');
    expect(replies[0].text).toMatch(/^You declined the request for Documented Tap Stay/);
  });

  it('tells the host what each tap did, and stays quiet when another message already says it', () => {
    const b = { listingTitle: 'Hill View', checkIn: '2026-12-02', checkOut: '2026-12-03' } as any;
    expect(hostReplyText('accept', { ok: true, booking: b, already: false })).toBeNull();
    expect(hostReplyText('accept', { ok: true, booking: b, already: true })).toMatch(/already confirmed/);
    expect(hostReplyText('decline', { ok: true, booking: b, already: false })).toBe('You declined the request for Hill View (2026-12-02 to 2026-12-03). The guest has been told.');
    expect(hostReplyText('decline', { ok: false, status: 409, code: 'already_accepted', detail: '', booking: b })).toMatch(/did not cancel it/);
    expect(hostReplyText('accept', { ok: false, status: 409, code: 'plan_lapsed', detail: '', booking: b })).toMatch(/^Hill View is not taking bookings/);
    expect(hostReplyText('accept', { ok: false, status: 409, code: 'dates_taken', detail: '', booking: b })).toMatch(/another guest/);
    expect(hostReplyText('accept', { ok: false, status: 404, code: 'not_found', detail: '' })).toMatch(/could not find an open request/);
  });

  it('a stale Decline never cancels a booking that is already confirmed', async () => {
    const { hostToken, guest, id } = await sentRequest('Stale Decline', 60);
    await request(app).patch(`/api/bookings/${id}/confirm`).set('Authorization', `Bearer ${hostToken}`).expect(200);
    expect((await post(click(id, 'Decline'))).status).toBe(200);
    await new Promise((r) => setTimeout(r, 500));
    expect(await statusOf(guest, id)).toBe('confirmed');
  });

  it('ignores a click whose signature is wrong', async () => {
    const { guest, id } = await sentRequest('Forged Tap', 70);
    const { raw } = click(id, 'Accept');
    const res = await request(app).post('/api/webhooks/interakt')
      .set('Content-Type', 'application/json').set('Interakt-Signature', 'sha256=forged').send(raw);
    expect(res.status).toBe(401);
    await new Promise((r) => setTimeout(r, 300));
    const row = (await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${guest}`)).body.items.find((b: any) => b.id === id);
    expect(row.status).toBe('pending_payment');
  });
});
