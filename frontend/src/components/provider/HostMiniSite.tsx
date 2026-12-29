import React from 'react';
import { sizedImage } from '@/lib/photoSize';
import { useTranslation } from 'react-i18next';
import { Check, Copy, ShareNetwork, SealCheck, Star, Globe, CrownSimple, Info, Megaphone } from '@phosphor-icons/react';
import { Box, SecHead, Status, cx } from '@/components/ag';
import { toast } from 'sonner';
import { themeVars, useMode } from '@/lib/theme';
import SmartImg from '@/components/SmartImg';
import FaceImg from '@/components/FaceImg';
import PhotoViewer, { type ViewerPhoto } from '@/components/PhotoViewer';
import Sheet, { SheetHead } from '@/components/listing-detail/Sheet';
import { canBeVerified } from '@/lib/verified';

/** One badge in the (i) modal: its mark, what it says, and a line under it. */
function BadgeLine({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <p className="flex items-start gap-3 text-sm">
      <span className="mt-0.5 flex-none" aria-hidden="true">{icon}</span>
      <span><b className="font-medium text-[var(--ink-strong)]">{title}</b><br /><span className="ag-small">{body}</span></span>
    </p>
  );
}

/**
 * A host's mini website, laid out like the board's mock-up (Aangan Blue Print, "Profile: all
 * profiles should look like individual websites"): the address, a cover photo, the host's photo,
 * name, type, badge, experience and joining date, a rating, the page's actions (filled by the public
 * page), what they offer with photos and rates, the story and photos (tap to enlarge).
 *
 * Pure layout over `MiniSiteData`, so the business profile editor shows it as a live preview of
 * what is being typed, and the public page renders the same thing from the saved profile.
 * The app has the same component (src/components/HostMiniSite.tsx).
 */

export type MiniSiteItem = { name: string; price: number; unit?: string; photo?: string };

/** The page's parts the host can order and hide (backend lib/hostProfile.ts SITE_SECTIONS). */
export const SITE_SECTIONS = ['offers', 'services', 'about', 'photos', 'reviews'] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];
/** Reviews can be moved but never hidden. */
export const HIDEABLE_SECTIONS: readonly SiteSection[] = ['offers', 'services', 'about', 'photos'];

/** How the host set up their page (Customise your page): headline, notice, order, hidden parts. */
export type MiniSiteLayout = { tagline?: string; notice?: string; order?: SiteSection[]; hidden?: SiteSection[]; featured?: string };

/** Every section once, in the host's order, without the hidden ones. */
export function shownSections(site?: MiniSiteLayout | null): SiteSection[] {
  const order = (site?.order || []).filter((k, i, all) => SITE_SECTIONS.includes(k) && all.indexOf(k) === i);
  for (const k of SITE_SECTIONS) if (!order.includes(k)) order.push(k);
  return order.filter((k) => !(site?.hidden || []).includes(k) || !HIDEABLE_SECTIONS.includes(k));
}

export type MiniSiteData = {
  type: string;
  name: string;
  hostName?: string;
  avatar?: string;
  cover?: string;
  /** Documents checked by aangan: the blue tick. */
  verified: boolean;
  /** Paid plan live: the Member badge. */
  member?: boolean;
  /** The saved page address; the preview falls back to one made from the name. */
  slug?: string | null;
  experienceYears?: number;
  joinedAt?: string | null;
  rating?: number | null;
  reviewCount?: number;
  location?: string;
  about?: string;
  languages?: string[];
  items: MiniSiteItem[];
  gallery: string[];
  available: boolean;
  homeDelivery?: boolean;
  /** The business theme colour (palette key or "#RRGGBB", profile.theme); none keeps the viewer's own. */
  theme?: string | null;
  /** The host's own layout; none keeps the default order with everything shown. */
  site?: MiniSiteLayout | null;
};

/** The address a host's page will have: aanganerp.in/<type>/<business-name>. */
export function miniSiteSlug(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'my-business';
}

/**
 * Slots the public page fills (the editor preview leaves them empty):
 * - copyUrl: the page's live address; the address pill gets a Copy button.
 * - underAddress: under the address, e.g. the owner's "Your view / Guest view" switch.
 * - actions: the action row, right under the name (Ask to book, Save, Share; Customise page for the owner).
 * - ownerView: the host is looking at their own page ("Your view"); the badge info speaks to them.
 * - services, reviews: the page's listings and reviews, placed where the host's order puts them.
 */
