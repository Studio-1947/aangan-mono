import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { useFavorites } from '@/context/FavoritesContext';
import { Icon, type IconName } from '@/components/ag/Icon';
import api from '@/lib/api';
import { sizedImage } from '@/lib/photoSize';

/** The Bookings badge's last count and when it was read (shared across page changes, as the bell's). */
let lastWaiting = 0;
let lastWaitingCheck = 0;

type Tab = { key: string; to: string; match: string[]; label: string; icon: IconName; badge?: number };

/**
 * Bottom tab bar (red /7), on every screen size, drawn with the prototype's own tab icons
 * (t_home, t_feed, t_trip, t_saved, t_me). The open tab is a filled pill with its icon and name;
 * the others show only their icon, with the name kept for screen readers and on hover.
 * Traveller: Home, Feed, My trip, Saved, Account. Hosts: Home (dashboard), Feed, Bookings, Saved, Account.
 * Signed out, My trip and Saved still open their screens (an empty box and a way to log in), as the
 * prototype does, instead of the sign-in page.
 */
export default function BottomNav() {
  const { t } = useTranslation();
  const { user, isHostMode, provider } = useAuth();
  const { pathname, search } = useLocation();
  // A tab matches its path, or its path plus query (?s=bookings); the bare path only when no sub-screen is open.
  const here = pathname + search;
  const isActive = (m: string[]) => m.some((x) => (x.includes('?') ? here.startsWith(x) : x !== '/' && x.endsWith('/') ? pathname.startsWith(x) && !here.startsWith('/provider/dashboard?s=bookings') : pathname === x && !new URLSearchParams(search).get('s')));
  const savedCount = useFavorites().ids.size;
  // One photo per person, in both modes (2026-11-30): the account photo, which a main owner's business
  // photo is kept equal to on the server; the business photo only while the account has none.
  const avatar: string | undefined = user?.avatar || (isHostMode && provider?.extras?.host_avatar) || undefined;
  const initialName: string | undefined = (isHostMode && (provider?.extras?.host_name || provider?.business_name)) || user?.name;
  const [avatarError, setAvatarError] = useState(false);
  useEffect(() => { setAvatarError(false); }, [avatar]);

  // Business mode: how many booking requests wait for Accept or Decline, on the Bookings tab, read
  // like the bell's count: on every page change (at most every 30 s), every 60 s while the app is
  // open, and when the dashboard reloads its bookings (an Accept or Decline).
  const [waiting, setWaiting] = useState(lastWaiting);
  // A reply is kept while the same host is still signed in and in Business mode, even if the effect
  // re-ran meanwhile (a page change), as the bell does (Header.tsx).
  const waitingFor = useRef<string | undefined>(undefined);
  waitingFor.current = isHostMode ? user?.id : undefined;
  useEffect(() => {
    if (!isHostMode || !user) { lastWaiting = 0; lastWaitingCheck = 0; setWaiting(0); return undefined; }
    const forUser = user.id;
    const read = () => {
      lastWaitingCheck = Date.now();
      api.get('/bookings/provider/waiting')
        .then(({ data }) => { if (waitingFor.current !== forUser) return; lastWaiting = Number(data.waiting) || 0; setWaiting(lastWaiting); })
        .catch(() => {});
    };
    if (Date.now() - lastWaitingCheck > 30_000) read();
    window.addEventListener('aangan:bookings', read);
    const every = window.setInterval(() => { if (document.visibilityState === 'visible') read(); }, 60_000);
    return () => { window.clearInterval(every); window.removeEventListener('aangan:bookings', read); };
  }, [isHostMode, user?.id, pathname]);

  // Hosts keep the traveller's five tabs, as in the prototype; My trip becomes Bookings. Home is the
  // same Home feed on both sides (2026-11-27: hosts want to watch it); the Business dashboard opens
  // from Account, so Account stays lit on the business pages.
  const tabs: Tab[] = isHostMode
    ? [
        { key: 'home', to: '/', match: ['/'], label: t('nav.home'), icon: 't_home' },
        { key: 'feed', to: '/feed', match: ['/feed'], label: t('nav.feed_tab'), icon: 't_feed' },
        { key: 'trips', to: '/provider/dashboard?s=bookings', match: ['/provider/dashboard?s=bookings'], label: t('host.bookings_tab', 'Bookings'), icon: 't_trip', badge: waiting },
        { key: 'saved', to: '/saved', match: ['/saved'], label: t('nav.saved'), icon: 't_saved', badge: savedCount },
        { key: 'account', to: '/dashboard', match: ['/dashboard', '/provider/', '/my-listings'], label: t('nav.account'), icon: 't_me' },
      ]
    : [
        { key: 'home', to: '/', match: ['/'], label: t('nav.home'), icon: 't_home' },
        { key: 'feed', to: '/feed', match: ['/feed'], label: t('nav.feed_tab'), icon: 't_feed' },
        { key: 'trips', to: '/my-trips', match: ['/my-trips'], label: t('nav.trips'), icon: 't_trip' },
        { key: 'saved', to: '/saved', match: ['/saved'], label: t('nav.saved'), icon: 't_saved', badge: savedCount },
        { key: 'account', to: '/dashboard', match: ['/dashboard'], label: t('nav.account'), icon: 't_me' },
      ];

  return (
    <nav className="ag-tabbar" data-testid="bottom-nav" aria-label={t('nav.menu')}>
      <div className="ag-wrap">
        {tabs.map((tab) => {
          const active = isActive(tab.match);
          const isAccount = tab.key === 'account';
          return (
            <Link key={tab.key} to={tab.to} className="ag-tab" data-testid={`bottom-nav-${tab.key}`} aria-current={active ? 'page' : undefined}
              aria-label={tab.badge ? `${tab.label}, ${tab.badge}` : tab.label} title={active ? undefined : tab.label}>
              <span className="ind">
                {isAccount && avatar && !avatarError ? (
                  <img src={sizedImage(avatar, 120)} alt="" className="av" onError={() => setAvatarError(true)} data-testid="bottom-nav-avatar" />
                ) : isAccount && user && initialName?.trim() ? (
                  <span className="av" data-testid="bottom-nav-initial">{initialName.trim().charAt(0).toUpperCase()}</span>
                ) : (
                  <Icon name={tab.icon} />
                )}
                {!!tab.badge && <span className="ag-badge">{tab.badge > 99 ? '99+' : tab.badge}</span>}
              </span>
              {active && <span className="lbl">{tab.label}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
