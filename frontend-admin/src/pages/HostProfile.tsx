import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, CheckCircle2, MessageCircle, Phone, ShieldCheck, Trash2, XCircle, Undo2, Loader2, CircleDot } from 'lucide-react';
import api from '@/lib/api';
import { useAdminData } from '@/context/AdminDataContext';
import { Page, PageHeader, DataGate, Card, Pill, GhostButton, ActionMessage } from '@/components/layout/Page';
import StatCard from '@/components/admin/StatCard';
import ListingEditor, { HOST_NOTES_EVENT } from '@/components/admin/ListingEditor';
import { ListSearch, matches } from '@/components/Filters';
import { Avatar, PropertyThumb } from '@/components/admin/Pictures';
import { bookingState, typeLabel } from '@/lib/insights';
import {
  type AdminKycDoc, type Decision, type ReviewTarget, ReviewDialog, Thumb, Viewer, useDocFiles, docLabel, when, STATUS_TONE,
} from '@/pages/KycReview';

const STEP_TEXT: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  review_documents: { label: 'Waiting for your document review', tone: 'warn' },
  upload_documents: { label: 'Has not sent all documents', tone: 'warn' },
  fix_rejected: { label: 'Must re-upload a rejected document', tone: 'bad' },
  finish_profile: { label: 'Profile incomplete', tone: 'warn' },
  pay_plan: { label: 'Waiting for plan payment', tone: 'warn' },
};
const BOOKING_PILL = { confirmed: ['Confirmed', 'ok'], accepted: ['Accepted', 'neutral'], waiting: ['Waiting for host', 'warn'], cancelled: ['Cancelled', 'bad'], other: ['Open', 'neutral'] } as const;

/** The team's notes on this host (server: GET/POST /admin/providers/:id/notes), shared by every admin.
 * Edits made in the listing editor write a note there too, and say so with HOST_NOTES_EVENT. */
type Note = { at: string; text: string; by: string };
function useNotes(id: string) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (!id) return;
    api.get(`/admin/providers/${id}/notes`)
      .then(({ data }) => { setNotes((data.notes || []).map((n: any) => ({ at: n.created_at, text: n.text, by: n.admin_name || '' }))); setError(''); })
      .catch(() => setError('Could not load the team notes.'));
  }, [id]);
  useEffect(() => {
    load();
    window.addEventListener(HOST_NOTES_EVENT, load);
    return () => window.removeEventListener(HOST_NOTES_EVENT, load);
  }, [load]);
  const add = async (text: string): Promise<boolean> => {
    try {
      await api.post(`/admin/providers/${id}/notes`, { text });
      load();
      return true;
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not save the note. Please try again.');
      return false;
    }
  };
  return { notes, add, error };
}

const masked = (p?: string | null) => (p ? `+91 ${p.slice(-10, -5)} •••${p.slice(-2)}` : 'No phone');
const waHref = (p: string, text: string) => `https://wa.me/91${p.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text)}`;

/**
 * One host on one page: who they are, what stops them going live, their documents (decide them
 * here), their listings (repeats flagged, one click keeps one), the bookings they received,
 * their plan, notes from the team, and what has happened so far.
 */
