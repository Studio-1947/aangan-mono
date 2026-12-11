import { eq } from 'drizzle-orm';
import { db, schema } from '../db';

/**
 * The "I Agree" box (Terms, Privacy Policy, 18 or over) on every sign-in screen sends
 * `consent: true`. The first time it arrives we store when, as proof of when the person agreed.
 *
 * It is never required: app builds from before the box do not send it, and refusing them would
 * lock those users out. Phone OTP, Google and Apple sign-in all record it the same way.
 */
export function consentGiven(body: unknown): boolean {
  return (body as { consent?: unknown } | undefined)?.consent === true;
}

/** For a brand-new account: the time to store, or null when the box was not sent. */
export function consentAtSignup(body: unknown): string | null {
  return consentGiven(body) ? new Date().toISOString() : null;
}

/** For an existing account: stores the time once, and returns the user with it filled in. */
export async function recordTermsConsent<T extends { id: string; termsAcceptedAt: string | null }>(
  user: T,
  body: unknown,
): Promise<T> {
  if (!consentGiven(body) || user.termsAcceptedAt) return user;
  const at = new Date().toISOString();
  await db.update(schema.users).set({ termsAcceptedAt: at }).where(eq(schema.users.id, user.id));
  return { ...user, termsAcceptedAt: at };
}
