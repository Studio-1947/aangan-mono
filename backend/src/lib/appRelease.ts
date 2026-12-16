/**
 * The mobile app's release policy, set from the admin panel (Overview tab, "Mobile app release"),
 * stored in `app_settings` under one key, as the maintenance switch is (lib/siteSettings.ts).
 *
 * - min_version: below it the app blocks with "Update aangan to continue".
 * - latest_version / latest_build: the newest release on the stores. An app below it offers the
 *   update with the release notes. The build number tells two releases with the same version
 *   name apart (the store's versionCode / build number).
 * - release_notes: what changed in latest_version, one change per line, shown in the app's
 *   "Update available" and "What's new" sheets.
 *
 * The server's .env (APP_MIN_VERSION, APP_LATEST_VERSION, APP_LATEST_BUILD, APP_RELEASE_NOTES)
 * is the default; the admin's choice overrides it until they reset it.
 */
import { eq } from 'drizzle-orm';

import { db, schema } from '../db';
import { appReleaseEnvDefault, log } from '../config';

const KEY = 'app_release';
const CACHE_MS = 5_000;

export const RELEASE_NOTES_MAX = 600;
export const RELEASE_NOTES_MAX_LINES = 8;

export interface AppRelease {
  min_version: string;
  latest_version: string;
  latest_build: number | null;
  release_notes: string;
}

export interface AppReleaseState extends AppRelease {
  /** 'admin' when the panel set it; 'env' when it comes from the server's .env. */
  source: 'admin' | 'env';
  env_default: AppRelease;
  updated_at: string | null;
  updated_by: string | null;
}

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** Compares dotted versions numerically: -1, 0 or 1 (the app's src/lib/appVersion.ts). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Checks and tidies what the admin sent. Returns the release, or the reason it is refused. */
export function parseAppRelease(body: unknown): { release: AppRelease } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const min = typeof b.min_version === 'string' ? b.min_version.trim() : '';
  const latest = typeof b.latest_version === 'string' ? b.latest_version.trim() : '';
  if (!VERSION.test(min) || !VERSION.test(latest)) {
    return { error: 'Versions must look like 1.2.3.' };
  }
  if (compareVersions(min, latest) > 0) {
    return { error: 'The oldest allowed version cannot be newer than the latest version.' };
  }
  let build: number | null = null;
  if (b.latest_build !== null && b.latest_build !== undefined && b.latest_build !== '') {
    const n = typeof b.latest_build === 'number' ? b.latest_build : Number(String(b.latest_build).trim());
    if (!Number.isInteger(n) || n < 1 || n > 2_100_000_000) {
      return { error: 'The build number must be a whole number, like 26121501.' };
    }
    build = n;
  }
  if (b.release_notes !== undefined && b.release_notes !== null && typeof b.release_notes !== 'string') {
    return { error: 'Release notes must be text.' };
  }
  const lines = String(b.release_notes ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const notes = lines.join('\n');
  if (notes.length > RELEASE_NOTES_MAX) {
    return { error: `Release notes can be at most ${RELEASE_NOTES_MAX} characters.` };
  }
  if (lines.length > RELEASE_NOTES_MAX_LINES) {
    return { error: `Release notes can have at most ${RELEASE_NOTES_MAX_LINES} lines.` };
  }
  return { release: { min_version: min, latest_version: latest, latest_build: build, release_notes: notes } };
}

type Row = typeof schema.appSettings.$inferSelect;
let cached: { at: number; row: Row | null } | null = null;

/** For tests: forget the cached row. */
export function resetAppReleaseCache(): void {
  cached = null;
}

async function releaseRow(): Promise<Row | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.row;
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, KEY)).limit(1);
  cached = { at: Date.now(), row: row ?? null };
  return cached.row;
}

export async function appReleaseState(): Promise<AppReleaseState> {
  const envDefault = appReleaseEnvDefault();
  const fallback: AppReleaseState = { ...envDefault, source: 'env', env_default: envDefault, updated_at: null, updated_by: null };
  let row: Row | null;
  try {
    row = await releaseRow();
  } catch (err) {
    // The .env default is the safe answer: the app must still start if this read fails.
    log.error(`[appRelease] could not read the release policy: ${(err as Error).message}`);
    return fallback;
  }
  // A stored value that no longer passes the checks is ignored rather than served.
  const parsed = row ? parseAppRelease(row.value) : null;
  if (!row || !parsed || 'error' in parsed) return fallback;
  return { ...parsed.release, source: 'admin', env_default: envDefault, updated_at: row.updatedAt, updated_by: row.updatedBy };
}

/** Saves the admin's release policy; null removes it, so the .env default applies again. */
export async function setAppRelease(release: AppRelease | null, by: string): Promise<AppReleaseState> {
  if (release === null) {
    await db.delete(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  } else {
    const now = new Date().toISOString();
    await db.insert(schema.appSettings)
      .values({ key: KEY, value: release, updatedAt: now, updatedBy: by })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value: release, updatedAt: now, updatedBy: by } });
  }
  cached = null;
  return appReleaseState();
}
