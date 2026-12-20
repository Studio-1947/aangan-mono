import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck, FileText, CheckCircle2, XCircle, RefreshCw, Loader2, Undo2, ChevronLeft, ChevronRight,
  Maximize2, Eye, ClipboardCheck, Phone, ZoomIn, ZoomOut, RotateCw, ExternalLink, X, MessageCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '@/lib/api';
import { typeLabel, townOf, townOptions } from '@/lib/insights';
import { Avatar, PropertyThumb } from '@/components/admin/Pictures';
import { STEPS, missingItems, waLink, type WaitingHost } from '@/components/admin/HostsWaiting';
import { useAdminData } from '@/context/AdminDataContext';
import { Page, PageHeader, GhostButton, Pill } from '@/components/layout/Page';
import { ListSearch, matches } from '@/components/Filters';
import ActiveMark from '@/components/ActiveMark';

export interface AdminKycDoc {
  id: string;
  provider_id: string;
  doc_type: string;
  status: string;
  rejection_reason: string | null;
  uploaded_at: string;
  reviewed_at: string | null;
  business_name: string | null;
  business_type: string | null;
  owner_name: string | null;
  file_url: string;
}



// Same format as the Referrals and Place suggestions tabs: "20 Nov, 4:32 pm".
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// The API baseURL already ends in `/api`, but `file_url` from the backend is
// itself a relative path rooted at `/api` (e.g. `/api/providers/kyc/:id/file`).
// Strip the trailing `/api` from the configured base so we don't double it up.
const API_ORIGIN = (import.meta.env.VITE_API_URL || '/api').replace(/\/api$/, '');

export type Decision = 'approve' | 'reject';
export interface ReviewTarget {
  doc: AdminKycDoc;
  decision: Decision;
}

/**
 * In-app replacement for the browser's native prompt()/confirm() the reject flow used to use.
 * Collects the rejection reason (when rejecting) and, for a decision that overturns an existing
 * one, folds the "are you sure" confirmation into the same step instead of stacking two native
 * dialogs. Self-contained: owns the reason input, focus, Escape-to-cancel, and backdrop-dismiss.
 */
