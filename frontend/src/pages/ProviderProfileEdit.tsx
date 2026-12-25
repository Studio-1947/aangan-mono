import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { MagnifyingGlass, Check, CircleNotch as Loader2 } from '@phosphor-icons/react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { uploadImage } from '@/lib/uploadImage';
import AvatarUploader from '@/components/provider/AvatarUploader';
import { useAppStatus } from '@/context/AppStatus'; // TEMPORARY(legal-pause)
import MultiChips from '@/components/provider/MultiChips';
import Fold from '@/components/provider/Fold';
import InviteHostLink from '@/components/provider/InviteHostLink';
import { useSeo } from '@/components/Seo';
import { Box, Button, Chip, Chips, SelectField, TextArea, TextField } from '@/components/ag';
import { sizedImage } from '@/lib/photoSize';
import useGoBack from '@/hooks/useGoBack';
import { useMyBusiness } from '@/hooks/useMyBusiness';
import { experienceOptions, languageOptions, last10, splitLangs } from '@/lib/hostProfile';

/**
 * The business profile's form, opened from Edit on the business profile (pages/ProviderProfile):
 * what is the same for the whole business (its name, phone and cover, the person behind it), saved
 * through PATCH /providers/me (`profile`), which checks each field and copies it onto every listing
 * (backend lib/hostProfile.ts). The app has the same screen (app/provider/edit-profile.tsx).
 *
 * Everything about one service lives on that listing's page (/provider/listings/:id).
 */

/** A labelled group for controls that are not a single field (chips, uploads). */
function Group({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium text-[var(--ink-strong)]">{label}</span>
      {children}
      {hint && <span className="text-xs text-[var(--ink-muted)]">{hint}</span>}
    </div>
  );
}

function Toggle({ on, onChange, label, note, testid }: { on: boolean; onChange: (v: boolean) => void; label: string; note?: string; testid?: string }) {
  // The prototype's label.switch: title and note on the left, a 52x32 switch on the right.
  return (
    <label className="ag-host-switch">
      <span>
        <b>{label}</b>
        {note && <span className="ag-small">{note}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid={testid} />
    </label>
  );
}


/** Pick up to ten driver listings to recommend to guests. */
function DriverPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const [drivers, setDrivers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    api.get('/listings?type=driver').then((r) => setDrivers(r.data.items || [])).catch(() => setDrivers([]));
  }, []);
  const shown = drivers.filter((d) => !q || `${d.title} ${d.location}`.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < 10 ? [...selected, id] : selected);
  return (
    <div className="grid gap-2.5" data-testid="recommended-drivers">
      <label className="relative">
        <MagnifyingGlass size={18} className="absolute left-5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('hostProfile.find_driver')} aria-label={t('hostProfile.find_driver')} className="ag-in !pl-12" />
      </label>
      <Chips>
        {shown.map((d) => {
          const on = selected.includes(d.id);
          return (
            <Chip key={d.id} on={on} onClick={() => toggle(d.id)} className="max-w-full">
              {on && <Check weight="bold" aria-hidden="true" />}<span className="truncate">{d.title} · {d.location}</span>
            </Chip>
          );
        })}
      </Chips>
      <p className="ag-small">{t('hostProfile.drivers_selected', { count: selected.length })}</p>
    </div>
  );
}

