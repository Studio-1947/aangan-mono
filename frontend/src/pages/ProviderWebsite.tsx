import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown } from '@phosphor-icons/react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Fold from '@/components/provider/Fold';
import { useSeo } from '@/components/Seo';
import { Button, ButtonLink, IconButton, SelectField, TextArea, TextField } from '@/components/ag';
import { HIDEABLE_SECTIONS, SITE_SECTIONS, type SiteSection } from '@/components/provider/HostMiniSite';

/** Kept in step with backend lib/hostProfile.ts MAX_TAGLINE / MAX_NOTICE. */
const MAX_TAGLINE = 100;
const MAX_NOTICE = 200;

/**
 * Customise your page (/provider/website): how the host's public mini-site (HostPage, HostMiniSite)
 * looks to travellers, beyond what the business profile says. A headline under the name, a notice
 * at the top ("Closed 1-5 Jan"), which parts show and in what order, and which listing Ask to book
 * opens. Saved as `profile.site` through PATCH /providers/me (backend lib/hostProfile.ts siteRule).
 *
 * The colour, cover, photo and story already have their own pages; this one links to them.
 * Reviews can be moved but never hidden: travellers must always be able to read them.
 */
export default function ProviderWebsite() {
  const { t } = useTranslation();
  useSeo({ title: t('site.title', 'Customise your page') });
  const nav = useNavigate();
  const { user, loading: authLoading, provider, refreshProvider } = useAuth() as any;

  useEffect(() => {
    if (authLoading) return;
    if (!user) { nav('/login?next=/provider/website'); return; }
    if (user.role !== 'provider') nav('/provider/onboard');
  }, [authLoading, user, nav]);

  // A host account with no business yet has no page to customise: go to setup, as the profile does.
  const [loadFailed, setLoadFailed] = useState(false);
  const checkBusiness = React.useCallback(() => {
    setLoadFailed(false);
    api.get('/providers/me')
      .then((r) => { if (!r.data?.provider) nav('/provider/onboard', { replace: true }); else refreshProvider?.(); })
      .catch((e) => { if (e?.response?.status === 404) nav('/provider/onboard', { replace: true }); else setLoadFailed(true); });
  }, [nav, refreshProvider]);
  useEffect(() => {
    if (authLoading || user?.role !== 'provider' || provider) return;
    checkBusiness();
  }, [authLoading, user?.role, provider, checkBusiness]);

  const [listings, setListings] = useState<any[]>([]);
  const [listingsFailed, setListingsFailed] = useState(false);
  useEffect(() => {
    api.get('/bookings/provider').then((r) => setListings(r.data.listings || [])).catch(() => setListingsFailed(true));
  }, []);
  const own = useMemo(() => listings.filter((l) => l.provider_id === provider?.id)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), [listings, provider?.id]);

  // The form, built once per business from what is saved.
  const [form, setForm] = useState<{ tagline: string; notice: string; order: SiteSection[]; hidden: SiteSection[]; featured: string } | null>(null);
  useEffect(() => {
    if (!provider) return;
    const s = provider.extras?.site || {};
    const order: SiteSection[] = (Array.isArray(s.order) ? s.order : []).filter((k: any, i: number, all: any[]) => SITE_SECTIONS.includes(k) && all.indexOf(k) === i);
    for (const k of SITE_SECTIONS) if (!order.includes(k)) order.push(k);
    setForm({
      tagline: s.tagline || '',
      notice: s.notice || '',
      order,
      hidden: (Array.isArray(s.hidden) ? s.hidden : []).filter((k: any) => HIDEABLE_SECTIONS.includes(k)),
      featured: s.featured || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per business, as the profile does
  }, [provider?.id]);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (patch: Partial<NonNullable<typeof form>>) => {
    setMsg((m) => (m?.ok ? null : m));
    setForm((f) => (f ? { ...f, ...patch } : f));
  };

  // The fixed save bar covers the page's end: the page leaves room for it (as ProviderProfile).
  const saveBarRef = useRef<HTMLDivElement>(null);
  const formReady = !!form;
  useEffect(() => {
    const el = saveBarRef.current;
    if (!el) return;
    const root = document.documentElement;
    const setH = () => root.style.setProperty('--page-cta-h', `${el.offsetHeight}px`);
    setH();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(setH) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); root.style.removeProperty('--page-cta-h'); };
  }, [formReady]);

  const move = (k: SiteSection, by: -1 | 1) => {
    if (!form) return;
    const order = [...form.order];
    const i = order.indexOf(k);
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    set({ order });
  };
  const toggleShown = (k: SiteSection, on: boolean) => {
    if (!form) return;
    set({ hidden: on ? form.hidden.filter((x) => x !== k) : [...form.hidden, k] });
  };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.patch('/providers/me', {
        profile: {
          site: {
            tagline: form.tagline.trim(), notice: form.notice.trim(),
            order: form.order, hidden: form.hidden,
            ...(form.featured ? { featured: form.featured } : {}),
          },
        },
      });
      await refreshProvider?.();
      setMsg({ ok: true, text: t('site.saved', 'Saved. Your page now shows these changes.') });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.detail || t('ui.providerProfile.could_not_save') });
    } finally {
      setBusy(false);
    }
  };

  if (!form) {
    if (loadFailed) {
      return (
        <div className="ag-wrap"><div className="ag-main" data-testid="site-load-failed">
          <p className="ag-small">{t('ui.providerProfile.load_failed', 'Could not open your business profile. Check your connection.')}</p>
          <Button onClick={checkBusiness}>{t('common.retry', 'Try again')}</Button>
        </div></div>
      );
    }
    return <div className="ag-wrap"><div className="ag-main"><p className="ag-small">{t('common.loading')}</p></div></div>;
  }

  const type: string = provider?.business_type || '';
  const shownCount = form.order.filter((k) => !form.hidden.includes(k)).length;
  const featured = own.find((l) => l.id === form.featured);

  return (
    <div className="ag-wrap">
      <div className="ag-main pb-[calc(var(--page-cta-h)+24px)]" data-testid="provider-website">
        <div>
          <p className="ag-host-typeline">{t(`ob.wz.t_${type}`, { defaultValue: type })}</p>
          <h1 className="ag-host-tabh">{t('site.title', 'Customise your page')}</h1>
          <p className="ag-small mt-3">{t('site.subtitle', 'Choose what travellers see first on your page, and in what order.')}</p>
        </div>

        {/* Words at the top of the page: a headline under the name, and a notice above the cover. */}
        <Fold title={t('site.words', 'Headline and notice')} open
          summary={form.tagline || form.notice ? [form.tagline, form.notice].filter(Boolean).join(' · ') : undefined} testid="site-words">
          <TextField label={t('site.tagline', 'Headline')} value={form.tagline} maxLength={MAX_TAGLINE}
            hint={t('site.tagline_hint', 'One line under your name, e.g. "Family homestay with a Kanchenjunga view".')}
            onChange={(e) => set({ tagline: e.target.value })} data-testid="site-tagline" />
          <TextArea label={t('site.notice', 'Notice')} rows={2} value={form.notice} maxLength={MAX_NOTICE}
            hint={t('site.notice_hint', 'Shown at the top of your page, e.g. "Closed 1-5 January". Leave empty for none.')}
            onChange={(e) => set({ notice: e.target.value })} data-testid="site-notice" />
        </Fold>

        {/* Which parts show, and in what order. */}
        <Fold title={t('site.sections', 'Sections')} open summary={t('site.sections_shown', { count: shownCount, defaultValue: '{{count}} shown' })} testid="site-sections">
          <p className="ag-small">{t('site.sections_note', 'Move a section up or down. Reviews always show.')}</p>
          <ol className="grid gap-2" data-testid="site-section-list">
            {form.order.map((k, i) => {
              const hideable = HIDEABLE_SECTIONS.includes(k);
              const on = !form.hidden.includes(k);
              const name = t(`site.sec_${k}`);
              return (
                <li key={k} className="flex items-center gap-2" data-testid={`site-section-${k}`}>
                  <span className="flex flex-none gap-1">
                    <IconButton small className="disabled:cursor-default disabled:opacity-40" label={t('site.move_up', { name, defaultValue: 'Move {{name}} up' })} disabled={i === 0}
                      onClick={() => move(k, -1)} data-testid={`site-up-${k}`}><ArrowUp aria-hidden="true" /></IconButton>
                    <IconButton small className="disabled:cursor-default disabled:opacity-40" label={t('site.move_down', { name, defaultValue: 'Move {{name}} down' })} disabled={i === form.order.length - 1}
                      onClick={() => move(k, 1)} data-testid={`site-down-${k}`}><ArrowDown aria-hidden="true" /></IconButton>
                  </span>
                  <label className={`ag-host-switch min-w-0 flex-1${hideable ? '' : ' cursor-default'}`}>
                    <span>
                      <b>{name}</b>
                      <span className="ag-small">{hideable ? (on ? t('site.shown', 'Shown') : t('site.hidden', 'Hidden')) : t('site.always', 'Always shown')}</span>
                    </span>
                    <input type="checkbox" role="switch" checked={on} disabled={!hideable}
                      onChange={(e) => toggleShown(k, e.target.checked)} data-testid={`site-show-${k}`} />
                  </label>
                </li>
              );
            })}
          </ol>
        </Fold>

        {listingsFailed && (
          <p className="ag-small" role="status" data-testid="site-listings-failed">
            {t('site.listings_failed', 'Could not load your listings, so the Ask to book choice is not shown. Reload to try again.')}
          </p>
        )}

        {/* Which listing the page's Ask to book (and Save) opens. */}
        {own.length > 1 && (
          <Fold title={t('site.featured', 'Ask to book opens')} summary={featured?.title || t('site.featured_first', 'Your first listing')} testid="site-featured">
            <SelectField label={t('site.featured_label', 'Listing for Ask to book')} value={form.featured}
              onChange={(e) => set({ featured: e.target.value })} data-testid="site-featured-select">
              <option value="">{t('site.featured_first', 'Your first listing')}</option>
              {own.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </SelectField>
          </Fold>
        )}

        {/* The look: colour, cover, photo and story are set on their own pages. */}
        <Fold title={t('site.look', 'Colour, cover and story')} testid="site-look">
          <p className="ag-small">{t('site.look_note', 'Your colour, cover photo, your photo and your story are set on their own pages.')}</p>
          <div className="ag-row">
            <ButtonLink size="sm" go to="/theme?for=business" data-testid="site-to-theme">{t('theme.title', 'Theme colour')}</ButtonLink>
            <ButtonLink size="sm" go to="/provider/profile" data-testid="site-to-profile">{t('hostProfile.title', 'Business profile')}</ButtonLink>
          </div>
        </Fold>
      </div>

      <div ref={saveBarRef} className="ag-bookbar ag-host-savebar" data-testid="site-savebar">
        <div className="ag-wrap">
          {msg?.ok ? (
            <div className="ag-host-saverow" data-testid="site-saved-actions">
              <p className="msg text-[var(--ok)]">{msg.text}</p>
              <Button variant="text" onClick={() => setMsg(null)}>{t('ui.providerProfile.keep_editing')}</Button>
              {provider?.page_path && <ButtonLink to={provider.page_path} go data-testid="site-open-page">{t('ui.hostExtras.open_my_page')}</ButtonLink>}
            </div>
          ) : (
            <>
              <p className={`msg ${msg ? 'text-[var(--fail)]' : 'text-[var(--ink-muted)]'}`} role={msg ? 'alert' : undefined} data-testid="site-msg">
                {msg ? msg.text : t('site.save_hint', 'Changes show on your page once saved.')}
              </p>
              <Button variant="primary" go onClick={save} disabled={busy} data-testid="site-save">{busy ? t('common.loading') : t('site.save', 'Save page')}</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
