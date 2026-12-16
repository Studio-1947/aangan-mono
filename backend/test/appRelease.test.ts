import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { parseAppRelease, resetAppReleaseCache } from '../src/lib/appRelease';
import { loginAdmin, registerUser } from './helpers';

const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const version = async () => (await request(app).get('/api/app/version')).body;
const url = '/api/admin/settings/app-release';

/** The admin panel's "Mobile app release" card, served to the app by GET /api/app/version. */
describe('app release policy', () => {
  beforeEach(async () => {
    resetAppReleaseCache();
    // Start every test from the .env default: no admin choice stored.
    await request(app).put(url).set(as(await loginAdmin())).send({ reset: true });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetAppReleaseCache();
  });

  it('is admin only', async () => {
    const { token } = await registerUser({ name: 'Not Admin' });
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).get(url).set(as(token))).status).toBe(403);
    const put = await request(app).put(url).set(as(token)).send({ min_version: '9.0.0', latest_version: '9.0.0' });
    expect(put.status).toBe(403);
    expect((await version()).min_version).not.toBe('9.0.0');
  });

  it('serves the .env default until an admin chooses', async () => {
    vi.stubEnv('APP_MIN_VERSION', '1.0.0');
    vi.stubEnv('APP_LATEST_VERSION', '1.1.1');
    vi.stubEnv('APP_LATEST_BUILD', '26121501');
    vi.stubEnv('APP_RELEASE_NOTES', 'Fixed a crash | Faster photos');
    const admin = await loginAdmin();
    const state = await request(app).get(url).set(as(admin));
    expect(state.body).toMatchObject({ source: 'env', min_version: '1.0.0', latest_version: '1.1.1', latest_build: 26121501 });
    expect(await version()).toMatchObject({
      min_version: '1.0.0',
      latest_version: '1.1.1',
      latest_build: 26121501,
      release_notes: 'Fixed a crash\nFaster photos',
    });
  });

  it('serves what the admin saved, and goes back to the .env default on reset', async () => {
    vi.stubEnv('APP_MIN_VERSION', '1.0.0');
    vi.stubEnv('APP_LATEST_VERSION', '1.0.0');
    const admin = await loginAdmin();
    const saved = await request(app).put(url).set(as(admin)).send({
      min_version: '1.1.0',
      latest_version: '1.2.0',
      latest_build: '26121501',
      release_notes: '  Update without leaving the app \r\n\r\nWhat\'s new after each update ',
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ source: 'admin', latest_build: 26121501, env_default: { latest_version: '1.0.0' } });
    expect(saved.body.updated_at).toEqual(expect.any(String));
    expect(await version()).toMatchObject({
      min_version: '1.1.0',
      latest_version: '1.2.0',
      latest_build: 26121501,
      release_notes: "Update without leaving the app\nWhat's new after each update",
      android_url: expect.stringContaining('io.aangan.app'),
    });

    const reset = await request(app).put(url).set(as(admin)).send({ reset: true });
    expect(reset.body).toMatchObject({ source: 'env', latest_version: '1.0.0', release_notes: '' });
    expect((await version()).latest_version).toBe('1.0.0');
  });

  it('refuses a release it could not serve, and changes nothing', async () => {
    const admin = await loginAdmin();
    const bad = [
      { min_version: '1.1', latest_version: '1.2.0' },
      { min_version: '1.3.0', latest_version: '1.2.0' },
      { min_version: '1.0.0', latest_version: '1.2.0', latest_build: 'abc' },
      { min_version: '1.0.0', latest_version: '1.2.0', latest_build: 0 },
      { min_version: '1.0.0', latest_version: '1.2.0', release_notes: 'x'.repeat(601) },
      { min_version: '1.0.0', latest_version: '1.2.0', release_notes: Array(9).fill('line').join('\n') },
    ];
    for (const body of bad) {
      const res = await request(app).put(url).set(as(admin)).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await request(app).get(url).set(as(admin))).body.source).toBe('env');
  });
});

describe('parseAppRelease', () => {
  it('allows no build number and no notes', () => {
    expect(parseAppRelease({ min_version: '1.0.0', latest_version: '1.0.0', latest_build: '' })).toEqual({
      release: { min_version: '1.0.0', latest_version: '1.0.0', latest_build: null, release_notes: '' },
    });
  });

  it('compares versions by number, not as text', () => {
    expect('release' in parseAppRelease({ min_version: '1.9.0', latest_version: '1.10.0' })).toBe(true);
  });
});