export default function HostProfile() {
  const { providerId = '' } = useParams();
  const nav = useNavigate();
  const { users, listings, bookings, hostsWaiting, reload, deleteListing, toggleProviderStatus } = useAdminData();

  const owner = users.find((u) => u.providerId === providerId);
  const waiting = hostsWaiting?.hosts.find((h: any) => h.provider_id === providerId) || null;
  const mine = useMemo(() => listings.filter((l) => l.providerId === providerId), [listings, providerId]);
  const ids = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const theirBookings = useMemo(() => bookings.filter((b) => ids.has(b.listingId))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))), [bookings, ids]);

  // Documents: the KYC list, narrowed to this host.
  const [docs, setDocs] = useState<AdminKycDoc[]>([]);
  const [docsError, setDocsError] = useState('');
  const loadDocs = useCallback(async () => {
    setDocsError('');
    try {
      const { data } = await api.get('/admin/kyc', { params: { limit: 500, offset: 0 } });
      setDocs((data.documents || []).filter((d: AdminKycDoc) => d.provider_id === providerId));
    } catch (e: any) { setDocsError(e?.response?.data?.detail || 'Could not load the documents.'); }
  }, [providerId]);
  useEffect(() => { loadDocs(); }, [loadDocs]);

  const loadFile = useDocFiles();
  const [viewing, setViewing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const submit = async (doc: AdminKycDoc, decision: Decision, reason?: string) => {
    setBusy(doc.id);
    try {
      await api.post(`/admin/kyc/${doc.id}/review`, { decision, reason });
      setMsg(`${decision === 'approve' ? 'Approved' : 'Rejected'}: ${docLabel(doc.doc_type)}.`);
      await loadDocs();
      reload({ background: true });
      return null;
    } catch (e: any) {
      return e?.response?.data?.detail || `Could not ${decision} that document.`;
    } finally { setBusy(null); }
  };
  const decide = async (doc: AdminKycDoc, decision: Decision) => {
    if (decision === 'approve' && doc.status === 'pending') { const err = await submit(doc, decision); if (err) setMsg(err); return; }
    setDialogError(null); setTarget({ doc, decision });
  };

  // Repeats: the same title and type listed more than once.
  const dupGroups = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const l of mine) { const k = `${l.type}|${(l.title || '').trim().toLowerCase()}`; m.set(k, [...(m.get(k) || []), l]); }
    return [...m.values()].filter((g) => g.length > 1);
  }, [mine]);
  const keepOne = async (keep: any, group: any[]) => {
    const extra = group.filter((l) => l.id !== keep.id);
    if (!confirm(`Keep this "${keep.title}" and delete the other ${extra.length}? Travellers will see one card.`)) return;
    try {
      for (const l of extra) await api.delete(`/admin/listings/${l.id}`);
      setMsg(`Kept one "${keep.title}", removed ${extra.length}.`);
      reload({ background: true });
    } catch { setMsg('Could not remove the repeats. Nothing else was changed.'); }
  };

  const { notes, add, error: notesError } = useNotes(providerId);
  const [listQ, setListQ] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  // Arriving from search with #listings (or #documents, #bookings): scroll there once the page is drawn.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const id = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => clearTimeout(id);
  }, [hash]);
  const [bookQ, setBookQ] = useState('');
  const [draft, setDraft] = useState('');

  // Activity, newest first, from the rows the console already has.
  const activity = useMemo(() => {
    const ev: { at: string; text: string }[] = [];
    if (owner?.createdAt) ev.push({ at: owner.createdAt, text: 'Signed up as a host' });
    for (const l of mine) if (l.createdAt) ev.push({ at: l.createdAt, text: `Listed ${l.title} (${typeLabel(l.type).toLowerCase()})` });
    for (const d of docs) {
      ev.push({ at: d.uploaded_at, text: `Uploaded ${docLabel(d.doc_type).toLowerCase()}` });
      if (d.reviewed_at && d.status !== 'pending') ev.push({ at: d.reviewed_at, text: `${docLabel(d.doc_type)} ${d.status}` });
    }
    for (const b of theirBookings) ev.push({ at: b.createdAt, text: `Booking request from ${b.guestName || 'a guest'} for ${b.listingTitle}` });
    for (const n of notes) ev.push({ at: n.at, text: `Team note: ${n.text}` });
    return ev.filter((e) => e.at).sort((a, b) => b.at.localeCompare(a.at));
  }, [owner, mine, docs, theirBookings, notes]);

  if (!owner && !waiting) {
    return (
      <DataGate>
        <Page>
          <PageHeader eyebrow="Host profile" title="Host not found" subtitle="They may have been deleted, or the link is wrong." actions={<GhostButton to="/hosts"><ArrowLeft size={14} /> Back to hosts</GhostButton>} />
        </Page>
      </DataGate>
    );
  }

  const name = owner?.businessName || waiting?.business_name || 'Host';
  const person = owner?.name || waiting?.owner_name || '';
  const phone = owner?.phone || waiting?.phone || '';
  const status = owner?.providerStatus || 'pending';
  const step = waiting ? STEP_TEXT[waiting.next_step] || { label: waiting.next_step.replace(/_/g, ' '), tone: 'neutral' as const } : null;
  const type = mine[0]?.type || waiting?.business_type;
  const area = (mine[0]?.location || '').split(',')[0];
  const confirmed = theirBookings.filter((b) => bookingState(b) === 'confirmed').length;
  const plans = (waiting?.listings || []).filter((l: any) => l.plan?.needed);
  const docsOrdered = [...docs].sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0));
  const viewIndex = viewing ? docsOrdered.findIndex((d) => d.id === viewing) : -1;

  return (
    <DataGate>
      <Page testId="host-profile-page">
        <PageHeader
          eyebrow="Host profile"
          title={name}
          subtitle={<>{[person, type && typeLabel(type).replace(/s$/, ''), area, owner?.createdAt && `joined ${new Date(owner.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`].filter(Boolean).join(' · ')} · <span className="tabular-nums">{masked(phone)}</span></>}
          actions={<>
            <GhostButton onClick={() => nav(-1)}><ArrowLeft size={14} aria-hidden="true" /> Back</GhostButton>
            {phone && <>
              <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[var(--line)] text-sm font-bold text-ink hover:bg-mist"><Phone size={14} aria-hidden="true" /> Call</a>
              <a href={waHref(phone, `Hi ${person || name}, this is the aangan team.`)} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#25D366] text-white text-sm font-bold"><MessageCircle size={14} aria-hidden="true" /> WhatsApp</a>
            </>}
          </>}
        />
        <ActionMessage />

        {/* Who and where: the owner's photo beside the places they list. */}
        <div className="flex items-center gap-4 overflow-x-auto pb-1">
          <div className="flex items-center gap-3 shrink-0">
            <Avatar src={owner?.avatar} name={person || name} size={64} />
            <div className="text-sm">
              <div className="font-semibold text-ink">{person || 'Owner'}</div>
              <div className="text-xs text-ink-soft">{owner?.avatar ? 'Profile photo' : 'No profile photo yet'}</div>
            </div>
          </div>
          {mine.length > 0 && <span className="w-px h-12 bg-[var(--line)] shrink-0" aria-hidden="true" />}
          {mine.map((l) => (
            <a key={l.id} href="#listings" className="shrink-0 flex flex-col gap-1 w-36 group">
              <PropertyThumb src={l.image} type={l.type} title={l.title} size={144} className="!h-24 !w-36 rounded-xl" />
              <span className="text-xs font-semibold text-ink truncate group-hover:underline">{l.title}</span>
            </a>
          ))}
        </div>
        {msg && <p role="status" className="rounded-xl border border-[var(--line)] bg-mist px-4 py-2.5 text-sm font-semibold text-ink">{msg}</p>}

        <div className="grid gap-3 md:gap-4 grid-cols-2 md:grid-cols-4">
          <StatCard label="Status" value={status === 'active' ? 'Live' : status === 'suspended' ? 'Suspended' : 'Not live'}
            note={step ? step.label : status === 'active' ? 'Verified and visible' : undefined} tone={status === 'active' ? 'ok' : status === 'suspended' ? 'bad' : 'warn'} />
          <StatCard label="Listings" value={mine.length} note={dupGroups.length ? `${dupGroups.length} repeated` : 'No repeats'} tone={dupGroups.length ? 'warn' : 'neutral'} to="#listings" />
          <StatCard label="Booking requests" value={theirBookings.length} note={`${confirmed} confirmed`} to="#bookings" />
          <StatCard label="Documents" value={docs.length} note={`${docs.filter((d) => d.status === 'approved').length} approved · ${docs.filter((d) => d.status === 'pending').length} to check`}
            tone={docs.some((d) => d.status === 'pending') ? 'warn' : 'neutral'} to="#documents" />
        </div>

        <div className="grid gap-6 grid-cols-1 xl:grid-cols-3 items-start">
          <div className="xl:col-span-2 flex flex-col gap-6 min-w-0">
            {/* Documents */}
            <Card id="documents" title="Documents" right={<Link to="/kyc" className="text-sm font-bold text-ink underline underline-offset-2">All hosts</Link>}>
              {docsError && <p className="text-sm text-flag">{docsError}</p>}
              {!docsError && docs.length === 0 && (
                <p className="text-sm text-ink-soft">No documents sent yet.{waiting?.documents?.length ? ` Still needed: ${waiting.documents.filter((d: any) => d.required && d.state === 'missing').map((d: any) => d.label).join(', ') || 'none'}.` : ''}</p>
              )}
              <div className="grid gap-2 grid-cols-1 lg:grid-cols-2">
                {docsOrdered.map((d) => (
                  <div key={d.id} className="rounded-xl border border-[var(--line)] bg-surface p-2 flex items-center gap-3">
                    <Thumb small doc={d} load={loadFile} onOpen={() => setViewing(d.id)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-ink truncate">{docLabel(d.doc_type)}</span>
                        <Pill tone={STATUS_TONE[d.status] || 'neutral'}>{d.status}</Pill>
                      </div>
                      <div className="text-[11px] text-ink-soft truncate">Uploaded {when(d.uploaded_at)}</div>
                      {d.status === 'rejected' && d.rejection_reason && <div className="text-[11px] text-flag truncate" title={d.rejection_reason}>Reason: {d.rejection_reason}</div>}
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      {d.status !== 'approved' && (
                        <button type="button" disabled={busy === d.id} onClick={() => decide(d, 'approve')} aria-label={`Accept ${docLabel(d.doc_type)}`}
                          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-pine text-white text-xs font-bold disabled:opacity-50">
                          {busy === d.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} <span className="hidden sm:inline">Accept</span>
                        </button>
                      )}
                      {d.status !== 'rejected' && (
                        <button type="button" disabled={busy === d.id} onClick={() => decide(d, 'reject')} aria-label={`${d.status === 'approved' ? 'Revoke' : 'Reject'} ${docLabel(d.doc_type)}`}
                          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--line)] text-flag text-xs font-bold hover:bg-flag/10 disabled:opacity-50">
                          {d.status === 'approved' ? <Undo2 size={13} /> : <XCircle size={13} />} <span className="hidden sm:inline">{d.status === 'approved' ? 'Revoke' : 'Reject'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Listings, with repeats */}
            <Card id="listings" title="Listings" right={<ListSearch value={listQ} onChange={setListQ} placeholder="Search listings" />}>
              <p className="-mt-2 text-xs text-ink-soft">Edit a listing when the host asks; the change and the request go into team notes.</p>
              {dupGroups.map((g) => (
                <div key={g[0].id} className="rounded-2xl border border-gold/50 bg-gold/10 p-4 flex flex-col gap-3">
                  <div>
                    <div className="text-sm font-bold text-ink">“{g[0].title}” is listed {g.length} times</div>
                    <div className="text-xs text-ink-soft mt-0.5">Travellers see {g.length} identical cards. Keep one; the others are deleted.</div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {g.map((l: any, i: number) => (
                      <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface border border-[var(--line)] px-3 py-2.5 text-sm">
                        <span className="font-semibold text-ink">Copy {i + 1}</span>
                        <span className="text-ink-soft">{l.location || 'No area'} · ₹{Number(l.price || 0).toLocaleString('en-IN')}</span>
                        <span className="text-ink-soft text-xs">{l.createdAt ? `added ${new Date(l.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</span>
                        <button type="button" onClick={() => keepOne(l, g)}
                          className="ml-auto min-h-[34px] px-3 rounded-lg bg-primary text-primary-fg text-xs font-bold">Keep this one</button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {mine.length === 0 ? <p className="text-sm text-ink-soft">No listings yet.</p> : (
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full text-sm min-w-[520px]">
                    <thead><tr className="text-left text-xs text-ink-soft border-b border-[var(--line)]">
                      <th scope="col" className="py-2 px-1 font-semibold">Listing</th><th scope="col" className="py-2 px-1 font-semibold">Area</th>
                      <th scope="col" className="py-2 px-1 font-semibold text-right">Price</th><th scope="col" className="py-2 px-1 font-semibold text-right">Requests</th>
                      <th scope="col" className="py-2 px-1"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {mine.filter((l) => matches(listQ, l.title, l.location, l.type)).map((l) => (
                        <tr key={l.id} className="border-b border-[var(--line)] last:border-b-0">
                          <td className="py-2.5 px-1"><div className="flex items-center gap-3"><PropertyThumb src={l.image} type={l.type} title={l.title} size={40} /><div className="min-w-0"><div className="font-semibold text-ink">{l.title}</div><div className="text-xs text-ink-soft">{typeLabel(l.type).replace(/s$/, '')}</div></div></div></td>
                          <td className="py-2.5 px-1 text-ink-soft">{l.location || '—'}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">₹{Number(l.price || 0).toLocaleString('en-IN')}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{bookings.filter((b) => b.listingId === l.id).length}</td>
                          <td className="py-2.5 px-1 text-right">
                            <button type="button" onClick={() => setEditing(l)} aria-label={`Edit ${l.title}`} title="Edit on the host's request"
                              className="w-8 h-8 inline-grid place-items-center rounded-lg text-ink-soft hover:text-ink hover:bg-mist"><Pencil size={15} /></button>
                            <button type="button" onClick={() => deleteListing(l.id, l.title)} aria-label={`Delete ${l.title}`}
                              className="w-8 h-8 inline-grid place-items-center rounded-lg text-ink-soft hover:text-flag hover:bg-flag/10"><Trash2 size={15} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Bookings */}
            <Card id="bookings" title="Booking requests" right={<ListSearch value={bookQ} onChange={setBookQ} placeholder="Search guest or listing" />}>
              {theirBookings.length === 0 ? <p className="text-sm text-ink-soft">No requests yet.</p> : (
                <ul className="flex flex-col divide-y divide-[var(--line)]">
                  {theirBookings.filter((b) => matches(bookQ, b.guestName, b.guestPhone, b.listingTitle)).slice(0, bookQ ? 50 : 8).map((b) => {
                    const [label, tone] = BOOKING_PILL[bookingState(b)];
                    return (
                      <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                        <span className="font-semibold text-ink min-w-0 flex-1 truncate">{b.guestName || 'Guest'} · {b.listingTitle}</span>
                        <span className="text-ink-soft tabular-nums">{b.checkIn ? new Date(`${String(b.checkIn).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>
                        <Pill tone={tone}>{label}</Pill>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!bookQ && theirBookings.length > 8 && <p className="text-xs text-ink-soft">and {theirBookings.length - 8} more</p>}
            </Card>
          </div>

          <div className="flex flex-col gap-6 min-w-0">
            {/* Going live */}
            <Card title="Going live">
              <div className="flex items-center gap-3">
                <ShieldCheck size={20} className={status === 'active' ? 'text-pine' : 'text-gold-dark'} aria-hidden="true" />
                <div className="text-sm">
                  <div className="font-semibold text-ink">{status === 'active' ? 'Verified and live' : step?.label || 'Not live yet'}</div>
                  {waiting?.profile_missing?.length > 0 && (
                    <div className="text-xs text-ink-soft">Missing: {waiting.profile_missing.map((m: any) => (typeof m === 'string' ? m : m.label)).join(', ')}</div>
                  )}
                </div>
              </div>
              {owner?.providerId && (
                <button type="button" onClick={() => toggleProviderStatus(owner.providerId, status)}
                  className={`min-h-[40px] rounded-xl text-sm font-bold border ${status === 'active' ? 'border-flag text-flag hover:bg-flag/10' : 'border-[var(--line)] text-ink hover:bg-mist'}`}>
                  {status === 'active' ? 'Suspend host' : 'Make host active'}
                </button>
              )}
            </Card>

            {/* Plan */}
            <Card title="Plan & payments">
              {plans.length === 0 ? (
                <p className="text-sm text-ink-soft">{waiting ? 'No listing needs a plan yet.' : 'Plan details show here while the host is still going live.'}</p>
              ) : plans.map((l: any) => {
                const p = l.plan;
                const used = p.grace?.used ?? 0; const limit = p.grace?.limit ?? 0;
                return (
                  <div key={l.id} className="flex flex-col gap-2 text-sm">
                    <div className="flex justify-between gap-2"><span className="font-semibold text-ink truncate">{l.title}</span>
                      <Pill tone={p.member ? 'ok' : p.lapsed ? 'bad' : 'warn'}>{p.member ? 'Member' : p.lapsed ? 'Lapsed' : 'No plan'}</Pill></div>
                    {limit > 0 && (
                      <div>
                        <div className="flex justify-between text-xs text-ink-soft"><span>Free start bookings used</span><span className="tabular-nums">{used} of {limit}</span></div>
                        <div className="h-2 rounded-full bg-mist mt-1"><div className="grow-x h-2 rounded-full bg-chart-1" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>
                      </div>
                    )}
                    {p.expires_at && <div className="text-xs text-ink-soft">Renews {new Date(p.expires_at).toLocaleDateString('en-IN')}</div>}
                  </div>
                );
              })}
              <Link to="/payments" className="text-sm font-bold text-ink underline underline-offset-2">Payments</Link>
            </Card>

            {/* Notes */}
            <Card title="Team notes" right={<span className="text-[11px] text-ink-soft">Seen by every admin</span>}>
              <form className="flex flex-col gap-2" onSubmit={async (e) => { e.preventDefault(); if (draft.trim() && await add(draft.trim())) setDraft(''); }}>
                <label className="sr-only" htmlFor="host-note">Add a note</label>
                <textarea id="host-note" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="e.g. Called on 12 Dec, sending licence tomorrow"
                  className="w-full rounded-xl border border-[var(--line)] bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-ink resize-none" />
                <button type="submit" disabled={!draft.trim()} className="self-end min-h-[38px] px-4 rounded-xl bg-primary text-primary-fg text-sm font-bold disabled:opacity-40">Add note</button>
              </form>
              {notesError && <p role="alert" className="text-xs text-flag">{notesError}</p>}
              {notes.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {notes.map((n, i) => (
                    <li key={i} className="rounded-xl bg-mist px-3 py-2 text-sm text-ink">
                      {n.text}<div className="text-[11px] text-ink-soft mt-0.5">{when(n.at)}{n.by ? ` · ${n.by}` : ''}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Activity */}
            <Card title="Activity">
              {activity.length === 0 ? <p className="text-sm text-ink-soft">Nothing yet.</p> : (
                <ol className="flex flex-col">
                  {activity.slice(0, 14).map((e, i) => (
                    <li key={i} className="flex gap-3 pb-3 last:pb-0 relative">
                      <CircleDot size={14} className="mt-0.5 shrink-0 text-ink-soft" aria-hidden="true" />
                      <div className="min-w-0 text-sm">
                        <div className="text-ink">{e.text}</div>
                        <div className="text-[11px] text-ink-soft">{when(e.at)}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>

        {editing && <ListingEditor listing={editing} onClose={() => setEditing(null)} />}
        {viewIndex >= 0 && (
          <Viewer docs={docsOrdered} index={viewIndex} setIndex={(i) => setViewing(docsOrdered[i]?.id ?? null)} load={loadFile}
            busy={busy} paused={!!target} onDecide={decide} onClose={() => setViewing(null)} />
        )}
        {target && (
          <ReviewDialog target={target} busy={busy === target.doc.id} error={dialogError}
            onCancel={() => { setTarget(null); setDialogError(null); }}
            onConfirm={async (reason) => { const err = await submit(target.doc, target.decision, reason); if (err) setDialogError(err); else setTarget(null); }} />
        )}
      </Page>
    </DataGate>
  );
}