export function ReviewDialog({ target, busy, error, onCancel, onConfirm }: {
  target: ReviewTarget;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (reason?: string) => void;
}) {
  const { doc, decision } = target;
  const needsReason = decision === 'reject';
  const isRevoke = decision === 'reject' && doc.status === 'approved';
  const isCorrective = doc.status !== 'pending';

  const [reason, setReason] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // Focus the primary control on open  the reason box when there is one, otherwise the confirm
  // button so Enter/Escape work immediately for a pure confirmation.
  useEffect(() => {
    (needsReason ? textareaRef.current : confirmRef.current)?.focus();
  }, [needsReason]);

  // Escape cancels, but never mid-request (that would strand the admin unsure whether it landed).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const reasonMissing = needsReason && !reason.trim();
  const isReject = decision === 'reject';

  const title = isRevoke ? 'Revoke approval' : isReject ? 'Reject document' : 'Approve document';
  const confirmLabel = isRevoke ? 'Revoke approval' : isReject ? 'Reject' : 'Approve';

  const submit = () => {
    if (busy || reasonMissing) return;
    onConfirm(needsReason ? reason.trim() : undefined);
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-dialog-title"
      data-testid="kyc-review-dialog"
      // Dismiss when the click starts on the backdrop itself (not on the panel), and never mid-request.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className={`modal-panel mist-panel w-full max-w-md p-6 shadow-2xl border-t-4 ${isReject ? 'border-flag' : 'border-pine'}`}>
        <h2 id="review-dialog-title" className="font-display font-extrabold text-2xl text-ink">
          {title}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          {doc.business_name || 'Unnamed business'} · {doc.doc_type} · uploaded {when(doc.uploaded_at)}
        </p>

        {isCorrective && (
          <div className="mt-4 p-3 rounded-xl bg-gold/15 border border-gold/40 text-sm text-gold-dark">
            This document is currently <span className="font-bold">{doc.status}</span>.{' '}
            {isRevoke
              ? "Revoking withdraws the provider's Verified status for it until they re-upload and it's approved again."
              : 'This overrides the existing decision.'}
          </div>
        )}

        {needsReason && (
          <label className="block mt-4">
            <span className="text-xs font-semibold text-ink-soft">Reason  the provider will see this</span>
            <textarea
              ref={textareaRef}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              data-testid="kyc-review-reason"
              placeholder="e.g. The document is blurry  please re-upload a clearer scan."
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[var(--line)] bg-surface outline-none text-ink text-sm resize-none focus:ring-2 focus:ring-flag/20 transition-all"
              // Ctrl/Cmd+Enter submits, matching the muscle memory of most comment boxes.
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
              }}
            />
            <span className="mt-1 block text-[11px] text-ink-soft">
              Required  the provider needs to know what to fix.
            </span>
          </label>
        )}

        {error && (
          <div
            className="mt-4 p-3 rounded-xl bg-flag/10 border border-flag/20 text-sm text-flag font-semibold"
            data-testid="kyc-review-dialog-error"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            data-testid="kyc-review-cancel"
            className="px-4 py-2 rounded-full text-sm font-bold text-ink-soft hover:bg-mist disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={submit}
            disabled={busy || reasonMissing}
            data-testid="kyc-review-confirm"
            className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-white text-sm font-bold btn-hover disabled:opacity-50 disabled:cursor-not-allowed ${isReject ? 'bg-flag' : 'bg-pine'
              }`}
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Label for a document type: "trade_licence" → "Trade licence". */
export const docLabel = (t?: string | null) => {
  const s = (t || 'document').replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export type FileView = { url: string; kind: 'image' | 'pdf' | 'other' } | { error: string } | null;

/**
 * Loads documents for viewing. The proxied file endpoint needs the admin token, so a plain
 * <img src> cannot be used: each file is fetched once with the token, kept as an object URL for
 * the life of the page (thumbnails and the viewer share it), and released on leaving.
 */
export function useDocFiles() {
  const cache = useRef(new Map<string, Promise<FileView>>());
  const urls = useRef(new Set<string>());
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current.clear(); cache.current.clear(); }, []);

  return useCallback((fileUrl: string): Promise<FileView> => {
    const hit = cache.current.get(fileUrl);
    if (hit) return hit;
    const p = (async (): Promise<FileView> => {
      // Demo documents (and any absolute address) are shown as they are.
      if (/^(data|blob):/.test(fileUrl)) {
        return { url: fileUrl, kind: fileUrl.startsWith('data:image') ? 'image' : fileUrl.includes('pdf') ? 'pdf' : 'other' };
      }
      try {
        const token = localStorage.getItem('admin_token');
        const res = await fetch(`${API_ORIGIN}${fileUrl}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        const kind = blob.type.startsWith('image/') ? 'image' : blob.type === 'application/pdf' ? 'pdf' : 'other';
        return { url, kind };
      } catch {
        cache.current.delete(fileUrl); // let a later try fetch it again
        return { error: 'Could not open this document. It may have been removed, or you may need to sign in again.' };
      }
    })();
    cache.current.set(fileUrl, p);
    return p;
  }, []);
}

function useFile(load: (u: string) => Promise<FileView>, fileUrl: string | undefined) {
  const [view, setView] = useState<FileView>(null);
  useEffect(() => {
    let live = true;
    setView(null);
    if (fileUrl) load(fileUrl).then((v) => { if (live) setView(v); });
    return () => { live = false; };
  }, [load, fileUrl]);
  return view;
}