export default function ProviderProfileEdit() {
  const { t } = useTranslation();
  const { home_delivery: deliveryOn } = useAppStatus(); // TEMPORARY(legal-pause)
  useSeo({ title: t('hostProfile.edit_title') });
  const { user, refresh } = useAuth();
  const { provider, type, kinds, loadFailed, retry } = useMyBusiness('/provider/profile/edit');

  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState<string | null>(null);
  const [photoPending, setPhotoPending] = useState(false);
  // Built once per business, so a refresh of the account does not wipe edits typed here.
  useEffect(() => {
    if (!provider) return;
    const e = provider.extras || {};
    setForm({
      business_name: provider.business_name || '',
      contact_phone: provider.contact_phone || '',
      // The business page's cover (the public /business page); each listing can have its own on its page.
      cover: (provider.images || [])[0] || '',
      // One photo per person: a main owner without a business photo yet starts from their own.
      host_avatar: e.host_avatar || (provider.user_id === user?.id ? user?.avatar || '' : ''),
      host_name: e.host_name || '',
      whatsapp: e.whatsapp || '',
      // An empty WhatsApp means "same as the phone" (the server and the public page read it so).
      sameWhatsapp: !e.whatsapp || last10(e.whatsapp) === last10(provider.contact_phone),
      available: e.available !== false,
      languages: (Array.isArray(e.languages) ? e.languages : []).join(', '),
      experience_years: e.experience_years ?? '',
      host_bio: e.host_bio || '',
      intro_video: e.intro_video || '',
      recommended_drivers: Array.isArray(e.recommended_drivers) ? e.recommended_drivers : [],
      home_delivery: e.home_delivery === true,
      // guide (the person; their kinds of guiding and seasons are on each guiding listing)
      age: e.age ?? '',
      gender: e.gender || '',
      // shop
      shop_kind: e.shop_kind || '',
    });
    setPhotoPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per business, see above
  }, [provider?.id]);

  const runs = (k: string) => kinds.includes(k);

  // Back to the profile: one step back when it was opened from there, else straight to it.
  const leave = useGoBack('/provider/profile');

  // The fixed save bar covers the page's end: the page leaves room for it through --page-cta-h,
  // as the item page's book bar does (ReserveSection).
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

  const set = (patch: any) => setForm((f: any) => ({ ...f, ...patch }));

  const uploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading('cover');
    try { set({ cover: await uploadImage(file) }); }
    catch (err) { setError(typeof err === 'string' ? err : t('kyc.uploadFailed')); }
    finally { setUploading(null); }
  };
  const uploadAvatar = async (file: File) => {
    setUploading('host_avatar');
    try {
      set({ host_avatar: await uploadImage(file) });
      setPhotoPending(true);
    }
    catch (err) { setError(typeof err === 'string' ? err : t('kyc.uploadFailed')); }
    finally { setUploading(null); }
  };
  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError('');
    const num = (v: any) => (v === '' || v === null || v === undefined ? undefined : Number(v));
    // Only what is the whole business's: a listing's offers and photos are saved on its own page.
    const profile: Record<string, unknown> = {
      host_avatar: form.host_avatar,
      whatsapp: form.sameWhatsapp ? '' : form.whatsapp.trim(),
      languages: form.languages.split(',').map((s: string) => s.trim()).filter(Boolean),
      host_bio: form.host_bio,
      // The intro video is no longer offered; saving clears one a host uploaded before.
      intro_video: '',
      // Social links are no longer asked for; saving clears any a host added before.
      social: {},
    };
    if (num(form.experience_years) !== undefined) profile.experience_years = num(form.experience_years);
    // `available` is copied onto every listing by the server, so it is sent only to undo a
    // business-wide pause; otherwise a profile save would switch each paused listing back on.
    if (provider?.extras?.available === false) profile.available = form.available;
    // A car's numbers and a guide's kinds and seasons are saved on each listing's page. The rest is
    // asked of every kind the business runs.
    const sells = runs('cafe') || runs('shop');
    if (runs('homestay') || runs('guide') || sells) profile.host_name = form.host_name.trim();
    if (runs('homestay') || sells) profile.recommended_drivers = form.recommended_drivers;
    if (sells) profile.home_delivery = form.home_delivery;
    if (runs('shop')) profile.shop_kind = form.shop_kind.trim();
    if (runs('guide')) {
      if (form.gender) profile.gender = form.gender;
      if (num(form.age) !== undefined) profile.age = num(form.age);
    }
    const body: Record<string, unknown> = { profile };
    if (form.business_name.trim() && form.business_name.trim() !== provider.business_name) body.business_name = form.business_name.trim();
    if (form.contact_phone.trim() && form.contact_phone.trim() !== provider.contact_phone) body.contact_phone = form.contact_phone.trim();
    if (form.cover && form.cover !== (provider.images || [])[0]) body.cover_image = form.cover;
    try {
      await api.patch('/providers/me', body);
      // refresh() reloads the account too: the business photo is also the owner's own photo.
      await refresh();
      toast.success(t('hostProfile.saved'));
      leave();
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || t('ui.providerProfile.could_not_save'));
    } finally {
      setBusy(false);
    }
  };

  // One kind: its own word for the name ("Property name"); several: the business's name.
  const nameLabel = kinds.length > 1 ? t('hostProfile.business_name') : type === 'homestay' ? t('hostProfile.property_name') : type === 'guide' ? t('hostProfile.business_name_guide') : t('hostProfile.business_name');

  if (!form) {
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

  const sellsLocally = runs('cafe') || runs('shop');
  const recommendsDrivers = runs('homestay') || sellsLocally;
  // Saved as paused for the whole business (the old business-wide switch), not just edited off here.
  const pausedAll = provider?.extras?.available === false;
  const langs = splitLangs(form.languages);

  return (
    <div className="ag-wrap">
      <div className="ag-main pb-[calc(var(--page-cta-h)+24px)]" data-testid="provider-profile-edit">
        <div>
          <h1 className="ag-host-tabh">{t('hostProfile.edit_title')}</h1>
        </div>

        {/* Taking bookings is per listing (on the profile). The business-wide switch shows only for a
            host who paused everything with it, so they can undo it, as on the dashboard (decision 2026-11-24). */}
        {(pausedAll || (deliveryOn && sellsLocally)) && (
          <Box as="section" className="ag-host-switches">
            {pausedAll && (
              <Toggle on={form.available} onChange={(v) => set({ available: v })} testid="profile-available"
                label={t('host.taking', 'Taking bookings')}
                note={form.available ? t('host.avail_on', 'Available. Travellers can ask to book.') : t('host.avail_off', 'Not available right now. Your listings show as paused.')} />
            )}
            {pausedAll && (
              // Undoing the business-wide pause turns every listing back on; each can then be paused on its own.
              <p className="ag-small -mt-1">{t('hostProfile.unpause_note', 'Switching this on turns every listing back on. Then pause any one on its own card.')}</p>
            )}
            {/* TEMPORARY(legal-pause): hidden while delivery is paused; the saved setting is kept and returns with it. */}
            {deliveryOn && sellsLocally && (
              <div>
                <Toggle on={form.home_delivery} onChange={(v) => set({ home_delivery: v })} testid="profile-home-delivery"
                  label={runs('cafe') ? t('hostProfile.home_delivery') : t('hostProfile.home_delivery_shop')}
                  note={runs('cafe') ? t('hostProfile.home_delivery_cafe_note') : t('hostProfile.home_delivery_shop_note')} />
              </div>
            )}
          </Box>
        )}

        {/* The business itself: its name and how guests reach it. */}
        <Fold open title={t('pd.business', 'Business')} summary={[form.business_name, form.contact_phone].filter(Boolean).join(' · ')} testid="profile-business">
          <TextField label={nameLabel} value={form.business_name} onChange={(e) => set({ business_name: e.target.value })} />
          {runs('shop') && (
            <TextField label={t('hostProfile.shop_kind')} value={form.shop_kind} onChange={(e) => set({ shop_kind: e.target.value })}
              placeholder={t('hostProfile.shop_kind_ph')} data-testid="profile-shop-kind" />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t('hostProfile.phone')} value={form.contact_phone} onChange={(e) => set({ contact_phone: e.target.value })} inputMode="tel" />
            {/* Usually the same number the host signed in with (the code came on WhatsApp): a tick, not a second entry. */}
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-[var(--ink-strong)]">{t('hostProfile.whatsapp')}</span>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--ink7)]">
                <input type="checkbox" checked={form.sameWhatsapp} onChange={(e) => set({ sameWhatsapp: e.target.checked })}
                  className="h-5 w-5 accent-[var(--r)]" data-testid="profile-same-whatsapp" />
                {t('ui.editProfile.same_as_phone')}
              </label>
              {!form.sameWhatsapp && (
                <TextField aria-label={t('hostProfile.whatsapp')} value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })}
                  type="tel" inputMode="tel" placeholder="98765 43210" data-testid="profile-whatsapp" />
              )}
            </div>
          </div>
          <Group label={t('hostProfile.cover')}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                {form.cover
                  ? <img src={sizedImage(form.cover, 480)} alt="" className="aspect-[16/9] w-44 rounded-[18px] border border-[var(--warmline)] object-cover" />
                  : <div className="aspect-[16/9] w-44 rounded-[18px] border-2 border-dashed border-[var(--outline)]" />}
                {uploading === 'cover' && (
                  <div className="absolute inset-0 grid place-items-center rounded-[18px] bg-black/45 text-white" data-testid="profile-cover-uploading">
                    <Loader2 size={24} className="animate-spin" aria-hidden="true" />
                  </div>
                )}
              </div>
              <label className={`ag-btn sm cursor-pointer${uploading === 'cover' ? ' pointer-events-none opacity-70' : ''}`} aria-busy={uploading === 'cover'}>
                {uploading === 'cover' && <Loader2 className="animate-spin" aria-hidden="true" />}
                <span>{uploading === 'cover' ? t('common.uploading') : t('hostProfile.change_cover')}</span>
                <input type="file" accept="image/*" className="sr-only" onChange={uploadCover} disabled={uploading === 'cover'} data-testid="profile-cover-input" />
              </label>
            </div>
          </Group>
        </Fold>

        {/* The person behind it: what travellers read and watch before they ask. */}
        <Fold title={t('hostProfile.about_you')} id="about" open
          summary={[form.host_name, langs.join(', ')].filter(Boolean).join(' · ')} testid="profile-about">
          <AvatarUploader src={form.host_avatar} initial={(form.host_name || form.business_name || '?').charAt(0).toUpperCase()}
            uploading={uploading === 'host_avatar'} onFile={uploadAvatar} onRemove={() => { set({ host_avatar: '' }); setPhotoPending(true); }}
            label={runs('homestay') ? t('hostProfile.owner_photo') : t('hostProfile.your_photo')} />
          {photoPending && <p className="ag-small text-[var(--r)]" data-testid="profile-photo-pending">{t('hostProfile.photo_pending', 'Save profile to use this photo everywhere.')}</p>}
          {(runs('homestay') || runs('guide') || sellsLocally) && (
            <TextField label={runs('homestay') ? `${t('hostProfile.host_name')} *` : sellsLocally ? `${t('hostProfile.owner_name')} *` : t('hostProfile.your_name')}
              value={form.host_name} onChange={(e) => set({ host_name: e.target.value })} data-testid="profile-host-name" />
          )}
          {/* Tap to pick: the four languages the app itself speaks. One saved earlier outside them stays as a pill. */}
          <div data-testid="profile-languages">
            <Group label={t('hostProfile.languages')}>
              <MultiChips options={languageOptions(langs)} selected={langs}
                onChange={(v) => set({ languages: v.join(', ') })} label={(o) => t(`hostProfile.lang_${o.toLowerCase()}`, o)} />
            </Group>
          </div>
          {/* Experience, and a guide's age and gender, share one row instead of a half-empty one each. */}
          <div className={`grid gap-4 ${runs('guide') ? 'sm:grid-cols-3' : 'sm:max-w-[16rem]'}`}>
            <SelectField label={t('hostProfile.experience')} value={String(form.experience_years ?? '')} onChange={(e) => set({ experience_years: e.target.value })} data-testid="profile-experience">
              <option value="">{t('hostProfile.seats_pick', 'Choose')}</option>
              {experienceOptions(form.experience_years).map((n) => (
                <option key={n} value={String(n)}>{n === 0 ? t('hostProfile.exp_new', 'Less than a year') : t('hostProfile.exp_n', { count: n })}</option>
              ))}
            </SelectField>
            {runs('guide') && (
              <>
                <TextField label={t('hostProfile.age')} type="number" min={18} max={90} value={form.age} onChange={(e) => set({ age: e.target.value })} />
                <SelectField label={t('hostProfile.gender')} value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
                  <option value="">—</option>
                  {['male', 'female', 'other'].map((g) => <option key={g} value={g}>{t(`profile.gender_${g}`)}</option>)}
                </SelectField>
              </>
            )}
          </div>
          <TextArea label={t('hostProfile.bio')} rows={4} value={form.host_bio} onChange={(e) => set({ host_bio: e.target.value })} />
        </Fold>

        {/* Who drives guests on (homestays, cafes, shops): always open, in its own card. */}
        {recommendsDrivers && (
          <Box as="section" data-testid="profile-drivers">
            <h2>{t('hostProfile.recommended_drivers')}</h2>
            <DriverPicker selected={form.recommended_drivers} onChange={(recommended_drivers) => set({ recommended_drivers })} />
          </Box>
        )}

        {/* The host's referral link, open as on the profile. Not part of the form, so it comes last. */}
        <InviteHostLink />
      </div>

      {/* Save, as the prototype's "Save profile" button, in a bar that stays above the tab bar
          (the item page's .ag-bookbar), so it is in reach from every card. */}
      <div ref={saveBarRef} className="ag-bookbar ag-host-savebar pair" data-testid="profile-savebar">
        <div className="ag-wrap">
          <p className={`msg ${error ? 'text-[var(--fail)]' : 'text-[var(--ink-muted)]'}`} role={error ? 'alert' : undefined} data-testid="profile-msg">
            {error || (photoPending ? t('hostProfile.photo_pending', 'Save profile to use this photo everywhere.') : t('hostProfile.save_hint'))}
          </p>
          {/* The page's main action, so it uses the filled primary button like the wizard's Next. */}
          <Button variant="primary" go onClick={save} disabled={busy || !!uploading} data-testid="profile-save">{busy ? t('common.loading') : photoPending ? t('hostProfile.save_photo', 'Save photo & profile') : t('hostProfile.save')}</Button>
          <Button variant="text" onClick={leave} disabled={busy} data-testid="profile-cancel">{t('common.cancel')}</Button>
        </div>
      </div>

    </div>
  );
}
