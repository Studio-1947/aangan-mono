/**
 * Site-wide switches for the admin panel (Overview tab). See lib/siteSettings.ts.
 *
 *   GET /admin/settings/maintenance   whether the website shows "Under maintenance", and why
 *   PUT /admin/settings/maintenance   { enabled: true | false } to set it, { enabled: null } to go
 *                                     back to the server's .env default
 *   GET /admin/settings/app-release   the mobile app's release policy (lib/appRelease.ts)
 *   PUT /admin/settings/app-release   { min_version, latest_version, latest_build, release_notes }
 *                                     to set it, { reset: true } to go back to the .env default
 *   GET /admin/settings/repeat-listings   what happens when a host adds a listing they already have
 *   PUT /admin/settings/repeat-listings   { mode: off | watch | warn | block }, or null for the .env default
 */
import { Router, Request, Response } from 'express';

import { log } from '../config';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { maintenanceState, repeatListingState, setMaintenance, setRepeatListingMode } from '../lib/siteSettings';
import { REPEAT_MODES } from '../lib/repeatListing';
import { appReleaseState, parseAppRelease, setAppRelease } from '../lib/appRelease';

const router = Router();
const admin = [authenticateToken, requireAdmin];
const writeLimit = rateLimiter(20, 60_000, 'admin_settings');

router.get('/admin/settings/maintenance', ...admin, async (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json(await maintenanceState());
});

router.put('/admin/settings/maintenance', ...admin, writeLimit, async (req: Request, res: Response) => {
  const enabled = req.body?.enabled;
  if (enabled !== true && enabled !== false && enabled !== null) {
    return res.status(400).json({ detail: 'enabled must be true, false or null' });
  }
  const state = await setMaintenance(enabled, req.user.id);
  log.warn(`[admin-settings] admin=${req.user.id} set maintenance=${enabled === null ? 'env default' : enabled} -> now ${state.enabled ? 'ON' : 'OFF'}`);
  res.json(state);
});

router.get('/admin/settings/app-release', ...admin, async (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json(await appReleaseState());
});

router.put('/admin/settings/app-release', ...admin, writeLimit, async (req: Request, res: Response) => {
  if (req.body?.reset === true) {
    const state = await setAppRelease(null, req.user.id);
    log.warn(`[admin-settings] admin=${req.user.id} reset the app release policy to the .env default`);
    return res.json(state);
  }
  const parsed = parseAppRelease(req.body);
  if ('error' in parsed) return res.status(400).json({ detail: parsed.error });
  const state = await setAppRelease(parsed.release, req.user.id);
  const r = parsed.release;
  log.warn(`[admin-settings] admin=${req.user.id} set app release min=${r.min_version} latest=${r.latest_version} build=${r.latest_build ?? '-'}`);
  res.json(state);
});

router.get('/admin/settings/repeat-listings', ...admin, async (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json(await repeatListingState());
});

router.put('/admin/settings/repeat-listings', ...admin, writeLimit, async (req: Request, res: Response) => {
  const mode = req.body?.mode;
  if (mode !== null && !REPEAT_MODES.includes(mode)) {
    return res.status(400).json({ detail: `mode must be one of ${REPEAT_MODES.join(', ')}, or null` });
  }
  const state = await setRepeatListingMode(mode, req.user.id);
  log.warn(`[admin-settings] admin=${req.user.id} set repeat_listings=${mode ?? 'env default'} -> now ${state.mode}`);
  res.json(state);
});

export default router;
