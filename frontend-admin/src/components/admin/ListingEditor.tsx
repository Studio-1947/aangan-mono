import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '@/lib/api';
import { useAdminData } from '@/context/AdminDataContext';
import { PropertyThumb } from './Pictures';

const TYPES = [
  { id: 'homestay', label: 'Homestay', unit: 'per night' },
  { id: 'driver', label: 'Driver', unit: 'per day' },
  { id: 'guide', label: 'Guide', unit: 'per day' },
  { id: 'cafe', label: 'Cafe', unit: 'average order' },
  { id: 'shop', label: 'Local shop', unit: 'average order' },
];
const ASKED_BY = ['Host on WhatsApp', 'Host on a call', 'Host by email', 'Host in person', 'Team found a mistake'];

/** Host profile listens for this to read the host's team notes again after an edit. */
export const HOST_NOTES_EVENT = 'aangan-host-notes';

const median = (xs: number[]) => {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/**
 * Change a listing on a host's behalf: they asked on WhatsApp or a call, the team makes the change.
 * Only the fields that changed are sent, with who asked and what they asked; the server
 * (PATCH /admin/listings/:id) writes both into the host's team notes, so every admin sees who asked
 * for what. The type is not editable: it drives the listing's fields, plan and documents.
 */
export default function ListingEditor({ listing, onClose }: { listing: any; onClose: () => void }) {
  const { listings, reload } = useAdminData();
  const [f, setF] = useState({
    title: listing.title || '', type: listing.type || 'homestay', location: listing.location || '',
    price: String(listing.price ?? ''), description: listing.description || '', hidden: !!listing.hidden,
  });
  const [askedBy, setAskedBy] = useState(ASKED_BY[0]);
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const unit = TYPES.find((t) => t.id === f.type)?.unit || '';
  const usual = useMemo(() => median(listings.filter((l) => l.type === f.type).map((l) => Number(l.price) || 0)), [listings, f.type]);
  const price = Number(f.price);
  const lowPrice = usual > 0 && price > 0 && price < usual / 5;

  const changes = useMemo(() => {
    const out: Record<string, unknown> = {};
    if (f.title.trim() !== (listing.title || '')) out.title = f.title.trim();
    if (f.location.trim() !== (listing.location || '')) out.location = f.location.trim();
    if (f.price !== String(listing.price ?? '')) out.price = Number(f.price);
    if (f.description.trim() !== (listing.description || '')) out.description = f.description.trim();
    if (f.hidden !== !!listing.hidden) out.hidden = f.hidden;
    return out;
  }, [f, listing]);
  const changed = Object.keys(changes);
  const invalid = !f.title.trim() ? 'Give the listing a name.' : f.price !== '' && !(price >= 0) ? 'Price must be a number.' : '';

  const save = async () => {
    if (invalid || changed.length === 0) return;
    setBusy(true); setError('');
    try {
      await api.patch(`/admin/listings/${listing.id}`, { ...changes, asked_by: askedBy, request: request.trim() || undefined });
      window.dispatchEvent(new Event(HOST_NOTES_EVENT));
      await reload({ background: true });
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not save the change. Please try again.');
    } finally { setBusy(false); }
  };

  const input = 'w-full min-h-[42px] rounded-xl border border-[var(--line)] bg-surface px-3 text-sm text-ink outline-none focus:border-ink';
  const lab = 'text-[11px] font-semibold text-ink-soft';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="edit-h"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-surface shadow-2xl">
        <div className="sticky top-0 bg-surface flex items-center gap-3 px-5 py-4 border-b border-[var(--line)]">
          <PropertyThumb src={listing.image} type={f.type} title={f.title} size={44} className="!rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Edit on the host's request</div>
            <h2 id="edit-h" className="font-semibold text-ink truncate">{listing.title || 'Listing'}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="w-9 h-9 grid place-items-center rounded-lg text-ink-soft hover:bg-mist"><X size={18} /></button>
        </div>

        <form className="p-5 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {/* Who asked, first: every change starts from a request */}
          <div className="rounded-2xl bg-mist/60 p-3.5 grid gap-3 sm:grid-cols-[180px_1fr]">
            <label className="flex flex-col gap-1"><span className={lab}>Asked by</span>
              <select className={input} value={askedBy} onChange={(e) => setAskedBy(e.target.value)}>
                {ASKED_BY.map((a) => <option key={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1"><span className={lab}>What they asked (optional)</span>
              <input className={input} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. Raise the price for winter" />
            </label>
          </div>

          <label className="flex flex-col gap-1"><span className={lab}>Business or listing name</span>
            <input ref={first} className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {/* The type is shown, not edited: it drives the listing's fields, plan and documents. */}
            <div className="flex flex-col gap-1"><span className={lab}>Type</span>
              <span className={`${input} flex items-center bg-mist/60 text-ink-soft`}>{TYPES.find((t) => t.id === f.type)?.label || f.type}</span>
            </div>
            <label className="flex flex-col gap-1"><span className={lab}>Area</span>
              <input className={input} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="e.g. Mirik" />
            </label>
          </div>
          <label className="flex flex-col gap-1"><span className={lab}>Price in ₹ ({unit}){usual ? ` · usually ₹${usual.toLocaleString('en-IN')}` : ''}</span>
            <input className={input} inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d]/g, '') })} />
          </label>
          {lowPrice && <p className="-mt-2 text-xs text-gold-dark">This is far below the usual price for this type. Check it with the host before saving.</p>}
          <label className="flex flex-col gap-1"><span className={lab}>Description</span>
            <textarea className={`${input} py-2.5 min-h-[96px] resize-y`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </label>
          <label className="flex items-center gap-3 text-sm text-ink">
            <input type="checkbox" checked={!f.hidden} onChange={(e) => setF({ ...f, hidden: !e.target.checked })} className="w-4 h-4 accent-current" />
            Show this listing to travellers
          </label>
          {f.hidden && <p className="-mt-2 text-xs text-ink-soft">Hidden: out of search, the feed, the host's page and bookings until shown again. The host still sees it.</p>}

          <p className="text-xs text-ink-soft leading-relaxed">The host sees the change in their app. Travellers who already booked are not told. The request and the change are added to this host's team notes.</p>
          {error && <p role="alert" className="rounded-xl bg-flag/10 px-3 py-2.5 text-sm text-flag">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={busy} className="min-h-[42px] px-4 rounded-xl text-sm font-semibold text-ink hover:bg-mist">Cancel</button>
            <button type="submit" disabled={busy || !!invalid || changed.length === 0} title={invalid || (changed.length ? '' : 'Nothing changed yet')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-xl bg-primary text-primary-fg text-sm font-bold disabled:opacity-40">
              {busy && <Loader2 size={15} className="animate-spin" />} {changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
