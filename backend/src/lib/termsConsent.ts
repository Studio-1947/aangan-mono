import { eq } from 'drizzle-orm';
import { db, schema } from '../db';

type UserRow = typeof schema.users.$inferSelect;

/**
 * Saves when someone ticked "I Agree" (Terms, Privacy Policy, 18 or older), as proof of when they
 * agreed. Every sign-in uses it: phone code, Google and Apple.
 *
 * `consent` is what the request sent; only a real `true` counts. The first date is kept, so signing
 * in again never moves it. It is not required: app builds from before the box do not send it, and
 * refusing them would lock those people out.
 */
export async function recordTermsConsent(user: UserRow, consent: unknown): Promise<UserRow> {
  if (consent !== true || user.termsAcceptedAt) return user;
  const termsAcceptedAt = new Date().toISOString();
  await db.update(schema.users).set({ termsAcceptedAt }).where(eq(schema.users.id, user.id));
  return { ...user, termsAcceptedAt };
}
