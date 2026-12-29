import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { Bell, LogOut, Moon, RefreshCw, Search, Sun, Volume2, VolumeX, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useAdminData } from '@/context/AdminDataContext';
import { useSound } from '@/lib/sound';

export type NavItem = { to: string; label: string; icon: LucideIcon; group: string };

/** Closes a popover on a click outside it or on Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close]);
  return ref;
}

const iconBtn = 'relative w-10 h-10 grid place-items-center rounded-xl text-ink-soft hover:text-ink hover:bg-mist transition-colors';
const panel = 'modal-panel absolute right-0 top-[calc(100%+8px)] z-50 rounded-2xl border border-[var(--line)] bg-surface shadow-xl';

type Hit = { key: string; group: string; label: string; sub?: string; to: string; icon?: LucideIcon; img?: string | null };

/**
 * Search anything: sections, hosts, travellers, listings, booking requests, orders and spots, from
 * the data the console already holds. Each result opens the right page (a host's profile, a list
 * pre-searched). ⌘K / Ctrl+K focuses it from anywhere.
 */
function SectionSearch({ items }: { items: NavItem[] }) {
  const { users, listings, bookings, payments, spots } = useAdminData();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const nav = useNavigate();
  const ref = useDismiss(open, () => setOpen(false));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const s = q.trim().toLowerCase();
  const hits = useMemo<Hit[]>(() => {
    const has = (...f: unknown[]) => f.some((x) => x != null && String(x).toLowerCase().includes(s));
    const sections: Hit[] = [
      ...items.map((i) => ({ key: `s-${i.to}`, group: 'Sections', label: i.label, sub: i.group, to: i.to, icon: i.icon })),
      { key: 's-map', group: 'Sections', label: 'Map & segments', sub: 'Home', to: '/#map', icon: Search },
    ];
    if (!s) return sections;
    const enc = encodeURIComponent(q.trim());
    const take = (rows: Hit[]) => rows.slice(0, 5);
    return [
      ...sections.filter((h) => has(h.label, h.sub)),
      ...take(users.filter((u) => u.providerId && has(u.businessName, u.name, u.phone)).map((u) => ({
        key: `h-${u.id}`, group: 'Hosts', label: u.businessName || u.name || 'Host', sub: [u.name, u.phone].filter(Boolean).join(' · '),
        to: `/hosts/${u.providerId}`, img: u.avatar,
      }))),
      ...take(users.filter((u) => !u.providerId && u.role !== 'admin' && has(u.name, u.phone, u.pincode, u.email)).map((u) => ({
        key: `t-${u.id}`, group: 'Travellers', label: u.name || 'Traveller', sub: [u.phone, u.pincode].filter(Boolean).join(' · '),
        to: `/travellers?q=${encodeURIComponent(u.phone || u.name || '')}`, img: u.avatar,
      }))),
      ...take(listings.filter((l) => has(l.title, l.location, l.type)).map((l) => ({
        key: `l-${l.id}`, group: 'Listings', label: l.title, sub: [l.type, l.location].filter(Boolean).join(' · '),
        to: l.providerId ? `/hosts/${l.providerId}#listings` : `/listings?q=${encodeURIComponent(l.title)}`, img: l.image,
      }))),
      ...take(bookings.filter((b) => has(b.guestName, b.guestPhone, b.listingTitle)).map((b) => ({
        key: `b-${b.id}`, group: 'Booking requests', label: `${b.guestName || 'Guest'} → ${b.listingTitle || 'listing'}`,
        sub: b.checkIn ? `from ${String(b.checkIn).slice(0, 10)}` : undefined, to: `/bookings/requests?q=${encodeURIComponent(b.guestPhone || b.guestName || '')}`,
      }))),
      ...take(payments.filter((p) => has(p.orderId, p.referenceId, p.paymentId)).map((p) => ({
        key: `p-${p.id || p.orderId}`, group: 'Orders', label: p.orderId || p.referenceId || 'Order', sub: p.status,
        to: `/payments?q=${encodeURIComponent(p.orderId || p.referenceId || '')}`,
      }))),
      ...take(spots.filter((x) => has(x.title, x.location)).map((x) => ({
        key: `sp-${x.id}`, group: 'Tourist spots', label: x.title, sub: x.location, to: `/content?q=${encodeURIComponent(x.title)}`,
      }))),
      { key: 'all-people', group: 'Search in', label: `“${q.trim()}” in travellers`, to: `/travellers?q=${enc}`, icon: Search },
    ];
  }, [s, q, items, users, listings, bookings, payments, spots]);

  const go = (to: string) => { nav(to); setQ(''); setOpen(false); input.current?.blur(); };

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none" aria-hidden="true" />
      <input
        ref={input} type="search" value={q} placeholder="Search anything: hosts, people, listings, orders"
        aria-label="Search anything" role="combobox" aria-expanded={open} aria-controls="section-search-list"
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          if (e.key === 'Enter' && hits[hi]) go(hits[hi].to);
        }}
        className="w-full min-h-[40px] rounded-xl border border-[var(--line)] bg-canvas pl-9 pr-14 text-sm text-ink outline-none focus:border-ink"
      />
      <kbd className="hidden md:block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-md border border-[var(--line)] text-[10px] text-ink-soft pointer-events-none">⌘K</kbd>
      {open && (
        <ul id="section-search-list" role="listbox" className={`${panel} left-0 right-0 max-h-[70vh] overflow-y-auto p-1.5`}>
          {hits.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-soft">Nothing matches “{q}”.</li>}
          {hits.map((h, k) => (
            <li key={h.key} role="option" aria-selected={k === hi}>
              {(k === 0 || hits[k - 1].group !== h.group) && (
                <div className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">{h.group}</div>
              )}
              <button type="button" onMouseEnter={() => setHi(k)} onClick={() => go(h.to)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm ${k === hi ? 'bg-mist text-ink' : 'text-ink'}`}>
                {h.icon ? <h.icon size={16} className="text-ink-soft shrink-0" aria-hidden="true" />
                  : h.img ? <img src={h.img} alt="" className="w-6 h-6 rounded-full object-cover shrink-0" />
                    : <span className="w-6 h-6 rounded-full bg-mist grid place-items-center text-[10px] font-bold text-ink-soft shrink-0" aria-hidden="true">{h.label.charAt(0).toUpperCase()}</span>}
                <span className="flex-1 min-w-0">
                  <span className="block truncate font-semibold">{h.label}</span>
                  {h.sub && <span className="block truncate text-[11px] text-ink-soft">{h.sub}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Everything waiting on the team, the same items as Home's "Needs you". */
function Alerts() {
  const { stats, bookings, payments, hostsWaiting } = useAdminData();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const list = useMemo(() => [
    { n: hostsWaiting?.counts?.review_documents || 0, label: 'Hosts waiting for document review', to: '/kyc' },
    { n: bookings.filter((b) => b.awaitingHost).length, label: 'Booking requests waiting for a host', to: '/bookings/requests?status=waiting' },
    { n: payments.filter((p) => p.status === 'paid' && p.refundReason && !p.refundedAt).length, label: 'Payments owed a refund', to: '/payments' },
    { n: stats?.open_feedback || 0, label: 'Open feedback', to: '/feedback' },
    { n: stats?.open_deliveries || 0, label: 'Home deliveries waiting', to: '/deliveries' },
  ].filter((a) => a.n > 0), [stats, bookings, payments, hostsWaiting]);
  const total = list.reduce((s, a) => s + a.n, 0);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className={iconBtn} data-testid="topbar-alerts"
        aria-label={total ? `${total} things need you` : 'Nothing needs you'} aria-expanded={open}>
        <Bell size={18} aria-hidden="true" />
        {total > 0 && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-flag text-white text-[10px] font-bold tabular-nums">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {open && (
        <div className={`${panel} w-80 max-w-[calc(100vw-2rem)] p-2`} role="dialog" aria-label="Needs you">
          <div className="px-3 pt-2 pb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-soft">Needs you</div>
          {list.length === 0 && <p className="px-3 pb-3 text-sm text-ink-soft">Nothing is waiting on the team right now.</p>}
          {list.map((a) => (
            <Link key={a.label} to={a.to} onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-mist">
              <span className="w-8 shrink-0 font-display font-bold text-lg text-ink tabular-nums">{a.n}</span>
              <span className="flex-1 text-sm text-ink">{a.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Whether the app is live (the website maintenance switch) and how many members it has. */
function LiveStatus() {
  const { stats } = useAdminData();
  const [maintenance, setMaintenance] = useState<boolean | null>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    api.get('/admin/settings/maintenance').then(({ data }) => setMaintenance(!!data?.enabled)).catch(() => setMaintenance(null));
  }, [pathname]);
  const live = maintenance === false;
  const members = stats?.users;

  return (
    <Link to="/system" title={maintenance === null ? 'App status unknown' : live ? 'The app is live for everyone' : 'The app is in maintenance'}
      className="flex items-center gap-2 min-h-[36px] px-3 rounded-full border border-[var(--line)] text-xs font-semibold text-ink hover:bg-mist whitespace-nowrap"
      data-testid="topbar-live">
      <span className="relative flex w-2 h-2" aria-hidden="true">
        {live && <span className="absolute inset-0 rounded-full bg-pine opacity-60 animate-ping" />}
        <span className={`relative w-2 h-2 rounded-full ${maintenance === null ? 'bg-ink-soft' : live ? 'bg-pine' : 'bg-gold'}`} />
      </span>
      <span>{maintenance === null ? 'App status' : live ? 'App live' : 'Maintenance'}</span>
      {typeof members === 'number' && (
        <>
          <span className="w-px h-3.5 bg-[var(--line)]" aria-hidden="true" />
          <span className="tabular-nums">{members.toLocaleString('en-IN')}</span>
          <span className="hidden sm:inline text-ink-soft font-normal">members</span>
        </>
      )}
    </Link>
  );
}

function Profile() {
  const { user } = useAuth();
  const nameStr = String(user?.name || 'Admin');
  const initials = nameStr.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="flex items-center gap-2 pl-1" title={user?.phone ? `${nameStr} · ${user.phone}` : nameStr}>
      <span className="w-8 h-8 grid place-items-center rounded-full bg-primary text-primary-fg text-xs font-bold">{initials}</span>
      <span className="hidden xl:block text-sm font-semibold text-ink max-w-[9rem] truncate">{nameStr}</span>
    </div>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  const nav = useNavigate();
  return (
    <button type="button" onClick={() => { logout(); nav('/login'); }} data-testid="nav-logout"
      aria-label="Log out" title="Log out" className={iconBtn}>
      <LogOut size={18} aria-hidden="true" />
    </button>
  );
}

/** The right-hand cluster: refresh, theme, sound, alerts, account. Shared by the desktop and phone bars. */
export function TopBarActions() {
  const { theme, toggle } = useTheme();
  const { sound, toggleSound } = useSound();
  const { reload, loadedAt } = useAdminData();
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await reload({ background: true }); } finally { setBusy(false); } };

  return (
    <div className="flex items-center gap-1 sm:gap-1.5">
      <LiveStatus />
      <button type="button" onClick={refresh} className={`${iconBtn} hidden sm:grid`} disabled={busy}
        aria-label="Refresh data" title={loadedAt ? `Data as of ${loadedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : 'Refresh data'}>
        <RefreshCw size={17} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
      </button>
      <button type="button" onClick={toggle} className={iconBtn} data-testid="theme-toggle"
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
        {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      </button>
      <button type="button" onClick={toggleSound} className={`${iconBtn} hidden min-[360px]:grid`} data-testid="sound-toggle"
        aria-label={sound ? 'Turn sounds off' : 'Turn sounds on'} title={sound ? 'Sounds on' : 'Sounds off'}>
        {sound ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
      </button>
      <Alerts />
      <span className="hidden sm:block w-px h-6 bg-[var(--line)] mx-1" aria-hidden="true" />
      <span className="hidden sm:flex"><Profile /></span>
      <LogoutButton />
    </div>
  );
}

/** Desktop bar above every section: section search on the left, actions on the right. */
export default function TopBar({ items }: { items: NavItem[] }) {
  return (
    <header className="hidden lg:flex sticky top-0 z-30 items-center gap-4 h-16 px-6 xl:px-8 border-b border-[var(--line)] bg-surface/90 backdrop-blur">
      <SectionSearch items={items} />
      <div className="ml-auto"><TopBarActions /></div>
    </header>
  );
}
