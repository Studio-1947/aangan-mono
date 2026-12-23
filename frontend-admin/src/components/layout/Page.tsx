import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useAdminData } from '@/context/AdminDataContext';

/** The page frame every section uses: same width, same padding, same header. */
export function Page({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 py-6 md:py-8 flex flex-col gap-6" data-testid={testId}>
      {children}
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }: {
  eyebrow: string; title: string; subtitle?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-widest text-ink-soft">{eyebrow}</div>
        <h1 className="mt-1 font-display font-bold text-3xl md:text-4xl text-ink leading-tight">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A plain secondary button, used for Refresh and similar. With `to` it is a link that looks the same. */
export function GhostButton({ children, onClick, title, testId, to }: {
  children: React.ReactNode; onClick?: () => void; title?: string; testId?: string; to?: string;
}) {
  const cls = 'inline-flex items-center gap-1.5 min-h-[40px] px-4 text-sm font-bold border border-[var(--line)] rounded-full text-ink bg-surface hover:bg-mist transition-colors';
  if (to) return <Link to={to} title={title} data-testid={testId} className={cls}>{children}</Link>;
  return (
    <button type="button" onClick={onClick} title={title} data-testid={testId} className={cls}>
      {children}
    </button>
  );
}

export function RefreshButton() {
  const { reload } = useAdminData();
  return (
    <GhostButton onClick={() => reload()}>
      <RefreshCw size={14} aria-hidden="true" /> Refresh Data
    </GhostButton>
  );
}

/** A section card with an optional heading row. */
export function Card({ title, right, children, className = '', testId, id }: {
  title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; testId?: string; id?: string;
}) {
  return (
    <section id={id} className={`mist-panel p-5 md:p-6 flex flex-col gap-4 min-w-0 scroll-mt-24 ${className}`} data-testid={testId}>
      {(title || right) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-display font-bold text-lg text-ink">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/** A status pill. Colour only when the word itself is a status. */
export function Pill({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'info' }) {
  const cls = {
    neutral: 'bg-mist text-ink-soft',
    ok: 'bg-pine/10 text-pine-dark',
    warn: 'bg-gold/20 text-gold-dark',
    bad: 'bg-flag/10 text-flag-dark',
    info: 'bg-info/15 text-info-dark',
  }[tone];
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${cls}`}>{children}</span>;
}

/** Feedback from the last action, as the old Console showed it, without the pulsing. */
export function ActionMessage() {
  const { actionMsg, setActionMsg } = useAdminData();
  if (!actionMsg) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-4 p-4 rounded-xl bg-mist border border-[var(--line)] text-sm text-ink font-semibold">
      <span>{actionMsg}</span>
      <button type="button" onClick={() => setActionMsg('')} className="text-ink-soft hover:text-ink text-xs">Dismiss</button>
    </div>
  );
}

/**
 * Holds a section until the shared admin data is in, and shows the old "Access Denied" screen when
 * it could not be loaded.
 */
export function DataGate({ children }: { children: React.ReactNode }) {
  const { loading, error, stats, partial, reload } = useAdminData();
  const nav = useNavigate();
  if (loading && !stats) return <div className="p-16 text-center text-ink-soft">Loading Admin Dashboard...</div>;
  // A server or network failure is not a permissions problem: offer a retry, not the sign-in page.
  if (error && error !== 'Admin authorization required') {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="font-display font-bold text-3xl text-ink">Could not load</h1>
        <p className="text-ink-soft mt-2">{error}. Check the connection and try again.</p>
        <button onClick={() => reload()} className="mt-6 px-6 py-2.5 rounded-full bg-primary text-primary-fg font-bold btn-hover">
          Try again
        </button>
      </div>
    );
  }
  if (!error && partial.length > 0) {
    return (
      <>
        <div role="status" className="mx-4 md:mx-8 mt-4 rounded-2xl border border-[var(--line)] bg-gold/15 p-3 text-sm text-ink flex flex-wrap items-center gap-3">
          <span className="flex-1 min-w-0">Some lists did not load ({partial.join(', ')}); figures that use them may be out of date.</span>
          <button onClick={() => reload({ background: true })} className="min-h-[36px] px-3 rounded-lg font-bold underline underline-offset-2">Retry</button>
        </div>
        {children}
      </>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="font-display font-bold text-3xl text-ink">Access Denied</h1>
        <p className="text-ink-soft mt-2">{error}</p>
        <button onClick={() => nav('/login')} className="mt-6 px-6 py-2.5 rounded-full bg-primary text-primary-fg font-bold btn-hover">
          Sign In
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
