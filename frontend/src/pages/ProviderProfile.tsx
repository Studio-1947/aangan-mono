import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CaretRight } from '@phosphor-icons/react';
import { Icon } from '@/components/ag/Icon';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useAppStatus } from '@/context/AppStatus'; // TEMPORARY(legal-pause)
import InviteHostLink from '@/components/provider/InviteHostLink';
import SignOutButton from '@/components/SignOutButton';
import { useSeo } from '@/components/Seo';
import { Box, Button, ButtonLink } from '@/components/ag';
import { useMyBusiness } from '@/hooks/useMyBusiness';
import { last10, splitLangs } from '@/lib/hostProfile';
import { sizedImage } from '@/lib/photoSize';

/**
 * The host's business profile, to read: the business itself, the person behind it, and every
 * listing. Edit opens the form (pages/ProviderProfileEdit). A listing opens its own page
 * (/provider/listings/:id), and its Taking bookings switch saves at once here. The app has the same
 * screen (app/provider/profile.tsx).
 *
 * What is still needed before approval is not listed here; the dashboard's next step says it.
 */

/** One saved detail: its name, and what was saved ("Not added yet" when nothing was). */
function Detail({ label, value }: { label: string; value?: string }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0">
      <dt className="ag-small">{label}</dt>
      <dd className={`m-0 whitespace-pre-line break-words text-base ${value ? 'text-[var(--ink-strong)]' : 'text-[var(--ink-muted)]'}`}>{value || t('hostProfile.not_added')}</dd>
    </div>
  );
}

