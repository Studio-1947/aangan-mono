import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { app } from '../src/app';
import { db, schema } from '../src/db';
import { registerUser } from './helpers';

/** The notifications list does not flood (2026-11-30): clear one, clear all, old read ones drop off. */

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

async function note(userId: string, opts: { created?: string; read?: boolean } = {}) {
  const id = uuidv4();
  const created = opts.created ?? new Date().toISOString();
  await db.insert(schema.notifications).values({
    id, userId, kind: 'booking_request', title: 'New booking request', body: 'Someone asked to book.',
    refId: uuidv4(), createdAt: created, readAt: opts.read ? created : null,
  });
  return id;
}
const list = async (token: string) => (await request(app).get('/api/notifications').set(auth(token))).body;

describe('clearing notifications', () => {
  it('clears one, keeps the row hidden, and cannot clear someone else\'s', async () => {
    const me = await registerUser({ name: 'Clear One' });
    const other = await registerUser({ name: 'Someone Else' });
    const a = await note(me.user.id);
    const b = await note(me.user.id);

    expect((await request(app).post(`/api/notifications/${a}/clear`).set(auth(me.token))).status).toBe(200);
    const after = await list(me.token);
    expect(after.items.map((n: any) => n.id)).toEqual([b]);
    expect(after.unread_count).toBe(1);
    // Hidden, not deleted: the reminder jobs still see it.
    const [row] = await db.select().from(schema.notifications).where(eq(schema.notifications.id, a));
    expect(row.clearedAt).toBeTruthy();
    expect(row.readAt).toBeTruthy();

    expect((await request(app).post(`/api/notifications/${b}/clear`).set(auth(other.token))).status).toBe(404);
  });

  it('clears all at once', async () => {
    const me = await registerUser({ name: 'Clear All' });
    await note(me.user.id);
    await note(me.user.id, { read: true });
    const res = await request(app).post('/api/notifications/clear-all').set(auth(me.token));
    expect(res.body.cleared).toBe(2);
    expect(await list(me.token)).toMatchObject({ items: [], unread_count: 0 });
  });

  it('drops read ones after 30 days, keeps unread ones', async () => {
    const me = await registerUser({ name: 'Old Notes' });
    const oldRead = await note(me.user.id, { created: daysAgo(40), read: true });
    const oldUnread = await note(me.user.id, { created: daysAgo(40) });
    const recentRead = await note(me.user.id, { created: daysAgo(5), read: true });
    const ids = (await list(me.token)).items.map((n: any) => n.id);
    expect(ids).toEqual(expect.arrayContaining([oldUnread, recentRead]));
    expect(ids).not.toContain(oldRead);
  });
});
