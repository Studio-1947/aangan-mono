import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

import api from '@/lib/api';

type Mode = 'off' | 'watch' | 'warn' | 'block';
type State = { mode: Mode; source: 'admin' | 'env'; env_default: Mode; updated_at: string | null };
type Row = { id: string; title: string; type: string; location: string; price: number; created_at: string; hidden: boolean; paid: boolean; bookings: number };
type Group = { exact: boolean; provider_id: string; business_name: string; listings: Row[] };

const MODES: { value: Mode; label: string; says: string }[] = [
  { value: 'off', label: 'Off', says: 'Nothing is checked.' },
  { value: 'watch', label: 'Watch', says: 'Nobody is stopped. Repeats are only written to the server log and shown in the list below.' },
  { value: 'warn', label: 'Warn', says: 'The website and new app versions show the host their listing and ask first. Older app versions are not stopped.' },
  { value: 'block', label: 'Block', says: 'As Warn, and older app versions cannot add a full copy either.' },
];

const errText = (e: any, fallback: string) => e?.response?.data?.detail || fallback;

/**
 * What happens when a host adds a listing they already have (backend lib/repeatListing.ts), and the
 * listings that look like copies now. The list only shows; hiding or deleting is done on the host's page.
 */
export default function RepeatListingsCard() {
  const [state, setState] = useState<State | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.get('/admin/settings/repeat-listings')
      .then(({ data }) => setState(data))
      .catch((e) => setMessage(errText(e, 'Could not read the setting.')));
  }, []);

  const set = async (mode: Mode) => {
    const pick = MODES.find((m) => m.value === mode)!;
    if (!window.confirm(`Set repeat listings to "${pick.label}"? ${pick.says}`)) return;
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.put('/admin/settings/repeat-listings', { mode });
      setState(data);
    } catch (e) {
      setMessage(errText(e, 'That did not work. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  };

  const load = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.get('/admin/listings/repeats');
      setGroups(data.groups);
    } catch (e) {
      setMessage(errText(e, 'Could not read the listings.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-surface p-6 flex flex-col gap-4" data-testid="repeat-listings">
      <div>
        <h3 className="font-display font-bold text-lg text-ink">Repeat listings</h3>
        <p className="text-sm text-ink-soft mt-2 leading-relaxed">
          When a host adds a listing they already have. The same name alone is always allowed. Your team can add any listing.
        </p>
      </div>
      {state && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Repeat listings mode">
            {MODES.map((m) => (
              <button key={m.value} type="button" aria-pressed={state.mode === m.value} disabled={busy || state.mode === m.value} onClick={() => set(m.value)}
                className={`min-h-[44px] px-5 rounded-xl text-sm font-bold ${state.mode === m.value ? 'bg-primary text-primary-fg' : 'border border-[var(--line)] bg-surface text-ink hover:bg-mist disabled:opacity-50'}`}
                data-testid={`repeat-mode-${m.value}`}>
                {m.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-ink" data-testid="repeat-says">{MODES.find((m) => m.value === state.mode)?.says}</p>
        </>
      )}
      <button type="button" onClick={load} disabled={busy} data-testid="repeat-load"
        className="w-fit inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl border border-[var(--line)] bg-surface text-sm font-bold text-ink hover:bg-mist disabled:opacity-50">
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Find repeats now
      </button>
      {message && <div className="text-xs font-bold text-flag" role="alert">{message}</div>}
      {groups && (groups.length === 0
        ? <p className="text-sm text-ink-soft">No host has the same listing twice.</p>
        : (
          <ul className="flex flex-col gap-3" data-testid="repeat-groups">
            {groups.map((g) => (
              <li key={g.listings[0].id} className="rounded-xl border border-[var(--line)] p-4 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/hosts/${g.provider_id}`} className="font-bold text-ink underline">{g.business_name || 'Host'}</Link>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${g.exact ? 'bg-gold/20 text-gold-dark' : 'bg-pine/10 text-pine-dark'}`}>
                    {g.exact ? 'Has a full copy' : 'Look alike'}
                  </span>
                </div>
                {g.listings.map((l) => (
                  <p key={l.id} className="text-sm text-ink-soft">
                    <span className="text-ink font-semibold">{l.title}</span> · {l.type} · {l.location} · ₹{l.price.toLocaleString('en-IN')} · added {new Date(l.created_at).toLocaleString('en-IN')}
                    {' '}· {l.bookings} {l.bookings === 1 ? 'booking' : 'bookings'}{l.paid ? ' · paid plan' : ''}{l.hidden ? ' · hidden' : ''}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
