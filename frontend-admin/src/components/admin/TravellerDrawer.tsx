import { useEffect, useState } from 'react';
import { Gift, Loader2, Medal, X } from 'lucide-react';
import api from '@/lib/api';

/**
 * One traveller in full: the profile from the board's "Profile Setup" (WhatsApp, gender, age,
 * address, places, foods, type, diet), the aangan pass, and the dashboard they see (points,
 * awards, travel totals) from GET /admin/users/:id/dashboard.
 */
const LABELS: Record<string, string> = {
  female: 'Female', male: 'Male', other: 'Other', prefer_not: 'Prefer not to say',
  solo: 'Solo', couple: 'Couple', family: 'Family', friends: 'Friends', business: 'Work trip', backpacker: 'Backpacker',
  veg: 'Veg', non_veg: 'Non-veg', vegan: 'Vegan',
  // Places (the app's vibe ids) and foods, as the traveller saw them.
  nature: 'Nature & wildlife', food: 'Local food', treks: 'Treks & sunrise', culture: 'Culture & heritage', photo: 'Photo spots', shopping: 'Shopping local',
  momo: 'Momo', thukpa: 'Thukpa', nepali_thali: 'Nepali thali', tea: 'Darjeeling tea', coffee: 'Coffee', bakery: 'Bakery',
  street_food: 'Street food', chinese: 'Chinese', tibetan: 'Tibetan', continental: 'Continental', bengali: 'Bengali', sweets: 'Sweets',
};
const nice = (v: string | null | undefined) => (v ? LABELS[v] || v.replace(/_/g, ' ') : '—');

const AWARD_TITLES: Record<string, string> = {
  first_trip: 'First trip', homestay_explorer: 'Homestay explorer', cafe_hopper: 'Cafe hopper', local_supporter: 'Local supporter',
  road_tripper: 'Road tripper', storyteller: 'Storyteller', connector: 'Connector', pass_holder: 'Pass holder', profile_complete: 'All set',
};

const LIFETIME_YEAR = 9999;
const passEnd = (iso: string) => (new Date(iso).getFullYear() >= LIFETIME_YEAR ? 'Lifetime' : new Date(iso).toLocaleDateString());

/**
 * Give or end an aangan pass by hand (POST /admin/users/:id/pass, /pass/end). The same pass a
 * payment sets, with no payment; every change is recorded with the reason and listed below it.
 */
