import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Eye } from '@phosphor-icons/react';
import api from '@/lib/api';
import { useSeo } from '@/components/Seo';
import { useCrumbTitle } from '@/components/PageBack';
import { useMyListing } from '@/hooks/useMyListing';
import { photoGoalFor } from '@/lib/photoGoal';
import { sizedImage } from '@/lib/photoSize';
import { optionLabel } from '@/lib/optionLabel';
import { roomFit, roomOpen, roomPerPerson, roomsCapacity, roomSpecKeys } from '@/lib/roomFit';
import { normalizeRoutes } from '@/lib/routeFares';
import Detail from '@/components/provider/Detail';
import OwnersSection from '@/components/provider/OwnersSection';
import ListingMembershipCard from '@/components/provider/dashboard/ListingMembershipCard';
import { VerifyProgress } from '@/components/provider/dashboard/KycSection';
import { Box, ButtonLink } from '@/components/ag';

/**
 * One listing of the host's, to read (/provider/listings/:id): its details, offers and photos, as
 * the business profile is. Edit opens the form (pages/ProviderListingEdit). What saves at once
 * stays here: its Taking bookings switch, its membership and the business's co-owners. The app has
 * the same screen (app/provider/listing.tsx).
 */

/** The parts of the form a link can open (#menu is the offers, named so on the dashboard). */
const FORM_PARTS = ['menu', 'prices', 'photos', 'location', 'details', 'vehicle', 'guiding'];
/** Photos shown before "+ n": the form has them all. */
const PHOTOS_SHOWN = 8;

const rupees = (n: unknown) => `₹${Number(n).toLocaleString('en-IN')}`;