export default function HostMiniSite({ data, copyUrl, underAddress, actions, ownerView = false, services, reviews }: {
  data: MiniSiteData; copyUrl?: string; underAddress?: React.ReactNode; actions?: React.ReactNode; ownerView?: boolean;
  services?: React.ReactNode; reviews?: React.ReactNode;
}) {
  // Re-render when dark mode is switched, so the business colour follows it.
  const [colourMode] = useMode();
  const { t } = useTranslation();
  // The (i) beside the badges: what the blue tick and the Business Pass each mean for this host.
  const [badgeInfo, setBadgeInfo] = React.useState(false);
  const infoId = React.useId();
  // The photo open full screen: the host's face, the cover, or one from the gallery.
  // The viewer gets a set: the face alone, or the cover and the photos together to browse.
  const [zoom, setZoom] = React.useState<{ photos: ViewerPhoto[]; index: number } | null>(null);
  const pictures: ViewerPhoto[] = [data.cover, ...data.gallery.slice(0, 12)]
    .filter((u, i, all): u is string => !!u && all.indexOf(u) === i)
    .map((u) => ({ src: u, alt: data.name }));
  const openPicture = (src: string) => setZoom({ photos: pictures, index: Math.max(0, pictures.findIndex((x) => x.src === src)) });
  const [copied, setCopied] = React.useState(false);
  const address = `aanganerp.in/${data.type}/${data.slug || miniSiteSlug(data.name)}`;
  const copy = () => {
    if (!copyUrl) return;
    navigator.clipboard?.writeText(copyUrl)
      .then(() => { setCopied(true); toast.success(t('ui.hostPage.link_copied')); window.setTimeout(() => setCopied(false), 1600); })
      .catch(() => {});
  };
  // The phone's share sheet where there is one (WhatsApp and the rest); otherwise the link is copied.
  const share = async () => {
    if (!copyUrl) return;
    const text = t('ui.hostPage.share_text', { name: data.name, url: copyUrl });
    try {
      if (navigator.share) await navigator.share({ title: data.name, text, url: copyUrl });
      else copy();
    } catch { /* the sheet was closed */ }
  };
  // relative + z-index: the cover is positioned, so a static photo would be painted under it.
  const avatarCls = 'relative z-[1] -mt-12 grid h-24 w-24 flex-none place-items-center overflow-hidden rounded-full border-4 border-[var(--surface)] bg-[var(--r-tint)] text-4xl font-medium text-[var(--r)] shadow-sm';
  const initial = (data.hostName || data.name || '?').trim().charAt(0).toUpperCase();
  const joined = data.joinedAt ? new Date(data.joinedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const stars = Math.round(data.rating || 0);
  const typeLabel = t(`categories.${data.type}`, { defaultValue: data.type });
  // The aangan Verified badge: homestays, drivers and guides only (lib/verified.ts).
  const verified = data.verified && canBeVerified(data.type);

  // The parts of the page the host can order and hide (Customise your page).
  const sections: Record<SiteSection, React.ReactNode> = {
    // What they offer: photo tiles with the rate.
    offers: data.items.length > 0 && (
        <section>
          <SecHead title={t(`miniSite.items_${data.type}`, { defaultValue: t('miniSite.items') })} className="!mt-0" />
          <div className="grid grid-cols-2 gap-2.5">
            {data.items.map((it, i) => (
              <div key={i} className="ag-card">
                {(it.photo || data.gallery[i]) ? <SmartImg src={sizedImage(it.photo || data.gallery[i], 640)} alt="" className="img" /> : <div className="img" />}
                <div className="body">
                  <span className="name truncate">{it.name}</span>
                  {it.price > 0 && (
                    <span className="ag-price">₹{it.price.toLocaleString('en-IN')} <span className="unit">{it.unit ? t(`profile.unit_${it.unit}`, { defaultValue: '' }) : ''}</span></span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ),
    services: services ?? null,
    about: (data.about || data.hostName || data.languages?.length) && (
        <Box as="section">
          <h2>{t('miniSite.about')}</h2>
          {data.hostName && <b className="font-medium text-[var(--ink-strong)]">{data.hostName}</b>}
          {data.about && <p className="whitespace-pre-line text-[15px] leading-[22px] text-[var(--ink7)]">{data.about}</p>}
          {data.languages && data.languages.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="mini-site-languages">
              <span className="ag-small mr-1">{t('detail.speaks')}</span>
              {data.languages.map((l) => (
                <span key={l} className="rounded-full border border-[var(--hairline)] bg-[var(--surface)] px-3 py-1 text-[13px] leading-[18px] text-[var(--ink-strong)]">{l}</span>
              ))}
            </div>
          )}
          {data.homeDelivery && <Status tone="ok" className="self-start">{t('miniSite.home_delivery')}</Status>}
        </Box>
      ),
    photos: data.gallery.length > 0 && (
        <section>
          <SecHead title={t('miniSite.photos')} className="!mt-0" />
          <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {data.gallery.slice(0, 12).map((src, i) => (
              <button key={i} type="button" onClick={() => openPicture(src)} data-testid={`mini-site-photo-${i}`}
                aria-label={t('miniSite.view_photo')} className="flex-none snap-start cursor-zoom-in p-0">
                <SmartImg src={sizedImage(src, 480)} alt="" className="aspect-[4/3] w-44 rounded-[18px] border border-[var(--warmline)] bg-[var(--creme2)] object-cover" />
              </button>
            ))}
          </div>
        </section>
      ),
    reviews: reviews ?? null,
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4" style={themeVars(data.theme, colourMode)} data-testid="host-mini-site">
      {/* The page's address, highlighted, with Copy on the live page. */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-center gap-2 self-start max-w-full rounded-full border border-[rgb(var(--r-rgb)/.35)] bg-[var(--r-tint)] py-1 pl-3 pr-1 text-[var(--ink-strong)]">
          <Globe size={16} className="flex-none text-[var(--r)]" aria-hidden="true" />
          <span className="min-w-0 truncate text-sm font-medium underline decoration-[var(--r)] decoration-1 underline-offset-4" data-testid="mini-site-address">{address}</span>
          {copyUrl ? (
            <span className="flex flex-none gap-1">
              <button type="button" onClick={copy} data-testid="host-page-copy"
                aria-label={t('listing.copylink', 'Copy link')} title={t('listing.copylink', 'Copy link')}
                className="grid h-8 w-8 place-items-center rounded-full bg-[var(--surface)] text-[var(--r)] hover:bg-[var(--r)] hover:text-[var(--on-r)]">
                {copied ? <Check size={16} weight="bold" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              </button>
              <button type="button" onClick={share} data-testid="host-page-share"
                aria-label={t('ui.hostPage.share')} title={t('ui.hostPage.share')}
                className="grid h-8 w-8 place-items-center rounded-full bg-[var(--surface)] text-[var(--r)] hover:bg-[var(--r)] hover:text-[var(--on-r)]">
                <ShareNetwork size={16} aria-hidden="true" />
              </button>
            </span>
          ) : <span className="w-2" />}
        </div>
        {underAddress}
      </div>

      {/* The host's notice ("Closed 1-5 Jan", "Snow chains needed"): first thing a traveller reads. */}
      {data.site?.notice && (
        <div className="flex items-start gap-3 rounded-[var(--r-card)] border border-[rgb(var(--r-rgb)/.35)] bg-[var(--r-tint)] p-3 text-[var(--ink-strong)]" role="note" data-testid="mini-site-notice">
          <Megaphone size={20} className="mt-0.5 flex-none text-[var(--r)]" aria-hidden="true" />
          <p className="m-0 whitespace-pre-line text-sm">{data.site.notice}</p>
        </div>
      )}

      {/* Cover */}
      <div className="relative aspect-[16/9] overflow-hidden rounded-[var(--r-card)] border border-[var(--warmline)] bg-[var(--creme2)]">
        {data.cover && (
          <button type="button" onClick={() => openPicture(data.cover!)} data-testid="mini-site-cover"
            aria-label={t('miniSite.view_photo')} title={t('miniSite.view_photo')} className="absolute inset-0 cursor-zoom-in p-0">
            <SmartImg src={sizedImage(data.cover, 1280)} alt="" className="h-full w-full object-cover" />
          </button>
        )}
        {!data.available && <Status className="absolute right-3 top-3">{t('miniSite.not_taking')}</Status>}
      </div>

      {/* Identity: photo, name with the two marks, type and joining date, stars, place.
          Beside the photo a phone of any size leaves too little room for the name, so the name, the badges and
          the experience all wrapped. Under 600px (every phone) the text goes below the photo, full width (as in the app). */}
      <div className="flex flex-col items-start gap-2 min-[600px]:flex-row min-[600px]:gap-4" data-testid="mini-site-identity">
        {data.avatar ? (
          // Tap the photo to see it full screen.
          <button type="button" onClick={() => setZoom({ photos: [{ src: data.avatar!, alt: data.hostName || data.name }], index: 0 })} aria-label={t('miniSite.view_photo')} title={t('miniSite.view_photo')}
            data-testid="host-avatar" className={cx(avatarCls, 'cursor-zoom-in p-0 transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--r)]')}>
            <FaceImg src={sizedImage(data.avatar, 320)} initial={initial} className="h-full w-full object-cover" />
          </button>
        ) : (
          <div className={avatarCls}>{initial}</div>
        )}
        <div className="grid w-full min-w-0 gap-1 min-[600px]:w-auto min-[600px]:flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="m-0 text-[28px] font-medium leading-[34px] tracking-[-.02em] text-[var(--ink7)]">{data.name || t('miniSite.your_business')}</h1>
            {/* A blue tick once aangan has checked the documents, and Member while the paid plan is live.
                They move to the next line together, never the (i) alone. */}
            {(verified || data.member) && (
              <span className="inline-flex items-center gap-2">
                {verified && (
                  <span title={t('miniSite.verified_title')} data-testid="badge-verified" className="inline-flex items-center text-sky-500">
                    <SealCheck size={24} weight="fill" aria-hidden="true" />
                    <span className="sr-only">{t('kyc.aangan_verified', 'Aangan Verified')}</span>
                  </span>
                )}
                {data.member && (
                  <Status tone="info" data-testid="badge-member"><CrownSimple size={14} weight="fill" aria-hidden="true" /> {t('miniSite.member')}</Status>
                )}
                <button type="button" onClick={() => setBadgeInfo(true)} aria-haspopup="dialog"
                  aria-label={t('miniSite.badges_info')} title={t('miniSite.badges_info')} data-testid="badge-info"
                  className="grid h-8 w-8 place-items-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink-strong)]">
                  <Info size={18} aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
          {data.site?.tagline && <p className="m-0 text-[15px] leading-[22px] text-[var(--ink7)]" data-testid="mini-site-tagline">{data.site.tagline}</p>}
          <p className="ag-small">
            {typeLabel}
            {data.experienceYears ? ` · ${t('profile.experience_years', { count: data.experienceYears })}` : ''}
          </p>
          {data.hostName && data.hostName !== data.name && <p className="ag-small">{data.hostName}</p>}
        </div>
      </div>

      {/* Rating, place and joining date: under the photo, from the left edge. */}
      <div className="-mt-2 grid gap-1" data-testid="mini-site-facts">
        <div className="flex items-center gap-1" aria-label={data.reviewCount ? `${(data.rating || 0).toFixed(1)} / 5` : t('miniSite.new')}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} size={16} weight={i <= stars ? 'fill' : 'regular'} className={i <= stars ? 'text-[var(--star)]' : 'text-[var(--ink-faint)]'} aria-hidden="true" />
          ))}
          {data.reviewCount ? <b className="ml-1 text-sm font-medium text-[var(--ink-strong)]">{(data.rating || 0).toFixed(1)}</b> : null}
          <span className="ag-small ml-1">{data.reviewCount ? `(${t('miniSite.reviews', { count: data.reviewCount })})` : t('miniSite.new')}</span>
        </div>
        {data.location && <p className="ag-small">{data.location}</p>}
        {joined && <p className="ag-small">{t('miniSite.joined', { date: joined })}</p>}
      </div>

      {actions}

      {/* The (i): a modal, so opening it doesn't push the page down. The host reads about their own
          badges; a traveller reads what the badges say about this host. */}
      {badgeInfo && (verified || data.member) && (
        <Sheet onClose={() => setBadgeInfo(false)} labelledBy={infoId} testid="badge-info-panel" closeTestid="badge-info-close">
          <SheetHead id={infoId} title={t('miniSite.badges_info')} />
          {verified && (
            <BadgeLine icon={<SealCheck size={20} weight="fill" className="text-sky-500" />}
              title={t(ownerView ? 'miniSite.badge_own_verified' : 'miniSite.badge_guest_verified')}
              body={t(ownerView ? 'miniSite.badge_own_verified_body' : 'miniSite.badge_guest_verified_body')} />
          )}
          {data.member ? (
            <BadgeLine icon={<CrownSimple size={20} weight="fill" className="text-[var(--r)]" />}
              title={t(ownerView ? 'miniSite.badge_own_member' : 'miniSite.badge_guest_member')}
              body={t(ownerView ? 'miniSite.badge_own_member_body' : 'miniSite.badge_guest_member_body')} />
          ) : ownerView && (
            <BadgeLine icon={<CrownSimple size={20} className="text-[var(--ink-muted)]" />}
              title={t('miniSite.badge_own_none')} body={t('miniSite.badge_own_none_body')} />
          )}
        </Sheet>
      )}

      {zoom && <PhotoViewer photos={zoom.photos} index={zoom.index} caption={data.hostName || data.name} onClose={() => setZoom(null)} testid="host-avatar-viewer" />}

      {/* What they offer, the story, the photos, the listings and the reviews, in the host's order. */}
      {shownSections(data.site).map((k) => <React.Fragment key={k}>{sections[k]}</React.Fragment>)}
    </div>
  );
}
