import { desc, eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db, schema } from '../db';
import { LIFETIME_SUPPORT_EXPIRY, log } from '../config';
import { extendedExpiry } from './referrals';
import { isSupportActive } from './support';
import { addInAppNotification } from './inApp';

/**
 * The aangan team giving someone an aangan pass by hand, or ending one (admin → Users → a
 * traveller → aangan pass). Added 2026-11-30 at the owner's request; the only admin is the owner.
 *
 * A given pass is the same thing as a paid one: users.support_expires_at, the field payments and
 * referrals already set, so everything a pass does (free request sending, the badge) works the
 * same and nothing new reads it. What is new is the pass_grants row written with every change, and
 * that no payment row is written, so revenue and GST never count a free pass.
 */

export const MAX_GRANT_DAYS = 3650;
export const REASON_MIN = 3;
export const REASON_MAX = 300;

export type GrantInput =
  | { kind: 'days'; days: number }
  | { kind: 'until'; until: string }
  | { kind: 'lifetime' };

type Fail = { ok: false; status: number; code: string; detail: string };
const fail = (status: number, code: string, detail: string): Fail => ({ ok: false, status, code, detail });

/** A YYYY-MM-DD read as the end of that day in India, where the pass is used. */
function endOfIndianDay(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // A real calendar day: 2026-02-31 would otherwise roll over into March.
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  return new Date(`${date}T23:59:59.999+05:30`);
}

/** Checks the request body. */
export function readGrantInput(body: any): { ok: true; input: GrantInput; reason: string } | Fail {
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
    return fail(400, 'bad_reason', `Write a reason of ${REASON_MIN} to ${REASON_MAX} characters`);
  }
  switch (body?.kind) {
    case 'days': {
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > MAX_GRANT_DAYS) {
        return fail(400, 'bad_days', `Days must be a whole number from 1 to ${MAX_GRANT_DAYS}`);
      }
      return { ok: true, input: { kind: 'days', days }, reason };
    }
    case 'until': {
      if (typeof body.until !== 'string' || !endOfIndianDay(body.until)) {
        return fail(400, 'bad_until', 'Pick an end date (YYYY-MM-DD)');
      }
      return { ok: true, input: { kind: 'until', until: body.until }, reason };
    }
    case 'lifetime':
      return { ok: true, input: { kind: 'lifetime' }, reason };
    default:
      return fail(400, 'bad_kind', 'Choose days, an end date or lifetime');
  }
}

/**
 * The new end of the pass. Time is only ever added: days go on top of a pass that is still running
 * (the referral rule), and an end date earlier than the pass already runs is refused rather than
 * quietly shortening a pass someone paid for. Ending a pass is a separate, explicit action.
 */
export function newExpiry(existing: string | null, input: GrantInput, now: Date): { ok: true; expiresAt: string } | Fail {
  const lifetime = !!existing && Date.parse(existing) >= Date.parse(LIFETIME_SUPPORT_EXPIRY);
  if (lifetime) return fail(409, 'already_lifetime', 'This person already has a lifetime pass');
  if (input.kind === 'lifetime') return { ok: true, expiresAt: LIFETIME_SUPPORT_EXPIRY };
  if (input.kind === 'days') return { ok: true, expiresAt: extendedExpiry(existing, input.days, now) };
  const until = endOfIndianDay(input.until)!;
  if (until.getTime() <= now.getTime()) return fail(400, 'until_past', 'The end date must be in the future');
  const current = existing ? Date.parse(existing) : NaN;
  if (!Number.isNaN(current) && current >= until.getTime()) {
    return fail(409, 'until_earlier', 'The pass already runs past that date. Use End pass to stop it early.');
  }
  return { ok: true, expiresAt: until.toISOString() };
}

