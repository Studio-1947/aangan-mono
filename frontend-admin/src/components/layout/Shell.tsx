import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Home, BarChart3, Users, Store, Bell, Flag,
  Mountain, Settings2, Menu, X, type LucideIcon,
} from 'lucide-react';
import { useAdminData } from '@/context/AdminDataContext';
import AanganLogo from '@/components/AanganLogo';
import TopBar, { TopBarActions, type NavItem } from '@/components/layout/TopBar';
import ActiveMark from '@/components/ActiveMark';
import { prefersReducedMotion } from '@/lib/motion';

type Tab = { to: string; label: string; badge?: number | null };
/** A menu entry; with tabs it is a section whose pages share a tab bar across the top. */
type Item = { to: string; label: string; icon: LucideIcon; badge?: number | null; end?: boolean; tabs?: Tab[]; also?: string[] };

/** Whether this entry is the one the current page belongs to. */
const isIn = (item: Item, pathname: string) =>
  item.end ? pathname === item.to
    : [item.to, ...(item.tabs || []).map((t) => t.to), ...(item.also || [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
type Group = { title: string; items: Item[] };

function Badge({ n }: { n?: number | null }) {
  if (!n) return null;
  return (
    <span className="ml-auto min-w-[1.5rem] px-1.5 py-0.5 rounded-full bg-ink text-surface text-[11px] font-bold text-center tabular-nums">
      {n}
    </span>
  );
}

function SideNav({ groups, onNavigate }: { groups: Group[]; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  return (
    <div className="flex flex-col h-full gap-6 p-4">
      <div className="flex flex-col gap-1 px-2 pt-1">
        <AanganLogo className="h-8 w-auto self-start text-ink" />
        <span className="text-[11px] text-ink-soft">Console · Studio 1947</span>
      </div>

      <nav aria-label="Console" className="relative isolate flex-1 min-h-0 flex flex-col gap-5 overflow-y-auto -mx-1 px-1">
        <ActiveMark variant="pill" dep={pathname} className="rounded-xl bg-mist" />
        {groups.map((g) => (
          <div key={g.title} className="flex flex-col gap-0.5">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-soft/80">{g.title}</div>
            {g.items.map((item) => { const { to, label, icon: Icon, badge, end } = item; return (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onNavigate}
                className={() =>
                  `flex items-center gap-3 min-h-[40px] px-3 rounded-xl text-sm font-semibold transition-colors ${isIn(item, pathname) ? 'text-ink' : 'text-ink-soft hover:text-ink hover:bg-mist/60'}`}
                data-active={isIn(item, pathname)}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="truncate">{label}</span>
                <Badge n={badge} />
              </NavLink>
            ); })}
          </div>
        ))}
      </nav>

    </div>
  );
}

/**
 * The frame around every signed-in screen: a grouped menu on the left (a drawer on phones), the
 * section on the right. Counts on the menu come from the shared admin data.
 */
export default function Shell({ children }: { children: React.ReactNode }) {
  const { stats, bookings, hostsWaiting } = useAdminData();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);

  // A new section fades up. Played on the frame, so a page shared by two addresses (Travellers and
  // Hosts) is not rebuilt for it, and nothing is left on the element for a fixed dialog to sit in.
  const pageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const a = pageRef.current?.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    return () => a?.cancel();
  }, [pathname]);

  const waitingForHost = bookings.filter((b) => b.awaitingHost).length;
  const review = hostsWaiting?.counts?.review_documents;
  const groups: Group[] = [
    { title: 'Overview', items: [
      { to: '/', label: 'Home', icon: Home, end: true },
    ] },
    { title: 'Operate', items: [
      { to: '/travellers', label: 'Travellers', icon: Users },
      { to: '/hosts', label: 'Hosts', icon: Store, badge: review, also: ['/hosts'], tabs: [
        { to: '/hosts', label: 'Hosts' },
        { to: '/kyc', label: 'Verify', badge: review },
        { to: '/listings', label: 'Listings' },
      ] },
      { to: '/bookings/analytics', label: 'Booking analytics', icon: BarChart3, badge: waitingForHost, tabs: [
        { to: '/bookings/analytics', label: 'Analytics' },
        { to: '/bookings/requests', label: 'Requests', badge: waitingForHost },
        { to: '/payments', label: 'Payments' },
      ] },
      { to: '/system', label: 'Website & App', icon: Settings2 },
    ] },
    { title: 'Engage', items: [
      { to: '/notifications', label: 'Messages', icon: Bell, badge: stats?.open_feedback, tabs: [
        { to: '/notifications', label: 'Push messages' },
        { to: '/feedback', label: 'Feedback', badge: stats?.open_feedback },
      ] },
      { to: '/moderation', label: 'Community', icon: Flag, badge: stats?.open_deliveries, tabs: [
        { to: '/moderation', label: 'Moderation' },
        { to: '/deliveries', label: 'Deliveries', badge: stats?.open_deliveries },
      ] },
      { to: '/content', label: 'Content', icon: Mountain },
    ] },
  ];
  // The section this page belongs to, when it has tabs (not on a single host's profile).
  const section = groups.flatMap((g) => g.items).find((i) => i.tabs && i.tabs.some((t) => t.to === pathname));

  // Everything the navbar search can jump to: each section and each of its tabs.
  const navItems: NavItem[] = groups.flatMap((g) => g.items.flatMap((i) => i.tabs
    ? i.tabs.map((t) => ({ to: t.to, label: t.label === i.label ? t.label : `${t.label}`, icon: i.icon, group: `${g.title} · ${i.label}` }))
    : [{ to: i.to, label: i.label, icon: i.icon, group: g.title }]));

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {/* Desktop menu */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[var(--line)] bg-surface sticky top-0 h-screen">
        <SideNav groups={groups} />
      </aside>

      {/* Phone top bar + drawer */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center gap-3 px-4 h-14 border-b border-[var(--line)] bg-surface">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}
          className="w-10 h-10 -ml-2 grid place-items-center rounded-lg text-ink hover:bg-mist">
          <Menu size={20} />
        </button>
        <AanganLogo className="h-6 w-auto text-ink hidden min-[420px]:block" title="aangan console" />
        <div className="ml-auto"><TopBarActions /></div>
      </div>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="modal-backdrop absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="drawer-panel absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface border-r border-[var(--line)] shadow-2xl">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
              className="absolute top-3 right-3 w-10 h-10 grid place-items-center rounded-lg text-ink-soft hover:bg-mist">
              <X size={18} />
            </button>
            <SideNav groups={groups} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar items={navItems} />
        <main className="flex-1 min-w-0">
          {section && (
            <div className="mx-auto max-w-7xl px-4 md:px-8 pt-5 md:pt-6">
              <nav aria-label={section.label} className="relative flex gap-1 border-b border-[var(--line)] overflow-x-auto">
                <ActiveMark dep={pathname} />
                {section.tabs!.map((t) => (
                  <NavLink key={t.to} to={t.to} end
                    className={({ isActive }) => `inline-flex items-center gap-2 px-4 min-h-[44px] text-sm whitespace-nowrap transition-colors ${isActive ? 'text-ink font-semibold' : 'text-ink-soft hover:text-ink'}`}>
                    {t.label}
                    {!!t.badge && <span className="min-w-[20px] h-5 px-1.5 inline-grid place-items-center rounded-full bg-ink text-surface text-[11px] font-bold tabular-nums" aria-label={`${t.badge} waiting`}>{t.badge}</span>}
                  </NavLink>
                ))}
              </nav>
            </div>
          )}
          <div ref={pageRef}>{children}</div>
        </main>
      </div>
    </div>
  );
}
