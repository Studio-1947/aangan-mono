import { useEffect, useState } from 'react';
import { Loader2, Power } from 'lucide-react';

import api from '@/lib/api';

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
export default function MaintenanceSwitch() {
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
    <div className="rounded-2xl border border-[var(--line)] bg-surface p-6 h-full" data-testid="maintenance-switch">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h3 className="font-display font-bold text-lg text-ink">Website maintenance</h3>
            {state && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${on ? 'bg-gold/20 text-gold-dark' : 'bg-pine/10 text-pine-dark'}`}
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
