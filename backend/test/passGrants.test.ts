import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { registerUser, loginAdmin, inDays } from './helpers';
import { LIFETIME_SUPPORT_EXPIRY } from '../src/config';
import { newExpiry } from '../src/lib/passGrants';

/**
 * The team giving an aangan pass by hand (admin → Users → aangan pass). It is the same pass a
 * payment sets, with a record of who gave it and why, and no payment row.
 */

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const DAY = 24 * 60 * 60 * 1000;

async function expiryOf(userId: string) {
  const [u] = await db.select({ e: schema.users.supportExpiresAt }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return u?.e ?? null;
}

describe('admin gives an aangan pass', () => {
  it('gives 30 days to someone without a pass, records it, tells them, and writes no payment', async () => {
    const admin = await loginAdmin();
    const { token, user } = await registerUser({ name: 'Gift Guest', paySupport: false });
    expect(await expiryOf(user.id)).toBeNull();

    const res = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'days', days: 30, reason: 'Poster winner at Mirik' });
    expect(res.status).toBe(200);
    const until = Date.parse(res.body.support_expires_at);
    expect(until - Date.now()).toBeGreaterThan(29 * DAY);
    expect(until - Date.now()).toBeLessThan(31 * DAY);
    expect(res.body.grant).toMatchObject({ action: 'grant', days: 30, previousExpiresAt: null, reason: 'Poster winner at Mirik' });

    // The pass works like a paid one: their own profile says so.
    const me = await request(app).get('/api/auth/me').set(auth(token));
    expect(Date.parse(me.body.supportExpiresAt ?? me.body.user?.supportExpiresAt)).toBe(until);

    const feed = (await request(app).get('/api/notifications').set(auth(token))).body.items;
    const note = feed.find((n: any) => n.kind === 'pass_granted');
    expect(note).toBeTruthy();
    // The team's reason is internal.
    expect(note.body).not.toContain('Mirik');

    const payments = await db.select().from(schema.payments).where(eq(schema.payments.userId, user.id));
    expect(payments).toHaveLength(0);

    const history = await request(app).get(`/api/admin/users/${user.id}/pass-grants`).set(auth(admin));
    expect(history.body.items).toHaveLength(1);
  });

  it('adds days on top of a running pass', async () => {
    const admin = await loginAdmin();
    const { user } = await registerUser({ name: 'Paid Then Gifted' }); // has a paid pass
    const before = Date.parse((await expiryOf(user.id))!);
    const res = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'days', days: 10, reason: 'Sorry for the outage' });
    expect(res.status).toBe(200);
    expect(Date.parse(res.body.support_expires_at) - before).toBe(10 * DAY);
  });

  it('sets an end date, and refuses one that would shorten the pass', async () => {
    const admin = await loginAdmin();
    const { user } = await registerUser({ name: 'Dated Gift', paySupport: false });
    const until = inDays(60);
    const ok = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'until', until, reason: 'Partner staff' });
    expect(ok.status).toBe(200);
    expect(ok.body.support_expires_at).toBe(new Date(`${until}T23:59:59.999+05:30`).toISOString());

    const shorter = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'until', until: inDays(20), reason: 'Partner staff' });
    expect(shorter.status).toBe(409);
    expect(shorter.body.code).toBe('until_earlier');
  });

  it('gives a lifetime pass, and refuses more time on top of it', async () => {
    const admin = await loginAdmin();
    const { user } = await registerUser({ name: 'Lifetime Gift', paySupport: false });
    const res = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'lifetime', reason: 'Founding host family' });
    expect(res.status).toBe(200);
    expect(res.body.support_expires_at).toBe(LIFETIME_SUPPORT_EXPIRY);
    const again = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin))
      .send({ kind: 'days', days: 5, reason: 'Again' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('already_lifetime');
  });

  it('ends a running pass, and refuses when none is running', async () => {
    const admin = await loginAdmin();
    const { token, user } = await registerUser({ name: 'Ended Pass' });
    const end = await request(app).post(`/api/admin/users/${user.id}/pass/end`).set(auth(admin)).send({ reason: 'Given by mistake' });
    expect(end.status).toBe(200);
    expect(Date.parse((await expiryOf(user.id))!)).toBeLessThanOrEqual(Date.now());
    const feed = (await request(app).get('/api/notifications').set(auth(token))).body.items;
    expect(feed.some((n: any) => n.kind === 'pass_ended')).toBe(true);

    const twice = await request(app).post(`/api/admin/users/${user.id}/pass/end`).set(auth(admin)).send({ reason: 'Again' });
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe('no_active_pass');
  });

  it('needs a reason and a valid choice', async () => {
    const admin = await loginAdmin();
    const { user } = await registerUser({ name: 'Bad Input', paySupport: false });
    const post = (body: any) => request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(admin)).send(body);
    expect((await post({ kind: 'days', days: 30 })).body.code).toBe('bad_reason');
    expect((await post({ kind: 'days', days: 0, reason: 'Fine reason' })).body.code).toBe('bad_days');
    expect((await post({ kind: 'until', until: '2026-02-31', reason: 'Fine reason' })).body.code).toBe('bad_until');
    expect((await post({ kind: 'forever', reason: 'Fine reason' })).body.code).toBe('bad_kind');
    expect(await expiryOf(user.id)).toBeNull();
  });

  it('is for admins only', async () => {
    const { token, user } = await registerUser({ name: 'Self Gifter', paySupport: false });
    const res = await request(app).post(`/api/admin/users/${user.id}/pass`).set(auth(token))
      .send({ kind: 'lifetime', reason: 'I deserve it' });
    expect(res.status).toBe(403);
    expect((await request(app).get(`/api/admin/users/${user.id}/pass-grants`).set(auth(token))).status).toBe(403);
    expect(await expiryOf(user.id)).toBeNull();
  });

  it('refuses an end date in the past', () => {
    const r = newExpiry(null, { kind: 'until', until: '2020-01-01' }, new Date());
    expect(r.ok).toBe(false);
  });
});