export default function ProviderProfile() {
  const { t } = useTranslation();
  const { home_delivery: deliveryOn } = useAppStatus(); // TEMPORARY(legal-pause)
  useSeo({ title: t('hostProfile.title') });
  const nav = useNavigate();
  const { user } = useAuth();
  const { provider, type, listings, listingsReady, loadListings, kinds, loadFailed, retry } = useMyBusiness('/provider/profile');
  const [switching, setSwitching] = useState<string | null>(null);
  const [error, setError] = useState('');

  // The first listing of the business's own type is the one set up at sign-up.
  const first = listings.find((l) => l.type === type) || listings[0] || null;
  // The listings grouped by kind, the business's own kind first, then in the order they were added.
  const listingGroups = useMemo(() => {
    const groups = new Map<string, any[]>();
    if (type) groups.set(type, []);
    for (const l of listings) groups.set(l.type, [...(groups.get(l.type) || []), l]);
    return [...groups.entries()].filter(([, g]) => g.length > 0);
  }, [listings, type]);
  const listingPath = (l: { id: string }, part?: string) => `/provider/listings/${l.id}${part ? `#${part}` : ''}`;
  const runs = (k: string) => kinds.includes(k);

  // Links land on a part. The dashboard's Menu button (#menu) and
  // older photo and price links (#photos, #prices) belong to a listing now: go to the first one's.
  const location = useLocation();
  const hash = location.hash.slice(1);
  // Each new hash is handled once.
  const handledHash = useRef('');
  useEffect(() => {
    if (!provider || !hash || handledHash.current === hash) return;
    if (['menu', 'photos', 'prices'].includes(hash)) {
      if (!listingsReady) return;
      handledHash.current = hash;
      if (first) nav(listingPath(first, hash), { replace: true });
      return;
    }
    // Memberships are per listing now, on the dashboard's listing cards.
    if (hash === 'plan') { handledHash.current = hash; nav('/provider/dashboard', { replace: true }); return; }
    if (hash !== 'about' && hash !== 'listings') return;
    handledHash.current = hash;
    window.requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, [provider, hash, listingsReady, first, nav]);

  // Each listing's own Taking bookings switch, saved at once (the server checks only this one), as on the dashboard.
  const setListingTaking = async (l: any, on: boolean) => {
    setSwitching(l.id);
    setError('');
    try {
      await api.patch(`/listings/${l.id}`, { extras: { ...(l.extras || {}), available: on } });
      await loadListings();
    } catch (e: any) {
      setError(e?.response?.data?.detail || t('ui.providerProfile.could_not_save'));
    } finally {
      setSwitching(null);
    }
  };

  if (!provider) {
    if (loadFailed) {
      return (
        <div className="ag-wrap"><div className="ag-main" data-testid="profile-load-failed">
          <p className="ag-small">{t('ui.providerProfile.load_failed', 'Could not open your business profile. Check your connection.')}</p>
          <Button onClick={retry}>{t('common.retry', 'Try again')}</Button>
        </div></div>
      );
    }
    return <div className="ag-wrap"><div className="ag-main"><p className="ag-small">{t('common.loading')}</p></div></div>;
  }

  // One kind: its own word for the name ("Property name"); several: the business's name.
  const nameLabel = kinds.length > 1 ? t('hostProfile.business_name') : type === 'homestay' ? t('hostProfile.property_name') : type === 'guide' ? t('hostProfile.business_name_guide') : t('hostProfile.business_name');
  const ex = provider.extras || {};
  const cover: string = (provider.images || [])[0] || '';
  // One photo per person: a main owner without a business photo yet shows their own.
  const avatar: string = ex.host_avatar || (provider.user_id === user?.id ? user?.avatar || '' : '');
  // An empty WhatsApp means "same as the phone" (the server and the public page read it so).
  const sameWhatsapp = !ex.whatsapp || last10(ex.whatsapp) === last10(provider.contact_phone);
  const langs = splitLangs((Array.isArray(ex.languages) ? ex.languages : []).join(','))
    .map((l) => t(`hostProfile.lang_${l.toLowerCase()}`, l)).join(', ');
  const years = typeof ex.experience_years === 'number' ? ex.experience_years : null;
  const drivers = Array.isArray(ex.recommended_drivers) ? ex.recommended_drivers.length : 0;
  const sellsLocally = runs('cafe') || runs('shop');

  return (
    <div className="ag-wrap">
      <div className="ag-main" data-testid="provider-profile">
        <div>
          <p className="ag-host-typeline">{t(`ob.wz.t_${type}`, { defaultValue: type })}</p>
          <div className="flex items-center justify-between gap-3">
            <h1 className="ag-host-tabh min-w-0">{t('hostProfile.title')}</h1>
            <ButtonLink variant="primary" size="sm" to="/provider/profile/edit" className="shrink-0" aria-label={t('hostProfile.edit_title')} data-testid="profile-edit">{t('common.edit')}</ButtonLink>
          </div>
          <p className="ag-small mt-3">{t('hostProfile.subtitle')}</p>
        </div>

        {/* The business itself: its name and how guests reach it. */}
        <Box as="section" data-testid="profile-business">
          <h2>{t('pd.business', 'Business')}</h2>
          {cover && <img src={sizedImage(cover, 480)} alt={t('hostProfile.cover')} className="aspect-[16/9] w-full max-w-[26rem] rounded-[18px] border border-[var(--warmline)] object-cover" />}
          <dl className="m-0 grid gap-4 sm:grid-cols-2">
            <Detail label={nameLabel} value={provider.business_name} />
            {runs('shop') && <Detail label={t('hostProfile.shop_kind')} value={ex.shop_kind} />}
            <Detail label={t('hostProfile.phone')} value={provider.contact_phone} />
            <Detail label={t('hostProfile.whatsapp')} value={sameWhatsapp ? provider.contact_phone && t('ui.editProfile.same_as_phone') : ex.whatsapp} />
            {!cover && <Detail label={t('hostProfile.cover')} />}
          </dl>
          {/* Paused for the whole business (the old business-wide switch): Edit has the way to undo it. */}
          {ex.available === false && <p className="ag-small !text-[var(--fail)]" data-testid="profile-paused">{t('host.paused', 'Not taking bookings')}</p>}
          {/* TEMPORARY(legal-pause): hidden while delivery is paused. */}
          {deliveryOn && sellsLocally && ex.home_delivery === true && <p className="ag-small">{t('hostProfile.home_delivery_shop')}</p>}
        </Box>

        {/* The person behind it: what travellers read before they ask. */}
        <Box as="section" data-testid="profile-about">
          <h2>{t('hostProfile.about_you')}</h2>
          <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-[var(--r-tint)] text-3xl font-medium text-[var(--r)]">
            {avatar ? <img src={sizedImage(avatar, 240)} alt={t('hostProfile.your_photo')} className="h-full w-full object-cover" />
              : <span aria-hidden="true">{(ex.host_name || provider.business_name || '?').charAt(0).toUpperCase()}</span>}
          </div>
          <dl className="m-0 grid gap-4 sm:grid-cols-2">
            {(runs('homestay') || runs('guide') || sellsLocally) && (
              <Detail label={runs('homestay') ? t('hostProfile.host_name') : sellsLocally ? t('hostProfile.owner_name') : t('hostProfile.your_name')} value={ex.host_name} />
            )}
            <Detail label={t('hostProfile.languages')} value={langs} />
            <Detail label={t('hostProfile.experience')} value={years === null ? '' : years === 0 ? t('hostProfile.exp_new', 'Less than a year') : t('hostProfile.exp_n', { count: years })} />
            {runs('guide') && <Detail label={t('hostProfile.age')} value={ex.age ? String(ex.age) : ''} />}
            {runs('guide') && <Detail label={t('hostProfile.gender')} value={ex.gender ? t(`profile.gender_${ex.gender}`) : ''} />}
            {(runs('homestay') || sellsLocally) && (
              <Detail label={t('hostProfile.recommended_drivers')} value={drivers ? t('hostProfile.drivers_selected', { count: drivers }) : ''} />
            )}
            <div className="sm:col-span-2"><Detail label={t('hostProfile.bio')} value={ex.host_bio} /></div>
          </dl>
        </Box>

        {/* Every listing the business runs, of any kind (a shop that also lets rooms or drives guests),
            in one place, grouped by kind; the listings come first because most edits are to one of them. */}
        <Box as="section" id="listings" className="ag-host-props scroll-mt-20" data-testid="profile-properties">
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h2>{t('host.your_listings', 'Your listings')}</h2>
              {/* The fuller view: each listing's status, offers, photos and requests as cards. */}
              <Link to="/my-listings" className="ag-seeall shrink-0" data-testid="profile-see-listings">{t('home.see_all', 'See all')}</Link>
            </div>
            <p className="ag-small">{t('hostProfile.listings_note_all', 'Tap one to edit its prices, photos, membership and its own details.')}</p>
          </div>
          {listingGroups.map(([kind, group]) => (
            <div key={kind} className="grid gap-2" data-testid={`profile-listings-${kind}`}>
              {/* The kind is named only when there is more than one, so a one-kind business reads as before. */}
              {listingGroups.length > 1 && <span className="ag-eyebrow">{t(`ob.wz.t_${kind}`, { defaultValue: kind })} · {group.length}</span>}
              {group.map((l) => {
                const pics = Array.isArray(l.extras?.images) ? l.extras.images.length : 0;
                const on = l.extras?.available !== false;
                return (
                  // The card opens the listing's page; its Taking bookings switch sits beside it, not inside the link.
                  <div key={l.id} className="ag-host-listing" data-testid="profile-listing">
                    <Link to={listingPath(l)} className="main">
                      {l.image ? <img src={sizedImage(l.image, 320)} alt="" className="pic" /> : <span className="pic" aria-hidden="true" />}
                      <span className="txt">
                        <b>{l.title}</b>
                        <span className="ag-small">{l.location}{Number(l.price) > 0 ? ` · ${t('host.from', 'From')} ₹${Number(l.price).toLocaleString('en-IN')}` : ''}</span>
                        <span className={`ag-small${on ? '' : ' !text-[var(--fail)]'}`}>
                          {on ? `${t('hostProfile.photos')} · ${pics}` : t('host.paused', 'Not taking bookings')}
                        </span>
                      </span>
                      <CaretRight className="chev" aria-hidden="true" />
                    </Link>
                    <label className="ag-host-ltoggle" title={t('host.taking', 'Taking bookings')}>
                      <input type="checkbox" role="switch" checked={on} disabled={switching === l.id}
                        aria-label={`${t('host.taking', 'Taking bookings')}: ${l.title}`}
                        onChange={(e) => setListingTaking(l, e.target.checked)} data-testid={`profile-listing-taking-${l.id}`} />
                    </label>
                  </div>
                );
              })}
            </div>
          ))}
          {/* Adding a listing of any kind: the dashboard's guided steps (it asks the kind first). */}
          <div className="ag-row">
            <ButtonLink to="/provider/onboard?add=1" icon={<Icon name="plus" />} data-testid="profile-add-listing">
              {t('pd.add_listing', 'Add listing')}
            </ButtonLink>
          </div>
        </Box>

        {error && <p className="ag-small !text-[var(--fail)]" role="alert" data-testid="profile-error">{error}</p>}

        <InviteHostLink />

        {/* Log out and Delete account, the page's last two actions, as on the Account tab. */}
        <SignOutButton className="mt-2" />
      </div>
    </div>
  );
}
