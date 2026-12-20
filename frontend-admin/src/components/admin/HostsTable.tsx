import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, MessageCircle, Pencil, Phone, Plus } from 'lucide-react';
import { useAdminData } from '@/context/AdminDataContext';
import { bookingState, typeLabel } from '@/lib/insights';
import { Avatar, PropertyThumb } from './Pictures';
import ListingEditor from './ListingEditor';

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Live', cls: 'bg-pine/10 text-pine-dark' },
  pending: { label: 'Not live yet', cls: 'bg-gold/15 text-gold-dark' },
  suspended: { label: 'Suspended', cls: 'bg-flag/10 text-flag' },
};
const PAGE = 20;
const digits = (p?: string | null) => String(p || '').replace(/\D/g, '').slice(-10);

/**
 * Every host with their businesses side by side: who they are, how to reach them, each business
 * (photo, kind, area, price, requests) with Edit for changes the host asks for, and the host's
 * status with Suspend / Make live.
 */
export default function HostsTable({ hosts, total, search }: { hosts: any[]; total?: number; search?: ReactNode }) {
  const { listings, bookings, toggleProviderStatus } = useAdminData();
  const [editing, setEditing] = useState<any | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const byHost = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const l of listings) if (l.providerId) m.set(l.providerId, [...(m.get(l.providerId) || []), l]);
    return m;
  }, [listings]);
  const requestsOf = useMemo(() => {
    const m = new Map<string, { n: number; confirmed: number }>();
    for (const b of bookings) {
      const r = m.get(b.listingId) || { n: 0, confirmed: 0 };
      r.n++; if (bookingState(b) === 'confirmed') r.confirmed++;
      m.set(b.listingId, r);
    }
    return m;
  }, [bookings]);

  const rows = hosts.slice(0, limit);

  return (
    <div className="mist-panel overflow-hidden border border-[var(--line)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--line)] bg-surface">
        <div className="text-sm font-semibold text-ink">All hosts <span className="ml-1 text-xs font-normal text-ink-soft tabular-nums">{total !== undefined && total !== hosts.length ? `${hosts.length} of ${total}` : hosts.length}</span></div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">{search}</div>
      </div>

      {hosts.length === 0 && <p className="p-8 text-center text-sm text-ink-soft">No host matches.</p>}
      <ul className="divide-y divide-[var(--line)]">
        {rows.map((u) => {
          const biz = byHost.get(u.providerId) || [];
          const st = STATUS[u.providerStatus || 'pending'] || { label: u.providerStatus, cls: 'bg-mist text-ink-soft' };
          const ph = digits(u.phone);
          const reqs = biz.reduce((s, l) => s + (requestsOf.get(l.id)?.n || 0), 0);
          return (
            <li key={u.id} className="p-4 flex flex-col gap-3 bg-surface">
              {/* Who */}
              <div className="flex flex-wrap items-center gap-3">
                <Avatar src={u.avatar} name={u.name || u.businessName} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/hosts/${u.providerId}`} className="font-semibold text-ink hover:underline truncate">{u.businessName || u.name || 'Host'}</Link>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="text-xs text-ink-soft truncate">
                    {u.name || 'Unknown owner'}{ph ? ` · +91 ${ph.slice(0, 5)} ${ph.slice(5)}` : ''} · joined {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                    {` · ${biz.length} business${biz.length === 1 ? '' : 'es'} · ${reqs} request${reqs === 1 ? '' : 's'}`}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {ph && <a href={`tel:+91${ph}`} aria-label={`Call ${u.name || 'host'}`} title="Call" className="w-9 h-9 grid place-items-center rounded-lg border border-[var(--line)] text-ink hover:bg-mist"><Phone size={15} /></a>}
                  {ph && <a href={`https://wa.me/91${ph}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${u.name || 'host'}`} title="WhatsApp" className="w-9 h-9 grid place-items-center rounded-lg border border-[var(--line)] hover:bg-mist"><MessageCircle size={15} className="text-[#25D366]" /></a>}
                  {u.providerId && (
                    <button type="button" onClick={() => toggleProviderStatus(u.providerId, u.providerStatus || 'pending')}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold ${u.providerStatus === 'active' ? 'border-[var(--line)] text-flag hover:bg-flag/10' : 'border-[var(--line)] text-ink hover:bg-mist'}`}>
                      {u.providerStatus === 'active' ? 'Suspend' : 'Make live'}
                    </button>
                  )}
                  <Link to={`/hosts/${u.providerId}`} aria-label="Open profile" title="Open profile" className="w-9 h-9 grid place-items-center rounded-lg border border-[var(--line)] text-ink hover:bg-mist"><ChevronRight size={16} /></Link>
                </div>
              </div>

              {/* Their businesses */}
              {biz.length === 0 ? (
                <div className="ml-0 sm:ml-14 text-xs text-ink-soft inline-flex items-center gap-1.5"><Plus size={13} aria-hidden="true" /> No business listed yet.</div>
              ) : (
                <div className="sm:ml-14 grid gap-2 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                  {biz.map((l) => {
                    const r = requestsOf.get(l.id);
                    return (
                      <div key={l.id} className={`flex items-center gap-3 rounded-xl border border-[var(--line)] p-2 pr-2.5 ${l.hidden ? 'opacity-60' : ''}`}>
                        <PropertyThumb src={l.image} type={l.type} title={l.title} size={52} className="!rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-ink truncate">{l.title}</div>
                          <div className="text-[11px] text-ink-soft truncate">{typeLabel(l.type).replace(/s$/, '')} · {l.location || 'No area'}{l.hidden ? ' · hidden' : ''}</div>
                          <div className="text-[11px] text-ink tabular-nums">₹{Number(l.price || 0).toLocaleString('en-IN')} <span className="text-ink-soft">· {r?.n || 0} req{r?.confirmed ? `, ${r.confirmed} confirmed` : ''}</span></div>
                        </div>
                        <button type="button" onClick={() => setEditing(l)} aria-label={`Edit ${l.title}`} title="Edit on the host's request"
                          className="shrink-0 inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--line)] text-xs font-bold text-ink hover:bg-mist">
                          <Pencil size={12} aria-hidden="true" /> Edit
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {hosts.length > limit && (
        <div className="p-3 border-t border-[var(--line)] text-center bg-surface">
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="min-h-[38px] px-4 rounded-xl text-sm font-semibold text-ink hover:bg-mist">
            Show {Math.min(PAGE, hosts.length - limit)} more of {hosts.length - limit}
          </button>
        </div>
      )}
      {editing && <ListingEditor listing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
