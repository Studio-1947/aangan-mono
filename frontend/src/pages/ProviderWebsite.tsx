import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, ArrowUpRight } from '@phosphor-icons/react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Fold from '@/components/provider/Fold';
import { useSeo } from '@/components/Seo';
import { Box, Button, ButtonLink, IconButton, MenuIcon, SelectField, TextArea, TextField } from '@/components/ag';
import { Icon } from '@/components/ag/Icon';
import { HIDEABLE_SECTIONS, SITE_SECTIONS, type SiteSection } from '@/components/provider/HostMiniSite';

/** Kept in step with backend lib/hostProfile.ts MAX_TAGLINE / MAX_NOTICE. */
const MAX_TAGLINE = 100;
const MAX_NOTICE = 200;

/**
 * Customise your page (/provider/website): how the host's public mini-site (HostPage, HostMiniSite)
 * looks to travellers. Kept simple, most wanted first, as the app's app/provider/website.tsx: links to
 * the photos and story (business profile form) and the colour (theme page), two short texts, and a
 * switch for each part. The order of the parts, and which listing Ask to book opens, sit in a closed
 * More options. Saved as `profile.site` through PATCH /providers/me (backend lib/hostProfile.ts siteRule).
 *
 * Reviews have no switch: they can be moved but never hidden, so travellers can always read them.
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

  return (
    <div className="ag-wrap">
      <div className="ag-main pb-[calc(var(--page-cta-h)+24px)]" data-testid="provider-website">
        <div>
          <p className="ag-host-typeline">{t(`ob.wz.t_${type}`, { defaultValue: type })}</p>
          <h1 className="ag-host-tabh">{t('site.title', 'Customise your page')}</h1>
          <p className="ag-small mt-3">{t('site.subtitle')}</p>
        </div>

        {/* The look: photos, story and colour are set on their own pages. */}
        <Box data-testid="site-look">
          <h2>{t('site.look')}</h2>
          <nav className="ag-menu" aria-label={t('site.look')}>
            <Link to="/provider/profile/edit" data-testid="site-to-profile">
              <MenuIcon><Icon name="person" /></MenuIcon>
              <span className="ag-mlab">{t('site.to_photos')}<span className="ag-small">{t('site.to_photos_sub')}</span></span>
              <ArrowUpRight size={18} className="flex-none text-[var(--r)]" aria-hidden="true" />
            </Link>
            <Link to="/theme?for=business" data-testid="site-to-theme">
              <MenuIcon><Icon name="sun" /></MenuIcon>
              <span className="ag-mlab">{t('site.to_colour')}<span className="ag-small">{t('site.to_colour_sub')}</span></span>
              <ArrowUpRight size={18} className="flex-none text-[var(--r)]" aria-hidden="true" />
            </Link>
          </nav>
        </Box>

        {/* Words at the top of the page: one line under the name, and a notice above the cover. */}
        <Box data-testid="site-words">
          <h2>{t('site.words')}</h2>
          <TextField label={t('site.tagline')} value={form.tagline} maxLength={MAX_TAGLINE} hint={t('site.tagline_hint')}
            onChange={(e) => set({ tagline: e.target.value })} data-testid="site-tagline" />
          <TextArea label={t('site.notice')} rows={2} value={form.notice} maxLength={MAX_NOTICE} hint={t('site.notice_hint')}
            onChange={(e) => set({ notice: e.target.value })} data-testid="site-notice" />
        </Box>

        {/* Which parts show. Always in the same order here, so a switch never jumps. */}
        <Box data-testid="site-sections">
          <h2>{t('site.sections')}</h2>
          <p className="ag-small">{t('site.sections_note')}</p>
          {HIDEABLE_SECTIONS.map((k) => (
            <label key={k} className="ag-host-switch">
              <span><b>{t(`site.sec_${k}`)}</b></span>
              <input type="checkbox" role="switch" checked={!form.hidden.includes(k)}
                onChange={(e) => toggleShown(k, e.target.checked)} data-testid={`site-show-${k}`} />
            </label>
          ))}
        </Box>

        {/* Rarely needed, so closed: the order of the parts, and which listing Ask to book opens. */}
        <Fold title={t('site.more')} summary={t('site.more_sub')} testid="site-more">
          <div>
            <b className="font-medium text-[var(--ink-strong)]">{t('site.order')}</b>
            <p className="ag-small">{t('site.order_note')}</p>
          </div>
          <ol className="grid gap-2" data-testid="site-section-list">
            {form.order.map((k, i) => {
              const name = t(`site.sec_${k}`);
              return (
                <li key={k} className="flex items-center gap-2" data-testid={`site-section-${k}`}>
                  <span className={`min-w-0 flex-1 font-medium ${form.hidden.includes(k) ? 'text-[var(--ink-muted)]' : 'text-[var(--ink-strong)]'}`}>{i + 1}. {name}</span>
                  <IconButton small className="disabled:cursor-default disabled:opacity-40" label={t('site.move_up', { name })} disabled={i === 0}
                    onClick={() => move(k, -1)} data-testid={`site-up-${k}`}><ArrowUp aria-hidden="true" /></IconButton>
                  <IconButton small className="disabled:cursor-default disabled:opacity-40" label={t('site.move_down', { name })} disabled={i === form.order.length - 1}
                    onClick={() => move(k, 1)} data-testid={`site-down-${k}`}><ArrowDown aria-hidden="true" /></IconButton>
                </li>
              );
            })}
          </ol>
          {listingsFailed && <p className="ag-small" role="status" data-testid="site-listings-failed">{t('site.listings_failed')}</p>}
          {own.length > 1 && (
            <SelectField label={t('site.featured')} hint={t('site.featured_label')} value={form.featured}
              onChange={(e) => set({ featured: e.target.value })} data-testid="site-featured-select">
              <option value="">{t('site.featured_first')}</option>
              {own.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </SelectField>
          )}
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