function PassControls({ userId, expiresAt, onChanged }: { userId: string; expiresAt: string | null; onChanged: (next: string) => void }) {
  const [mode, setMode] = useState<null | 'give' | 'end'>(null);
  const [kind, setKind] = useState<'days' | 'until' | 'lifetime'>('days');
  const [days, setDays] = useState('30');
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<any[] | null>(null);
  const input = 'mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-normal text-ink';
  const active = !!expiresAt && Date.parse(expiresAt) > Date.now();
  const lifetime = !!expiresAt && new Date(expiresAt).getFullYear() >= LIFETIME_YEAR;

  const loadHistory = () => api.get(`/admin/users/${userId}/pass-grants`)
    .then(({ data }) => setHistory(data.items)).catch(() => setHistory([]));
  useEffect(() => { loadHistory(); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setMode(null); setReason(''); setError(''); setKind('days'); setDays('30'); setUntil(''); };
  const ready = reason.trim().length >= 3
    && !(mode === 'give' && kind === 'until' && !until)
    && !(mode === 'give' && kind === 'days' && !(Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 3650));
  const submit = async () => {
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      const body = { kind, reason: reason.trim(), ...(kind === 'days' ? { days: Number(days) } : kind === 'until' ? { until } : {}) };
      const { data } = mode === 'end'
        ? await api.post(`/admin/users/${userId}/pass/end`, { reason: reason.trim() })
        : await api.post(`/admin/users/${userId}/pass`, body);
      onChanged(data.support_expires_at);
      reset();
      loadHistory();
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3" data-testid="pass-controls">
      {!mode && (
        <div className="flex flex-wrap gap-2">
          {!lifetime && (
            <button type="button" onClick={() => setMode('give')} data-testid="pass-give"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-primary-fg text-sm font-bold btn-hover">
              <Gift size={14} /> Give pass
            </button>
          )}
          {active && (
            <button type="button" onClick={() => setMode('end')} data-testid="pass-end"
              className="px-4 py-2 rounded-full border border-[var(--line)] text-sm font-bold text-flag hover:bg-mist">
              End pass
            </button>
          )}
        </div>
      )}

      {mode && (
        <div className="grid gap-3 rounded-xl border border-[var(--line)] p-4">
          {mode === 'give' ? (
            <>
              <label className="text-xs font-bold text-ink-soft">
                How long
                <select className={input} value={kind} onChange={(e) => setKind(e.target.value as 'days' | 'until' | 'lifetime')} data-testid="pass-kind">
                  <option value="days">A number of days</option>
                  <option value="until">Until a date</option>
                  <option value="lifetime">Lifetime</option>
                </select>
              </label>
              {kind === 'days' && (
                <label className="text-xs font-bold text-ink-soft">
                  Days
                  <input className={input} type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} data-testid="pass-days" />
                  <span className="mt-1 block text-[11px] font-normal">{active ? 'Added on top of the pass they have now.' : 'Starts today.'} 365 is one year.</span>
                </label>
              )}
              {kind === 'until' && (
                <label className="text-xs font-bold text-ink-soft">
                  Last day of the pass
                  <input className={input} type="date" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="pass-until" />
                </label>
              )}
            </>
          ) : (
            <p className="text-sm text-ink">The pass stops now{expiresAt ? ` (it ran until ${passEnd(expiresAt)})` : ''}. Nothing is refunded. They are told in the app.</p>
          )}
          <label className="block">
            <span className="text-xs font-semibold text-ink-soft">Reason, for the team's record (they do not see it)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} data-testid="pass-reason"
              placeholder={mode === 'end' ? 'e.g. Given to the wrong account' : 'e.g. Poster contest winner, Mirik'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[var(--line)] bg-white outline-none text-ink text-sm resize-none focus:ring-2 focus:ring-pine/20 transition-all" />
          </label>
          {error && <div className="p-3 rounded-xl bg-flag/10 border border-flag/20 text-sm text-flag font-semibold" role="alert" data-testid="pass-error">{error}</div>}
          <div className="flex items-center justify-end gap-3">
            <button type="button" onClick={reset} disabled={busy}
              className="px-4 py-2 rounded-full text-sm font-bold text-ink-soft hover:bg-mist disabled:opacity-50 transition-colors">
              Cancel
            </button>
            <button type="button" onClick={submit} disabled={busy || !ready} data-testid="pass-confirm"
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-white text-sm font-bold btn-hover disabled:opacity-50 disabled:cursor-not-allowed ${mode === 'end' ? 'bg-flag' : 'bg-primary !text-primary-fg'}`}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : null}
              {mode === 'end' ? 'End pass' : 'Give pass'}
            </button>
          </div>
        </div>
      )}

      {!!history?.length && (
        <div className="mt-3" data-testid="pass-history">
          <div className="text-xs font-semibold text-ink-soft">Given or ended by the team</div>
          {history.map((g) => (
            <div key={g.id} className="py-2 border-b border-[var(--line)] text-xs text-ink-soft">
              <span className="font-semibold text-ink">
                {g.action === 'end' ? 'Ended' : g.days ? `+${g.days} days`
                  : passEnd(g.newExpiresAt) === 'Lifetime' ? 'Lifetime' : `Until ${passEnd(g.newExpiresAt)}`}
              </span>
              {' · '}{new Date(g.createdAt).toLocaleDateString()} · {g.reason}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TravellerDrawer({ user, onClose, onChanged }: { user: any; onClose: () => void; onChanged?: () => void }) {
  const [dash, setDash] = useState<any>(null);
  const [error, setError] = useState('');
  // The pass as it is now: starts from the list row and follows any change made here.
  const [passExpires, setPassExpires] = useState<string | null>(user.supportExpiresAt ?? null);

  useEffect(() => {
    let live = true;
    api.get(`/admin/users/${user.id}/dashboard`)
      .then(({ data }) => live && setDash(data))
      .catch((e) => live && setError(e?.response?.data?.detail || 'Could not load the dashboard'));
    return () => { live = false; };
  }, [user.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const age = user.birthYear ? new Date().getFullYear() - user.birthYear : null;
  const passUntil = passExpires ? new Date(passExpires) : null;
  const passActive = !!passUntil && passUntil.getTime() > Date.now();
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-2 border-b border-[var(--line)] text-sm">
      <span className="text-ink-soft">{label}</span>
      <span className="font-semibold text-ink text-right">{value}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={user.name} data-testid="traveller-drawer">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <aside className="relative w-full max-w-md h-full bg-white shadow-2xl overflow-y-auto p-6">
        <div className="flex items-start gap-3">
          <div className="w-14 h-14 rounded-full overflow-hidden bg-mist text-ink grid place-items-center font-bold text-xl flex-shrink-0">
            {user.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : (user.name || '?').charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-display font-extrabold text-xl text-ink truncate">{user.name}</div>
            <div className="text-xs text-ink-soft">{user.phone} · joined {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-full hover:bg-mist"><X size={18} /></button>
        </div>

        <h3 className="mt-6 text-xs font-bold uppercase tracking-widest text-ink-soft">Profile</h3>
        {row('WhatsApp', user.whatsapp || 'Same as phone / not set')}
        {row('Email', user.email || '—')}
        {row('Gender', nice(user.gender))}
        {row('Age', age ?? '—')}
        {row('Address', user.address ? `${user.address}${user.pincode ? ` · ${user.pincode}` : ''}` : (user.pincode || '—'))}
        {row('Type of traveller', nice(user.travellerType))}
        {row('Food preference', nice(user.diet))}
        {row('Places they love', user.interests?.length ? user.interests.map(nice).join(', ') : '—')}
        {row('Foods they like', user.likedFoods?.length ? user.likedFoods.map(nice).join(', ') : '—')}

        <h3 className="mt-6 text-xs font-bold uppercase tracking-widest text-ink-soft">aangan pass</h3>
        {row('Status', passActive ? <span className="text-pine">Active</span> : passExpires ? 'Lapsed' : 'Never taken')}
        {passUntil && row(passActive ? 'Valid until' : 'Ended', passUntil.getFullYear() >= LIFETIME_YEAR ? 'Lifetime' : passUntil.toLocaleDateString())}
        {user.role !== 'admin' && (
          <PassControls userId={user.id} expiresAt={passExpires} onChanged={(next) => { setPassExpires(next); onChanged?.(); }} />
        )}

        <h3 className="mt-6 text-xs font-bold uppercase tracking-widest text-ink-soft">Dashboard</h3>
        {error ? <p className="py-3 text-sm text-flag">{error}</p> : !dash ? (
          <div className="py-6 text-center text-ink-soft"><Loader2 className="inline animate-spin" size={18} /></div>
        ) : (
          <>
            {row('Aangan Points', dash.points.toLocaleString('en-IN'))}
            {row('Trips taken', dash.totals.trips)}
            {row('Homestays stayed', dash.totals.homestays)}
            {row('Cafes visited', dash.totals.cafes)}
            {row('Local shops', dash.totals.shops)}
            {row('Reviews written', dash.totals.reviews)}
            {row('Friends referred', dash.referrals.joined)}
            {row('Profile', dash.profile.complete ? 'Complete' : `Missing: ${dash.profile.missing.join(', ')}`)}
            <div className="mt-3 flex flex-wrap gap-2">
              {dash.awards.map((a: any) => (
                <span key={a.id} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${a.earned ? 'bg-gold/20 text-gold-dark' : 'bg-mist text-ink-soft'}`}>
                  <Medal size={12} /> {AWARD_TITLES[a.id] || a.id}{!a.earned && a.goal > 1 ? ` ${a.progress}/${a.goal}` : ''}
                </span>
              ))}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
