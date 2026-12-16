import { useEffect, useState } from 'react';
import { Database, Loader2, Power, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';

import api from '@/lib/api';

interface OverviewTabProps {
  stats: Record<string, any> | null;
  onSeed: () => Promise<void>;
}

type Maintenance = {
  enabled: boolean;
  source: 'admin' | 'env';
  env_default: boolean;
  updated_at: string | null;
};

const errText = (e: any, fallback: string) => e?.response?.data?.detail || fallback;

/**
 * The website's "Under maintenance" switch (backend lib/siteSettings.ts). The admin's choice beats
 * the server's MAINTENANCE .env value until it is reset; the Android app and this panel keep
 * working either way.
 */
function MaintenanceSwitch() {
  const [state, setState] = useState<Maintenance | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.get('/admin/settings/maintenance')
      .then(({ data }) => setState(data))
      .catch((e) => setMessage(errText(e, 'Could not read the maintenance switch.')));
  }, []);

  const set = async (enabled: boolean | null, confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.put('/admin/settings/maintenance', { enabled });
      setState(data);
    } catch (e) {
      setMessage(errText(e, 'That did not work. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  };

  const on = !!state?.enabled;
  return (
    <div className="mist-panel p-6" data-testid="maintenance-switch">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h3 className="font-display font-bold text-lg text-ink">Website maintenance</h3>
            {state && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${on ? 'bg-flag/10 text-flag' : 'bg-pine/10 text-pine'}`}
                data-testid="maintenance-state">
                {on ? 'ON' : 'OFF'}
              </span>
            )}
          </div>
          <p className="text-sm text-ink-soft mt-2 leading-relaxed">
            {on
              ? 'Visitors to the website see the "Under maintenance" screen instead of any page.'
              : 'The website is open to everyone.'}{' '}
            The Android app and this admin panel keep working either way. Open tabs pick up a change within about two minutes.
          </p>
          {state && (
            <p className="text-xs text-ink-soft mt-1">
              {state.source === 'admin'
                ? `Set from this panel${state.updated_at ? ` on ${new Date(state.updated_at).toLocaleString()}` : ''}. The server default is ${state.env_default ? 'on' : 'off'}.`
                : `Following the server default (MAINTENANCE in .env: ${state.env_default ? 'on' : 'off'}).`}
            </p>
          )}
        </div>
        {state && (
          <div className="flex flex-col items-stretch gap-2 shrink-0">
            <button
              onClick={() => set(!on, on
                ? 'Turn maintenance OFF? The website opens to everyone again.'
                : 'Turn maintenance ON? Every visitor to the website will see the "Under maintenance" screen.')}
              disabled={busy}
              className={`py-3 px-5 rounded-xl text-white font-bold btn-hover flex items-center justify-center gap-2 disabled:opacity-50 ${on ? 'bg-pine' : 'bg-flag'}`}
              data-testid="maintenance-toggle"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Power size={16} />}
              {on ? 'Turn maintenance off' : 'Turn maintenance on'}
            </button>
            {state.source === 'admin' && state.env_default !== on && (
              <button
                onClick={() => set(null, `Go back to the server default? Maintenance will be ${state.env_default ? 'ON' : 'OFF'}.`)}
                disabled={busy}
                className="text-xs font-bold text-ink-soft hover:text-ink disabled:opacity-50"
              >
                Use server default ({state.env_default ? 'on' : 'off'})
              </button>
            )}
          </div>
        )}
      </div>
      {message && <div className="text-xs font-bold text-flag mt-3">{message}</div>}
    </div>
  );
}

type AppRelease = {
  min_version: string;
  latest_version: string;
  latest_build: number | null;
  release_notes: string;
};

type AppReleaseState = AppRelease & {
  source: 'admin' | 'env';
  env_default: AppRelease;
  updated_at: string | null;
};

/** The backend's limits (lib/appRelease.ts), shown so the admin is not surprised by a refusal. */
const NOTES_MAX = 600;
const NOTES_MAX_LINES = 8;

/**
 * The mobile app's release policy (backend lib/appRelease.ts), served to the app by
 * GET /api/app/version. The app offers an update with these notes when it is older than the latest
 * version (or build), and blocks below the oldest allowed version. The admin's values beat the
 * server's .env until they are reset.
 */
function AppReleaseCard() {
  const [state, setState] = useState<AppReleaseState | null>(null);
  const [form, setForm] = useState({ min_version: '', latest_version: '', latest_build: '', release_notes: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const fill = (s: AppReleaseState) => {
    setState(s);
    setForm({
      min_version: s.min_version,
      latest_version: s.latest_version,
      latest_build: s.latest_build ? String(s.latest_build) : '',
      release_notes: s.release_notes,
    });
  };

  useEffect(() => {
    api.get('/admin/settings/app-release')
      .then(({ data }) => fill(data))
      .catch((e) => setMessage(errText(e, 'Could not read the app release settings.')));
  }, []);

  const send = async (body: object, confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.put('/admin/settings/app-release', body);
      fill(data);
    } catch (e) {
      setMessage(errText(e, 'That did not work. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  };

  const save = () => send(
    form,
    `Save? Phones on a version older than ${form.latest_version || '?'} will be offered the update`
      + `${form.min_version && form.min_version !== '0.0.0' ? `, and phones older than ${form.min_version} will have to update before they can use the app` : ''}. `
      + 'Only save once the release is live on the store.',
  );

  const input = 'mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-normal text-ink';
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Counted as the server counts them (lib/appRelease.ts): lines trimmed, blank lines dropped.
  const tidyNotes = form.release_notes.split('\n').map((l) => l.trim()).filter(Boolean);
  const noteChars = tidyNotes.join('\n').length;
  const notesTooLong = noteChars > NOTES_MAX || tidyNotes.length > NOTES_MAX_LINES;

  return (
    <div className="mist-panel p-6" data-testid="app-release">
      <h3 className="font-display font-bold text-lg text-ink">Mobile app release</h3>
      <p className="text-sm text-ink-soft mt-2 leading-relaxed">
        After a new version is live on Google Play, set it here with what changed. Phones on an older version are offered
        the update with these notes, and see them once more after updating. Phones older than the oldest allowed version
        must update before they can use the app. Phones pick up a change within about a minute.
      </p>
      {state && (
        <p className="text-xs text-ink-soft mt-1">
          {state.source === 'admin'
            ? `Set from this panel${state.updated_at ? ` on ${new Date(state.updated_at).toLocaleString()}` : ''}. The server default is ${state.env_default.latest_version}.`
            : 'Following the server default (APP_LATEST_VERSION and the other APP_ values in .env).'}
        </p>
      )}
      {state && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="text-xs font-bold text-ink-soft">
            Latest version
            <input className={input} value={form.latest_version} onChange={set('latest_version')} placeholder="e.g. 1.1.1"
              inputMode="decimal" maxLength={14} data-testid="app-release-latest" />
          </label>
          <label className="text-xs font-bold text-ink-soft">
            Latest build number (optional)
            <input className={input} value={form.latest_build} onChange={set('latest_build')} placeholder="e.g. 26121501"
              inputMode="numeric" maxLength={10} data-testid="app-release-build" />
          </label>
          <label className="text-xs font-bold text-ink-soft">
            Oldest allowed version
            <input className={input} value={form.min_version} onChange={set('min_version')} placeholder="e.g. 1.1.0"
              inputMode="decimal" maxLength={14} data-testid="app-release-min" />
          </label>
          <label className="text-xs font-bold text-ink-soft md:col-span-3">
            What&apos;s new, one change per line
            <textarea className={`${input} resize-none`} rows={4} value={form.release_notes} onChange={set('release_notes')}
              placeholder={'e.g. Fixed a crash when typing in a form\nUpdate without leaving the app'}
              data-testid="app-release-notes" />
            <span className={`mt-1 block text-[11px] font-normal ${notesTooLong ? 'text-flag' : ''}`} data-testid="app-release-notes-count">
              {noteChars}/{NOTES_MAX} characters, {tidyNotes.length}/{NOTES_MAX_LINES} lines
            </span>
          </label>
          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            <button onClick={save} disabled={busy || notesTooLong}
              className="py-3 px-5 rounded-xl text-white font-bold btn-hover flex items-center justify-center gap-2 disabled:opacity-50 bg-pine"
              data-testid="app-release-save">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Smartphone size={16} />}
              Save release
            </button>
            {state.source === 'admin' && (
              <button
                onClick={() => send({ reset: true }, `Go back to the server default? The latest version will be ${state.env_default.latest_version}.`)}
                disabled={busy}
                className="text-xs font-bold text-ink-soft hover:text-ink disabled:opacity-50"
                data-testid="app-release-reset"
              >
                Use server default ({state.env_default.latest_version})
              </button>
            )}
          </div>
        </div>
      )}
      {message && <div className="text-xs font-bold text-flag mt-3" data-testid="app-release-error">{message}</div>}
    </div>
  );
}

/**
 * OverviewTab displays business statistics conversions and development tools, the website's
 * maintenance switch and the mobile app's release.
 */
export default function OverviewTab({ stats, onSeed }: OverviewTabProps) {
  const usersCount = stats?.users || 0;
  const providersCount = stats?.providers || 0;
  // Live business listings, not every row (spots, events, drafts and hosts not live are left out).
  const listingsCount = stats?.active_services ?? stats?.listings ?? 0;
  const bookingsCount = stats?.bookings || 0;


  // Compute metrics safely to avoid NaN division errors
  const providerRate = usersCount > 0 ? Math.round((providersCount / usersCount) * 100) : 0;
  const bookingsPerService = listingsCount > 0 ? (bookingsCount / listingsCount).toFixed(1) : '0';
  // Bookings whose fee was paid, over bookings (host plans and passes are payments too, but not bookings).
  const paidBookings = stats?.paid_bookings ?? 0;
  const paymentRate = bookingsCount > 0 ? Math.min(100, Math.round((paidBookings / bookingsCount) * 100)) : 0;

  return (
    <div className="space-y-6">
      <MaintenanceSwitch />
      <AppReleaseCard />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Insights Block */}
        <div className="mist-panel p-6">
          <h3 className="font-display font-bold text-lg text-ink mb-4">Quick Insights</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Business Conversion Rate</span>
              <span className="text-sm font-bold text-ink">{providerRate}%</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Bookings per Active Service</span>
              <span className="text-sm font-bold text-ink">{bookingsPerService}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Paid Bookings Rate</span>
              <span className="text-sm font-bold text-ink">{paymentRate}%</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Active aangan passes</span>
              <span className="text-sm font-bold text-ink" data-testid="stat-active-passes">{stats?.active_passes ?? 0}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Travellers who set up their profile</span>
              <span className="text-sm font-bold text-ink">{stats?.traveller_profiles ?? 0}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--line)]">
              <span className="text-sm text-ink-soft">Comments on host posts</span>
              <span className="text-sm font-bold text-ink">{stats?.post_comments ?? 0}</span>
            </div>
            <Link to="/feedback" className="flex justify-between items-center py-2 hover:text-flag" data-testid="stat-open-feedback">
              <span className="text-sm text-ink-soft">Open feedback (travellers + hosts)</span>
              <span className="text-sm font-bold text-flag">{stats?.open_feedback ?? 0} →</span>
            </Link>
            <Link to="/deliveries" className="flex justify-between items-center py-2 border-t border-[var(--line)] hover:text-flag" data-testid="stat-open-deliveries">
              <span className="text-sm text-ink-soft">Home delivery requests waiting for a place</span>
              <span className="text-sm font-bold text-flag">{stats?.open_deliveries ?? 0} →</span>
            </Link>
          </div>
        </div>

        {/* Database Seeding Utility */}
        <div className="mist-panel p-6">
          <h3 className="font-display font-bold text-lg text-ink mb-4">System Utilities</h3>
          <p className="text-sm text-ink-soft mb-6 leading-relaxed">
            Use the seed button below to repopulate the environment with default testing services, homestays, spots, and driver listings.
          </p>
          <button
            onClick={onSeed}
            className="w-full py-3 rounded-xl bg-flag text-white font-bold btn-hover flex items-center justify-center gap-2"
          >
            <Database size={16} /> Seed Sample Content
          </button>
        </div>
      </div>
    </div>
  );
}
