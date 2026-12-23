import { useEffect, useState } from 'react';
import { Loader2, Smartphone } from 'lucide-react';

import api from '@/lib/api';

const errText = (e: any, fallback: string) => e?.response?.data?.detail || fallback;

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
export default function AppReleaseCard() {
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

  const input = 'mt-1 w-full min-h-[42px] rounded-xl border border-[var(--line)] bg-surface px-3 py-2 text-sm font-normal text-ink outline-none focus:border-ink';
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Counted as the server counts them (lib/appRelease.ts): lines trimmed, blank lines dropped.
  const tidyNotes = form.release_notes.split('\n').map((l) => l.trim()).filter(Boolean);
  const noteChars = tidyNotes.join('\n').length;
  const notesTooLong = noteChars > NOTES_MAX || tidyNotes.length > NOTES_MAX_LINES;

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-surface p-6 h-full" data-testid="app-release">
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
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary text-primary-fg font-bold disabled:opacity-50"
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
