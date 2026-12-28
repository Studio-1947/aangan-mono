import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';

// Google sign-in is off without a client ID, and config.ts reads it once at import.
vi.hoisted(() => {
  process.env.GOOGLE_WEB_CLIENT_ID = 'test-google-client';
});

// A stand-in for Google: the "token" is the claims themselves, as JSON.
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken({ idToken }: { idToken: string }) {
      return { getPayload: () => JSON.parse(idToken) };
    }
  },
}));

import { app } from '../src/app';
import { db, schema } from '../src/db';

const EMAIL = 'guest@example.com';
const idToken = JSON.stringify({ sub: 'google-user-1', email: EMAIL, name: 'Pema Lepcha' });
const signIn = (extra: Record<string, unknown> = {}) => request(app).post('/api/auth/google').send({ idToken, ...extra });
const agreedAt = async () => (await db.select().from(schema.users).where(eq(schema.users.email, EMAIL)))[0].termsAcceptedAt;

describe('Google sign-in', () => {
  it('saves when a new user ticked I Agree, and keeps that first date', async () => {
    expect((await signIn({ consent: true })).status).toBe(200);
    const first = await agreedAt();
    expect(first).toBeTruthy();

    expect((await signIn({ consent: true })).status).toBe(200);
    expect(await agreedAt()).toBe(first);
  });

  it('signs in without consent (older apps), and saves it when an existing user agrees later', async () => {
    expect((await signIn()).status).toBe(200);
    expect(await agreedAt()).toBeNull();
    // Only a real true counts.
    expect((await signIn({ consent: 'true' })).status).toBe(200);
    expect(await agreedAt()).toBeNull();

    expect((await signIn({ consent: true })).status).toBe(200);
    expect(await agreedAt()).toBeTruthy();
  });

  it('creates the account on the side it was started from', async () => {
    const res = await signIn({ role: 'provider', consent: true });
    expect(res.body.user.role).toBe('provider');
  });
});