/** "31 December 2026", or "lifetime". */
export function passEndText(expiresAt: string): string {
  if (Date.parse(expiresAt) >= Date.parse(LIFETIME_SUPPORT_EXPIRY)) return 'lifetime';
  return new Date(expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

type GrantRow = typeof schema.passGrants.$inferSelect;
export type GrantResult = { ok: true; supportExpiresAt: string; grant: GrantRow } | Fail;

async function lockUser(tx: any, userId: string) {
  const [user] = await tx.select({ id: schema.users.id, role: schema.users.role, supportExpiresAt: schema.users.supportExpiresAt })
    .from(schema.users).where(eq(schema.users.id, userId)).for('update').limit(1);
  return user as { id: string; role: string; supportExpiresAt: string | null } | undefined;
}

export async function grantPass(userId: string, input: GrantInput, reason: string, adminId: string, now = new Date()): Promise<GrantResult> {
  const out = await db.transaction(async (tx) => {
    // Locked, so a payment settling the same moment either lands first and is extended, or after.
    const user = await lockUser(tx, userId);
    if (!user) return fail(404, 'not_found', 'User not found');
    if (user.role === 'admin') return fail(400, 'admin', 'Admins do not need a pass');
    const next = newExpiry(user.supportExpiresAt, input, now);
    if (!next.ok) return next;
    await tx.update(schema.users).set({ supportExpiresAt: next.expiresAt }).where(eq(schema.users.id, userId));
    const [grant] = await tx.insert(schema.passGrants).values({
      id: uuidv4(),
      userId,
      action: 'grant',
      days: input.kind === 'days' ? input.days : null,
      previousExpiresAt: user.supportExpiresAt,
      newExpiresAt: next.expiresAt,
      reason,
      grantedBy: adminId,
      createdAt: now.toISOString(),
    }).returning();
    return { ok: true as const, supportExpiresAt: next.expiresAt, grant };
  });
  if (out.ok) {
    const until = passEndText(out.supportExpiresAt);
    log.info(`[pass] admin ${adminId} gave user ${userId} a pass until ${out.supportExpiresAt}`);
    // The reason is the team's own note; the person is told only what they got.
    await addInAppNotification(userId, {
      kind: 'pass_granted',
      title: 'aangan pass added',
      body: until === 'lifetime'
        ? 'The aangan team added a lifetime aangan pass to your account. Sending requests is free.'
        : `The aangan team added an aangan pass to your account, valid until ${until}. Sending requests is free.`,
      msg: { key: until === 'lifetime' ? 'pass_granted_lifetime' : 'pass_granted', params: { until } },
    });
  }
  return out;
}

/** Stops a running pass now, paid or given. Refused when no pass is running. */
export async function endPass(userId: string, reason: string, adminId: string, now = new Date()): Promise<GrantResult> {
  const out = await db.transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) return fail(404, 'not_found', 'User not found');
    if (!isSupportActive(user, now)) return fail(409, 'no_active_pass', 'This person has no running pass');
    const ended = now.toISOString();
    await tx.update(schema.users).set({ supportExpiresAt: ended }).where(eq(schema.users.id, userId));
    const [grant] = await tx.insert(schema.passGrants).values({
      id: uuidv4(),
      userId,
      action: 'end',
      days: null,
      previousExpiresAt: user.supportExpiresAt,
      newExpiresAt: ended,
      reason,
      grantedBy: adminId,
      createdAt: ended,
    }).returning();
    return { ok: true as const, supportExpiresAt: ended, grant };
  });
  if (out.ok) {
    log.info(`[pass] admin ${adminId} ended user ${userId}'s pass`);
    await addInAppNotification(userId, {
      kind: 'pass_ended',
      title: 'aangan pass ended',
      body: 'The aangan team ended the aangan pass on your account. Write to us from Help if this looks wrong.',
      msg: { key: 'pass_ended' },
    });
  }
  return out;
}

export async function passHistory(userId: string): Promise<GrantRow[]> {
  return db.select().from(schema.passGrants).where(eq(schema.passGrants.userId, userId))
    .orderBy(desc(schema.passGrants.createdAt));
}