/** Offers (rooms, dishes, goods, services, routes): what it is on the left, what it costs on the right. */
function Offers({ rows }: { rows: { name: string; note?: string; price: string }[] }) {
  const { t } = useTranslation();
  if (!rows.length) return <p className="ag-small">{t('hostProfile.not_added')}</p>;
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {rows.map((r, i) => (
        <li key={i} className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="block break-words text-base text-[var(--ink-strong)]">{r.name}</span>
            {r.note && <span className="ag-small block">{r.note}</span>}
          </span>
          <span className="shrink-0 text-right text-base text-[var(--ink-strong)]">{r.price}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ProviderListing() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const { hash } = useLocation();
  const { listing, setListing, state, load, user, provider, refreshProvider } = useMyListing(id, `/provider/listings/${id}`);
  useCrumbTitle(listing?.title);
  useSeo({ title: listing?.title || t('crumb.listing', 'Listing') });
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (provider?.id) load(); }, [provider?.id, load]);

  // Links made while this address was the form (#photos, #menu...) still open that part of it.
  const editPath = `/provider/listings/${id}/edit`;
  const part = hash.slice(1);
  const toForm = FORM_PARTS.includes(part);
  useEffect(() => { if (toForm) nav(`${editPath}#${part}`, { replace: true }); }, [toForm, editPath, part, nav]);

  if (state === 'missing' || state === 'failed') {
    return (
      <div className="ag-wrap"><div className="ag-main" data-testid="listing-missing">
        <p className="ag-small">{state === 'missing'
          ? t('hostProfile.listing_missing', 'This listing is not one of yours, or it was removed.')
          : t('ui.providerProfile.load_failed', 'Could not open your business profile. Check your connection.')}</p>
        <ButtonLink to="/provider/profile" className="self-start">{t('hostProfile.title')}</ButtonLink>
      </div></div>
    );
  }
  if (!listing || toForm) return <div className="ag-wrap"><div className="ag-main"><p className="ag-small">{t('common.loading')}</p></div></div>;

  const type: string = listing.type;
  const ex = listing.extras || {};
  const taking = ex.available !== false;
  const setTaking = async (on: boolean) => {
    setSwitching(true);
    setError('');
    try {
      await api.patch(`/listings/${listing.id}`, { extras: { ...ex, available: on } });
      setListing((l: any) => ({ ...l, extras: { ...(l.extras || {}), available: on } }));
    } catch (e: any) {
      setError(e?.response?.data?.detail || t('ui.providerProfile.could_not_save'));
    } finally {
      setSwitching(false);
    }
  };

  // A car's numbers and a guide's kinds and seasons: the listing's own, else the profile's (as the form reads them).
  const own = (k: string) => ex[k] ?? (type === provider?.business_type ? provider?.extras?.[k] : undefined);
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const images: string[] = list(ex.images);
  const photos = listing.image && !images.includes(listing.image) ? [listing.image, ...images] : images;
  const goal = photoGoalFor(type);
  const tags: string[] = Array.isArray(listing.tags) ? listing.tags : list(ex.tags);

  const priced = (rows: unknown, unit: string) => list(rows).filter((r) => String(r?.name || '').trim())
    .map((r) => ({ name: String(r.name), price: Number(r.price) > 0 ? `${rupees(r.price)} ${t(`profile.unit_${r.unit || unit}`)}` : '—' }));
  const rooms = list(ex.rooms).filter((r) => String(r?.name || '').trim()).map((r) => {
    const fit = roomFit(r);
    return {
      name: String(r.name),
      note: [
        roomOpen(r) ? '' : t('listing.room_full', 'Full'),
        fit.occ ? `${fit.occ} ${t('listing.ppl', 'people')}` : '',
        fit.extraBeds ? t('listing.extra_mattress', { count: fit.extraBeds }) : '',
        ...roomSpecKeys(r).map((k) => t(k)),
      ].filter(Boolean).join(' · '),
      price: Number(r.price) > 0 ? `${rupees(r.price)} ${t(roomPerPerson(r) ? 'profile.unit_person_night' : 'profile.unit_night')}` : '—',
    };
  });
  const routes = normalizeRoutes(ex.routes).map((r) => ({ name: optionLabel(t, r.route), price: r.price > 0 ? `${rupees(r.price)} ${t(`profile.unit_${r.unit}`)}` : '—' }));
  const capacity = roomsCapacity(ex.rooms) || Number(ex.capacity) || 0;
  const hasPlace = type === 'homestay' || type === 'cafe' || type === 'shop';

  return (
    <div className="ag-wrap">
      <div className="ag-main" data-testid="provider-listing">
        <div>
          <p className="ag-host-typeline">{t(`ob.wz.t_${type}`, { defaultValue: type })}</p>
          <div className="flex items-center justify-between gap-3">
            <h1 className="ag-host-tabh min-w-0 break-words">{listing.title}</h1>
            <ButtonLink variant="primary" size="sm" to={editPath} className="shrink-0" aria-label={t('lf.edit_title')} data-testid="listing-edit-open">{t('common.edit')}</ButtonLink>
          </div>
          <p className="ag-small mt-3">{listing.location}</p>
          <ButtonLink to={`/listing/${listing.id}`} size="sm" className="mt-3" icon={<Eye />} data-testid="listing-view">{t('common.view')}</ButtonLink>
        </div>

        {/* This listing's own Taking bookings switch (the one the server checks), saved at once. */}
        <label className="ag-box ag-host-switch" data-testid="listing-taking">
          <span>
            <b>{t('host.taking', 'Taking bookings')}</b>
            <span className="ag-small">
              {/* As the dashboard's explainer reads it: "On this listing shows…", "Off it stays…". */}
              <b className={taking ? 'text-[var(--ok)]' : 'text-[var(--fail)]'}>{taking ? t('host.on', 'On') : t('host.off', 'Off')}</b>{' '}
              {taking ? t('host.tg_on', 'this listing shows to travellers and they can ask to book.') : t('host.tg_off', 'it stays on your website, but travellers cannot book it (full, closed for the season, or on a break).')}
            </span>
          </span>
          <input type="checkbox" role="switch" checked={taking} disabled={switching} onChange={(e) => setTaking(e.target.checked)} data-testid="listing-taking-switch" />
        </label>
        {error && <p className="ag-small !text-[var(--fail)]" role="alert" data-testid="listing-error">{error}</p>}

        {/* This listing's own yearly membership (one per listing, decision 2026-11-25), as on the dashboard. */}
        {listing.plan?.needed && (
          <ListingMembershipCard listing={listing} typeLabel={t(`ob.wz.t_${type}`, { defaultValue: type })} provider={provider} user={user}
            onPaid={async () => { await refreshProvider(); await load(); }} />
        )}

        {/* What is left for the Verified tick; each "fix" link opens that part of the form. */}
        <VerifyProgress listingId={listing.id} openPart={(p) => nav(`${editPath}#${p}`)} />

        <Box as="section" data-testid="listing-details">
          <h2>{t('hostProfile.details', 'Details')}</h2>
          <dl className="m-0 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Detail label={type === 'driver' ? t('el.driver_bio') : t('pd.description')} value={listing.description} /></div>
            <Detail label={t('el.price')} value={Number(listing.price) > 0 ? rupees(listing.price) : ''} />
            <Detail label={t('el.address')} value={ex.address} />
            {type === 'driver' && <Detail label={t('el.car_model')} value={ex.car_model} />}
            {type === 'driver' && <Detail label={t('el.vehicle_type')} value={ex.vehicle_type && optionLabel(t, ex.vehicle_type)} />}
            {type === 'homestay' && <Detail label={t('el.listing_tags')} value={tags.map((x) => optionLabel(t, x)).join(', ')} />}
            {/* Verified on its own in the form: homestays, cafes and shops have a place; drivers and guides go out. */}
            {hasPlace && <Detail label={t('lv.title', 'Location')} value={ex.location_verified ? t('lv.done', 'Verified') : t('lv.todo', 'Not verified yet')} />}
          </dl>
        </Box>

        <Box as="section" data-testid={`listing-${type}`}>
          {type === 'homestay' && (
            <>
              <h2>{t('hostProfile.rooms_food')}</h2>
              <Offers rows={rooms} />
              {list(ex.meals).length > 0 && <><h3 className="ag-small m-0">{t('profile.meals')}</h3><Offers rows={priced(ex.meals, 'meal')} /></>}
              <dl className="m-0 grid gap-4"><Detail label={t('hostProfile.capacity')} value={capacity ? String(capacity) : ''} /></dl>
            </>
          )}
          {(type === 'cafe' || type === 'shop') && (
            <>
              <h2>{type === 'cafe' ? t('hostProfile.menu') : t('hostProfile.goods')}</h2>
              <Offers rows={type === 'cafe' ? priced(ex.menu, 'plate') : priced(ex.goods, 'item')} />
              <dl className="m-0 grid gap-4 sm:grid-cols-2">
                <Detail label={t('hostProfile.opening_hours')} value={ex.opening_hours} />
                <Detail label={type === 'shop' ? t('hostProfile.capacity_shop') : t('hostProfile.capacity_cafe')} value={ex.capacity ? String(ex.capacity) : ''} />
              </dl>
            </>
          )}
          {type === 'guide' && (
            <>
              <h2>{t('hostProfile.services')}</h2>
              <Offers rows={priced(ex.services, 'day')} />
              <dl className="m-0 grid gap-4 sm:grid-cols-2">
                <Detail label={t('hostProfile.guide_type')} value={list(own('guide_types')).map((g) => t(`profile.guide_type_${g}`)).join(', ')} />
                <Detail label={t('hostProfile.seasons')} value={list(own('seasons')).map((s) => t(`profile.season_${s}`)).join(', ')} />
              </dl>
            </>
          )}
          {type === 'driver' && (
            <>
              <h2>{t('el.routes_covered')}</h2>
              <Offers rows={routes} />
              <dl className="m-0 grid gap-4 sm:grid-cols-2">
                <Detail label={t('hostProfile.seats')} value={ex.seats ? String(ex.seats) : ''} />
                <Detail label={t('areas.chosen', 'Your pickup areas')} value={list(ex.areas).map((a) => a?.name).filter(Boolean).join(', ')} />
                <Detail label={t('hostProfile.vehicle_number')} value={String(own('vehicle_number') || '')} />
                <Detail label={t('hostProfile.license_number')} value={String(own('license_number') || '')} />
              </dl>
            </>
          )}
        </Box>

        {(type === 'homestay' || type === 'cafe') && (
          <Box as="section" data-testid="listing-amenities">
            <h2>{t('hostProfile.amenities')}</h2>
            <p className="m-0 text-base text-[var(--ink-strong)]">{list(ex.amenities).map((a) => optionLabel(t, a)).join(' · ') || <span className="text-[var(--ink-muted)]">{t('hostProfile.not_added')}</span>}</p>
          </Box>
        )}

        <Box as="section" data-testid="listing-photos">
          <div>
            <h2>{t('hostProfile.photos')}</h2>
            <p className="ag-small">{!goal ? photos.length : photos.length >= goal
              ? t('hostProfile.gallery_done', '{{have}} photos ({{goal}} needed) ✓', { have: photos.length, goal })
              : t('hostProfile.gallery_short', '{{have}} of {{goal}} needed', { have: photos.length, goal })}</p>
          </div>
          {photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.slice(0, PHOTOS_SHOWN).map((u, i) => (
                <div key={u} className="relative aspect-square overflow-hidden rounded-[14px] bg-[var(--creme2)]">
                  <img src={sizedImage(u, 320)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  {i === PHOTOS_SHOWN - 1 && photos.length > PHOTOS_SHOWN && (
                    <span className="absolute inset-0 grid place-items-center bg-black/55 text-lg font-medium text-white">+{photos.length - PHOTOS_SHOWN}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Box>

        {/* Co-owners run the whole business, so they are the same on every listing's page. Adding or removing one saves at once. */}
        <OwnersSection onLeft={async () => { await refreshProvider(); nav('/'); }} />
      </div>
    </div>
  );
}