/** A small preview of one document: the picture itself, or a file icon for a PDF. */
export function Thumb({ doc, load, onOpen, small }: { doc: AdminKycDoc; load: (u: string) => Promise<FileView>; onOpen: () => void; small?: boolean }) {
  const view = useFile(load, doc.file_url);
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${docLabel(doc.doc_type)}`}
      className={`group relative ${small ? 'w-14 h-14 shrink-0 rounded-lg' : 'w-full aspect-[4/3] rounded-xl'} overflow-hidden border border-[var(--line)] bg-mist grid place-items-center`}>
      {view === null && <Loader2 size={18} className="animate-spin text-ink-soft" aria-hidden="true" />}
      {view && 'error' in view && <span className="px-1 text-center text-[10px] text-ink-soft">{small ? 'No preview' : 'Preview not available'}</span>}
      {view && 'url' in view && view.kind === 'image' && (
        <img src={view.url} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform group-hover:scale-105" />
      )}
      {view && 'url' in view && view.kind !== 'image' && (
        <span className="flex flex-col items-center gap-1.5 text-ink-soft"><FileText size={small ? 18 : 28} aria-hidden="true" /><span className="text-[10px] font-semibold">{view.kind === 'pdf' ? 'PDF' : 'File'}</span></span>
      )}
      {!small && <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 py-2 bg-black/55 text-white text-xs font-bold opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
        <Maximize2 size={13} aria-hidden="true" /> View
      </span>}
    </button>
  );
}

export const STATUS_TONE: Record<string, 'ok' | 'warn' | 'bad'> = { approved: 'ok', rejected: 'bad', pending: 'warn' };

/**
 * The document viewer: the document large on the left, who sent it and the decision on the right.
 * ← → step through the documents on this page; A approves, R rejects, Esc closes.
 */
export function Viewer({ docs, index, setIndex, load, busy, paused, onDecide, onClose, mode = 'review', onMode }: {
  /** preview: the file large, nothing to decide. review: the file with the Approve / Reject panel. */
  mode?: 'preview' | 'review'; onMode?: (m: 'preview' | 'review') => void;
  docs: AdminKycDoc[]; index: number; setIndex: (i: number) => void;
  load: (u: string) => Promise<FileView>; busy: string | null; paused: boolean;
  onDecide: (d: AdminKycDoc, decision: Decision) => void; onClose: () => void;
}) {
  const doc = docs[index];
  const view = useFile(load, doc?.file_url);
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState(0);
  useEffect(() => { setZoom(1); setTurn(0); }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || !doc) return; // the reason dialog is open on top
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && index < docs.length - 1) setIndex(index + 1);
      else if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1);
      else if (mode === 'preview') return;
      else if (e.key.toLowerCase() === 'a' && doc.status !== 'approved' && busy !== doc.id) onDecide(doc, 'approve');
      else if (e.key.toLowerCase() === 'r' && doc.status !== 'rejected' && busy !== doc.id) onDecide(doc, 'reject');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, doc, index, docs.length, setIndex, onDecide, onClose, busy, mode]);

  if (!doc) return null;
  const tool = 'w-9 h-9 grid place-items-center rounded-lg text-white/90 hover:bg-white/15 disabled:opacity-40';

  return (
    <div className="fixed inset-0 z-50 flex flex-col lg:flex-row bg-black/85 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Document viewer" data-testid="kyc-viewer">
      {/* The document */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div className="flex items-center gap-1 px-3 h-14 shrink-0 text-white">
          <span className="text-sm font-semibold truncate mr-auto pl-1">{docLabel(doc.doc_type)} · {index + 1} of {docs.length}</span>
          {view && 'url' in view && view.kind === 'image' && (
            <>
              <button type="button" className={tool} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><ZoomOut size={17} /></button>
              <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
              <button type="button" className={tool} onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in"><ZoomIn size={17} /></button>
              <button type="button" className={tool} onClick={() => setTurn((t) => (t + 90) % 360)} aria-label="Rotate"><RotateCw size={17} /></button>
            </>
          )}
          {view && 'url' in view && (
            <a href={view.url} target="_blank" rel="noreferrer" download={`${doc.business_name || 'host'}-${doc.doc_type}`} className={tool} aria-label="Open in a new tab" title="Open in a new tab">
              <ExternalLink size={17} />
            </a>
          )}
          <button type="button" className={`${tool} lg:hidden`} onClick={onClose} aria-label="Close"><X size={19} /></button>
        </div>
        <div className="relative flex-1 min-h-0 overflow-auto grid place-items-center p-4">
          {view === null && <Loader2 size={28} className="animate-spin text-white/70" aria-label="Loading document" />}
          {view && 'error' in view && <p className="max-w-sm text-center text-sm text-white/80">{view.error}</p>}
          {view && 'url' in view && view.kind === 'image' && (
            <img src={view.url} alt={`${docLabel(doc.doc_type)} from ${doc.business_name || 'host'}`}
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform duration-200 origin-center"
              style={{ transform: `scale(${zoom}) rotate(${turn}deg)` }} />
          )}
          {view && 'url' in view && view.kind === 'pdf' && (
            <iframe src={view.url} title={docLabel(doc.doc_type)} className="w-full h-full min-h-[60vh] rounded-lg bg-white" />
          )}
          {view && 'url' in view && view.kind === 'other' && (
            <a href={view.url} target="_blank" rel="noreferrer" className="px-5 py-2.5 rounded-full bg-white text-black text-sm font-bold">Open the file</a>
          )}
        </div>
        {/* Step through */}
        <button type="button" onClick={() => setIndex(index - 1)} disabled={index === 0} aria-label="Previous document"
          className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 grid place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-0">
          <ChevronLeft size={22} />
        </button>
        <button type="button" onClick={() => setIndex(index + 1)} disabled={index >= docs.length - 1} aria-label="Next document"
          className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 grid place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-0">
          <ChevronRight size={22} />
        </button>
      </div>

      {mode === 'preview' && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex gap-2">
          {onMode && (
            <button type="button" onClick={() => onMode('review')} data-testid="kyc-viewer-to-review"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-full bg-white text-black text-sm font-bold shadow-lg">
              <ClipboardCheck size={16} aria-hidden="true" /> Review this document
            </button>
          )}
          <button type="button" onClick={onClose}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-full bg-white/15 text-white text-sm font-bold hover:bg-white/25">
            <X size={16} aria-hidden="true" /> Close
          </button>
        </div>
      )}

      {/* Who sent it, and the decision */}
      {mode === 'review' && <aside className="w-full lg:w-[360px] shrink-0 bg-surface text-ink flex flex-col max-h-[45vh] lg:max-h-none">
        <div className="hidden lg:flex items-center justify-between px-5 h-14 border-b border-[var(--line)]">
          <span className="text-sm font-semibold">Review</span>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 grid place-items-center rounded-lg text-ink-soft hover:bg-mist"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          <div>
            <Link to={`/hosts/${doc.provider_id}`} className="font-display font-bold text-xl leading-tight underline-offset-2 hover:underline">{doc.business_name || 'Unnamed business'}</Link>
            <div className="text-sm text-ink-soft mt-0.5">{doc.owner_name || 'Unknown owner'}{doc.business_type ? ` · ${doc.business_type}` : ''}</div>
          </div>
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-soft">Document</dt><dd className="font-semibold">{docLabel(doc.doc_type)}</dd>
            <dt className="text-ink-soft">Status</dt><dd><Pill tone={STATUS_TONE[doc.status] || 'neutral'}>{doc.status}</Pill></dd>
            <dt className="text-ink-soft">Uploaded</dt><dd>{when(doc.uploaded_at)}</dd>
            {doc.reviewed_at && doc.status !== 'pending' && (<><dt className="text-ink-soft">Reviewed</dt><dd>{when(doc.reviewed_at)}</dd></>)}
          </dl>
          {doc.status === 'rejected' && doc.rejection_reason && (
            <div className="rounded-xl bg-flag/10 p-3 text-sm text-flag"><b>Reason given:</b> {doc.rejection_reason}</div>
          )}
          <div className="rounded-xl bg-mist p-3 text-xs text-ink-soft leading-relaxed">
            Check that the name matches <b className="text-ink">{doc.owner_name || 'the owner'}</b>, the document is readable and not cut off, and it has not expired.
          </div>
        </div>
        <div className="p-4 border-t border-[var(--line)] flex flex-col gap-2">
          <div className="flex gap-2">
            {doc.status !== 'approved' && (
              <button type="button" disabled={busy === doc.id} onClick={() => onDecide(doc, 'approve')} data-testid="kyc-viewer-approve"
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-pine text-white text-sm font-bold disabled:opacity-50">
                {busy === doc.id ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                {doc.status === 'rejected' ? 'Approve (override)' : 'Approve'}
              </button>
            )}
            {doc.status !== 'rejected' && (
              <button type="button" disabled={busy === doc.id} onClick={() => onDecide(doc, 'reject')} data-testid="kyc-viewer-reject"
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl border border-flag text-flag text-sm font-bold hover:bg-flag/10 disabled:opacity-50">
                {doc.status === 'approved' ? <Undo2 size={15} /> : <XCircle size={15} />}
                {doc.status === 'approved' ? 'Revoke' : 'Reject'}
              </button>
            )}
          </div>
          <p className="hidden lg:block text-[11px] text-ink-soft text-center">
            <kbd className="px-1 rounded border border-[var(--line)]">A</kbd> approve · <kbd className="px-1 rounded border border-[var(--line)]">R</kbd> reject · <kbd className="px-1 rounded border border-[var(--line)]">←</kbd> <kbd className="px-1 rounded border border-[var(--line)]">→</kbd> move · <kbd className="px-1 rounded border border-[var(--line)]">Esc</kbd> close
          </p>
        </div>
      </aside>}
    </div>
  );
}

type Tab = 'review' | 'waiting' | 'done';
const DONE_FILTERS = [{ key: 'approved', label: 'Approved' }, { key: 'rejected', label: 'Rejected' }] as const;
const PAGE_SIZE = 20;

/**
 * Verify hosts, in three calm tabs:
 * - To review: hosts who sent documents. One button per host opens the viewer on their files.
 * - Waiting on host: hosts with a step of their own to finish. One button sends the nudge.
 * - Done: documents already decided, to look back or change a decision.
 * Everything else about a host (plans, listings, calls) lives on their profile, one click away.
 */
export default function KycReview() {
  const { reload: reloadShared, users, listings, hostsWaiting } = useAdminData();
  const loadFile = useDocFiles();
  const [tab, setTab] = useState<Tab>('review');
  const [q, setQ] = useState('');
  const [town, setTown] = useState('all');
  const [done, setDone] = useState('');
  useEffect(() => { if (!done) return undefined; const id = setTimeout(() => setDone(''), 5000); return () => clearTimeout(id); }, [done]);

  // Documents waiting for a decision (all of them), and the ones already decided (a page at a time).
  const [pending, setPending] = useState<AdminKycDoc[]>([]);
  const [doneFilter, setDoneFilter] = useState<'approved' | 'rejected'>('approved');
  const [decided, setDecided] = useState<AdminKycDoc[]>([]);
  const [decidedTotal, setDecidedTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const [p, d] = await Promise.all([
        api.get('/admin/kyc', { params: { status: 'pending', limit: 200, offset: 0 } }),
        api.get('/admin/kyc', { params: { status: doneFilter, limit: PAGE_SIZE, offset } }),
      ]);
      setPending(p.data.documents || []);
      setDecided(d.data.documents || []);
      setDecidedTotal(typeof d.data.total === 'number' ? d.data.total : (d.data.documents || []).length);
    } catch (e: any) {
      setLoadError(e?.response?.data?.detail || 'Could not load the documents.');
    } finally { setLoading(false); }
  }, [doneFilter, offset]);
  useEffect(() => { load(); }, [load]);
  const refresh = () => { load(); reloadShared({ background: true }); };

  const userOf = useMemo(() => new Map(users.filter((u) => u.providerId).map((u) => [u.providerId, u])), [users]);
  const placesOf = (pid: string) => listings.filter((l) => l.providerId === pid);

  // Location: the towns of each host's listings.
  const townsOfHost = (pid: string) => new Set(listings.filter((l) => l.providerId === pid).map((l) => townOf(l.location)).filter(Boolean));
  const inTown = (pid: string) => town === 'all' || townsOfHost(pid).has(town);
  const toReview = useMemo(() => {
    const m = new Map<string, { id: string; name: string; owner: string | null; type: string | null; docs: AdminKycDoc[] }>();
    for (const d of pending) {
      const h = m.get(d.provider_id) || { id: d.provider_id, name: d.business_name || 'Unnamed business', owner: d.owner_name, type: d.business_type, docs: [] };
      h.docs.push(d); m.set(d.provider_id, h);
    }
    // Oldest first: whoever has waited longest is reviewed first.
    return [...m.values()].filter((h) => matches(q, h.name, h.owner, h.type) && inTown(h.id))
      .sort((a, b) => String(a.docs[0].uploaded_at).localeCompare(String(b.docs[0].uploaded_at)));
  }, [pending, q, town, listings]);
  const waiting = useMemo(() => {
    const has = new Set(pending.map((d) => d.provider_id));
    return ((hostsWaiting?.hosts || []) as WaitingHost[])
      .filter((h) => h.next_step !== 'review_documents' && !has.has(h.provider_id))
      .filter((h) => matches(q, h.business_name, h.owner_name, h.business_type) && inTown(h.provider_id));
  }, [hostsWaiting, pending, q, town, listings]);
  const decidedShown = decided.filter((d) => matches(q, d.business_name, d.owner_name, d.doc_type) && inTown(d.provider_id));

  // The viewer: the list it steps through, which one is open, and whether it is a look or a decision.
  const [viewList, setViewList] = useState<AdminKycDoc[]>([]);
  const [viewIndex, setViewIndex] = useState(-1);
  const [viewMode, setViewMode] = useState<'preview' | 'review'>('review');
  const openViewer = (list: AdminKycDoc[], i: number, mode: 'preview' | 'review') => { setViewList(list); setViewIndex(i); setViewMode(mode); };
  const closeViewer = () => { setViewIndex(-1); setViewList([]); };

  const [busy, setBusy] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (doc: AdminKycDoc, decision: Decision, reason?: string): Promise<string | null> => {
    setBusy(doc.id);
    try {
      await api.post(`/admin/kyc/${doc.id}/review`, { decision, reason });
      setDone(`${decision === 'approve' ? 'Approved' : 'Rejected'}: ${docLabel(doc.doc_type)}${doc.business_name ? ` for ${doc.business_name}` : ''}.`);
      // In the viewer, move on to the next document of this host; close after the last.
      if (viewIndex >= 0) {
        const rest = viewList.filter((d) => d.id !== doc.id);
        if (rest.length === 0) closeViewer();
        else { setViewList(rest); setViewIndex(Math.min(viewIndex, rest.length - 1)); }
      }
      await load();
      reloadShared({ background: true });
      return null;
    } catch (e: any) {
      return e?.response?.data?.detail || `Could not ${decision} that document. Please try again.`;
    } finally { setBusy(null); }
  };
  const decide = async (doc: AdminKycDoc, decision: Decision) => {
    setError(null);
    if (decision === 'approve' && doc.status === 'pending') { const err = await submit(doc, decision); if (err) setError(err); return; }
    setDialogError(null); setReviewTarget({ doc, decision });
  };

  const tabs: { key: Tab; label: string; n: number | null }[] = [
    { key: 'review', label: 'To review', n: toReview.length },
    { key: 'waiting', label: 'Waiting on host', n: waiting.length },
    { key: 'done', label: 'Done', n: null },
  ];

  return (
    <Page testId="kyc-review-page">
      <PageHeader
        eyebrow="Operate"
        title="Verify hosts"
        subtitle="Check each host's documents. They go live once every required one is approved."
        actions={<GhostButton onClick={refresh}><RefreshCw size={14} aria-hidden="true" /> Refresh</GhostButton>}
      />

      {done && <p role="status" data-testid="kyc-done" className="rounded-xl bg-pine/10 px-4 py-2.5 text-sm font-semibold text-ink">{done}</p>}
      {error && <p role="alert" className="rounded-xl bg-flag/10 px-4 py-2.5 text-sm font-semibold text-flag">{error}</p>}

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)]">
        <div className="relative flex gap-1 -mb-px" role="tablist" aria-label="Verify hosts">
          <ActiveMark dep={tab} />
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-testid={`kyc-tab-${t.key}`}
              onClick={() => { setTab(t.key); setQ(''); }}
              className={`inline-flex items-center gap-2 px-4 min-h-[44px] text-sm transition-colors ${tab === t.key ? 'text-ink font-semibold' : 'text-ink-soft hover:text-ink'}`}>
              {t.label}
              {t.n !== null && <span className={`min-w-[22px] px-1.5 rounded-full text-[11px] font-bold tabular-nums ${tab === t.key && t.n ? 'bg-ink text-surface' : 'bg-mist text-ink-soft'}`}>{t.n}</span>}
            </button>
          ))}
        </div>
        <div className="w-full sm:w-auto pb-2 flex flex-wrap items-center gap-2">
          <select aria-label="Location" data-active={town !== 'all'} value={town} onChange={(e) => setTown(e.target.value)} data-testid="kyc-location"
            className="h-9 rounded-lg border border-[var(--line)] bg-surface pl-3 text-sm text-ink outline-none focus:border-ink">
            {townOptions(listings.map((l) => l.location)).map((o) => <option key={o.value} value={o.value}>{o.value === 'all' ? o.label : o.value}</option>)}
          </select>
          <ListSearch value={q} onChange={setQ} placeholder="Search hosts" />
        </div>
      </div>

      {loadError ? (
        <div className="py-12 text-center">
          <p className="font-semibold text-ink">Couldn’t load the documents</p>
          <p className="text-sm text-ink-soft mt-1">{loadError}</p>
          <button onClick={load} className="mt-4 inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-primary text-primary-fg text-sm font-bold"><RefreshCw size={14} /> Try again</button>
        </div>
      ) : loading && pending.length === 0 && decided.length === 0 ? (
        <div className="py-16 text-center text-ink-soft"><Loader2 className="inline animate-spin" size={20} /></div>
      ) : tab === 'review' ? (
        toReview.length === 0 ? (
          <Empty text={q ? 'No host matches this search.' : 'Nothing to review. Every document sent has been checked.'} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {toReview.map((h) => {
              const place = placesOf(h.id)[0]; const owner = userOf.get(h.id);
              return (
                <li key={h.id} className="py-4 flex flex-col lg:flex-row lg:items-center gap-4">
                  {/* The place, square, then who runs it */}
                  <div className="flex items-center gap-4 min-w-0 lg:w-[340px] shrink-0">
                    <PropertyThumb src={place?.image} type={place?.type || h.type} title={place?.title || h.name} size={72} className="!rounded-xl" />
                    <div className="min-w-0">
                      <Link to={`/hosts/${h.id}`} className="block font-semibold text-ink truncate hover:underline">{h.name}</Link>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft min-w-0">
                        <Avatar src={owner?.avatar} name={h.owner || h.name} size={18} />
                        <span className="truncate">{h.owner || 'Unknown owner'}{h.type ? ` · ${typeLabel(h.type).replace(/s$/, '')}` : ''}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-soft">Sent {when(h.docs[0].uploaded_at)}</div>
                    </div>
                  </div>

                  {/* Each document: thumbnail, name, Preview (the popup has Approve / Reject) */}
                  <div className="flex flex-wrap gap-2 lg:ml-auto lg:justify-end">
                    {h.docs.map((d, i) => (
                      <div key={d.id} className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-surface p-1.5 pr-2">
                        <Thumb small doc={d} load={loadFile} onOpen={() => openViewer(h.docs, i, 'review')} />
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-semibold text-ink whitespace-nowrap">{docLabel(d.doc_type)}</span>
                          <button type="button" onClick={() => openViewer(h.docs, i, 'review')} data-testid={`kyc-preview-${d.id}`}
                            className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-lg bg-primary text-primary-fg text-[11px] font-bold">
                            <Eye size={12} aria-hidden="true" /> Preview
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Then reach them */}
                  {(() => {
                    const ph = String(owner?.phone || (hostsWaiting?.hosts || []).find((x: any) => x.provider_id === h.id)?.phone || '').replace(/\D/g, '');
                    if (!ph) return null;
                    const text = `Hi ${h.owner || h.name}, this is the aangan team. We are checking the documents you sent for ${h.name}.`;
                    return (
                      <div className="flex gap-2 shrink-0 lg:pl-4 lg:border-l lg:border-[var(--line)]">
                        <a href={`tel:+91${ph.slice(-10)}`} aria-label={`Call ${h.owner || h.name}`}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[var(--line)] text-ink text-sm font-semibold hover:bg-mist">
                          <Phone size={15} aria-hidden="true" /> Call
                        </a>
                        <a href={`https://wa.me/91${ph.slice(-10)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${h.owner || h.name}`}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[var(--line)] text-ink text-sm font-semibold hover:bg-mist">
                          <MessageCircle size={15} className="text-[#25D366]" aria-hidden="true" /> WhatsApp
                        </a>
                      </div>
                    );
                  })()}
                </li>
              );
            })}
          </ul>
        )
      ) : tab === 'waiting' ? (
        waiting.length === 0 ? (
          <Empty text={q ? 'No host matches this search.' : 'No host is stuck on a step of their own.'} />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {waiting.map((h) => {
              const step = STEPS[h.next_step] || { label: h.next_step.replace(/_/g, ' '), cls: 'bg-mist text-ink-soft' };
              const items = missingItems(h); const wa = waLink(h);
              return (
                <li key={h.provider_id} className="py-4 flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
                  <HostLine id={h.provider_id} name={h.business_name} sub={[h.owner_name, h.business_type, `joined ${when(h.created_at)}`].filter(Boolean).join(' · ')}
                    avatar={userOf.get(h.provider_id)?.avatar} place={placesOf(h.provider_id)[0]} />
                  <div className="md:ml-auto md:text-right min-w-0 md:max-w-xs">
                    <span className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-full ${step.cls}`}>{step.label.replace('Your turn: ', '')}</span>
                    {items.length > 0 && <div className="text-xs text-ink-soft mt-1 truncate" title={items.join(', ')}>{items.join(', ')}</div>}
                  </div>
                  <div className="shrink-0 md:w-48 flex md:justify-end">
                    {wa && (
                      <a href={wa} target="_blank" rel="noreferrer" data-testid={`waiting-nudge-${h.provider_id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 min-h-[42px] px-5 rounded-xl border border-[var(--line)] text-ink text-sm font-bold hover:bg-mist">
                        <MessageCircle size={15} className="text-[#25D366]" aria-hidden="true" /> Nudge on WhatsApp
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="flex flex-col gap-3">
          <div className="inline-flex p-1 bg-mist rounded-xl w-fit" role="tablist" aria-label="Decision">
            {DONE_FILTERS.map((f) => (
              <button key={f.key} type="button" role="tab" aria-selected={doneFilter === f.key} data-testid={`kyc-filter-${f.key}`}
                onClick={() => { setDoneFilter(f.key); setOffset(0); }}
                className={`px-3.5 min-h-[34px] text-sm rounded-lg ${doneFilter === f.key ? 'bg-surface text-ink font-semibold shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
                {f.label}{doneFilter === f.key ? ` · ${decidedTotal}` : ''}
              </button>
            ))}
          </div>
          {decidedShown.length === 0 ? <Empty text="No documents here." /> : (
            <ul className="flex flex-col divide-y divide-[var(--line)]">
              {decidedShown.map((d, i) => (
                <li key={d.id} className="py-3 flex items-center gap-3">
                  <Thumb small doc={d} load={loadFile} onOpen={() => openViewer(decidedShown, i, 'preview')} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-ink truncate"><span className="font-semibold">{docLabel(d.doc_type)}</span> · <Link to={`/hosts/${d.provider_id}`} className="hover:underline">{d.business_name || 'Unnamed business'}</Link></div>
                    <div className="text-xs text-ink-soft truncate" data-testid="kyc-doc-times">
                      {d.status === 'rejected' && d.rejection_reason ? `Reason: ${d.rejection_reason}` : `Reviewed ${when(d.reviewed_at || d.uploaded_at)}`}
                    </div>
                  </div>
                  <button type="button" onClick={() => openViewer(decidedShown, i, 'review')}
                    className="shrink-0 min-h-[36px] px-3.5 rounded-lg text-sm font-semibold text-ink hover:bg-mist">Open</button>
                </li>
              ))}
            </ul>
          )}
          {decidedTotal > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-ink-soft">{offset + 1}–{Math.min(offset + decided.length, decidedTotal)} of {decidedTotal}</span>
              <div className="flex gap-2">
                <button onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))} disabled={offset === 0 || loading} data-testid="kyc-page-prev"
                  className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-lg border border-[var(--line)] text-xs font-bold text-ink disabled:opacity-40"><ChevronLeft size={13} /> Prev</button>
                <button onClick={() => setOffset((o) => o + PAGE_SIZE)} disabled={offset + PAGE_SIZE >= decidedTotal || loading} data-testid="kyc-page-next"
                  className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-lg border border-[var(--line)] text-xs font-bold text-ink disabled:opacity-40">Next <ChevronRight size={13} /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {viewIndex >= 0 && viewList[viewIndex] && (
        <Viewer docs={viewList} index={viewIndex} setIndex={setViewIndex} load={loadFile} busy={busy} paused={!!reviewTarget}
          onDecide={decide} onClose={closeViewer} mode={viewMode} onMode={setViewMode} />
      )}
      {reviewTarget && (
        <ReviewDialog target={reviewTarget} busy={busy === reviewTarget.doc.id} error={dialogError}
          onCancel={() => { setReviewTarget(null); setDialogError(null); }}
          onConfirm={async (reason) => { const err = await submit(reviewTarget.doc, reviewTarget.decision, reason); if (err) setDialogError(err); else setReviewTarget(null); }} />
      )}
    </Page>
  );
}

/** Who the host is: photo with their first place tucked in the corner, name (opens the profile), one line. */
function HostLine({ id, name, sub, avatar, place }: { id: string; name: string; sub: string; avatar?: string | null; place?: any }) {
  return (
    <div className="flex items-center gap-3 min-w-0 md:w-80 shrink-0">
      <span className="relative shrink-0">
        <Avatar src={avatar} name={name} size={44} />
        {place && <span className="absolute -bottom-1 -right-2"><PropertyThumb src={place.image} type={place.type} title={place.title} size={24} className="ring-2 ring-surface !rounded-md" /></span>}
      </span>
      <div className="min-w-0 pl-1">
        <Link to={`/hosts/${id}`} className="block font-semibold text-ink truncate hover:underline">{name}</Link>
        <div className="text-xs text-ink-soft truncate">{sub}</div>
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="py-14 text-center">
      <ShieldCheck size={28} className="mx-auto text-pine" aria-hidden="true" />
      <p className="mt-2 text-sm text-ink-soft">{text}</p>
    </div>
  );
}
