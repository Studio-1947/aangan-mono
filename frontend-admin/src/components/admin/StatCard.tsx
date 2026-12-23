import { Link } from 'react-router-dom';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import CountUp from '@/components/CountUp';

export type Tone = 'neutral' | 'ok' | 'warn' | 'bad';

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  /** Kept for older callers. Icons are neutral now: colour is reserved for status (see `tone`). */
  color?: string;
  /** A short line under the number. */
  note?: string;
  /** Colours the note only, and only when it carries meaning (good, needs attention, bad). */
  tone?: Tone;
  testId?: string;
  /** Where the details for this figure live; shows a round arrow button. */
  to?: string;
}

const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-ink-soft',
  ok: 'text-pine',
  warn: 'text-gold-dark',
  bad: 'text-flag',
};

/**
 * One figure on a card. The label is the card's exact text (tests look it up by it), the number is
 * large, and an optional note says what the number means.
 */
export default function StatCard({ label, value, icon: Icon, note, tone = 'neutral', testId, to }: StatCardProps) {
  return (
    <div className={`mist-panel relative h-full p-5 flex flex-col gap-1.5 min-w-0 ${to ? 'group transition-shadow hover:shadow-md' : ''}`} data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold text-ink-soft leading-snug min-w-0">{label}</div>
        {Icon && (
          <span className="hidden sm:grid w-8 h-8 rounded-lg place-items-center bg-mist text-ink-soft shrink-0" aria-hidden="true">
            <Icon size={16} />
          </span>
        )}
      </div>
      <div className="font-display font-bold text-3xl text-ink leading-tight tabular-nums"><CountUp value={value} /></div>
      <div className="flex items-end justify-between gap-2 mt-auto">
        {note ? <div className={`text-xs ${TONE_TEXT[tone]} min-w-0`}>{note}</div> : <span />}
        {to && (
          // The whole card is the link (the ::after covers it); the round arrow shows where it goes.
          // A "#section" target scrolls to that part of the same page.
          to.startsWith('#') ? (
            <a href={to} aria-label={`${label}: see details`} title="See details" className="shrink-0 w-8 h-8 grid place-items-center rounded-full border border-[var(--line)] bg-surface text-ink transition-colors group-hover:bg-primary group-hover:text-primary-fg group-hover:border-transparent after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              onClick={(e) => { e.preventDefault(); document.getElementById(to.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          ) : (
            <Link to={to} aria-label={`${label}: see details`} title="See details" className="shrink-0 w-8 h-8 grid place-items-center rounded-full border border-[var(--line)] bg-surface text-ink transition-colors group-hover:bg-primary group-hover:text-primary-fg group-hover:border-transparent after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          )
        )}
      </div>
    </div>
  );
}
