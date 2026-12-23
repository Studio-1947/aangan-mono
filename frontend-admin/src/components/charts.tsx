import { useState } from 'react';
import { useChartStyle, type ChartStyle } from '@/context/ChartStyleContext';
import CountUp from '@/components/CountUp';
import { useEntered } from '@/lib/motion';

/**
 * Chart pieces drawn with plain elements and the theme's colours, so they read the same in light
 * and dark mode and need no chart library. Neutral series use chart-1 / chart-2 (black and grey,
 * or white and grey); status colours appear only where the bar is a status.
 */

export type Tone = 'neutral' | 'neutral2' | 'ok' | 'warn' | 'bad';
export const TONE_BG: Record<Tone, string> = {
  neutral: 'bg-chart-1', neutral2: 'bg-chart-2', ok: 'bg-pine', warn: 'bg-gold', bad: 'bg-flag',
};

/** A colour for a donut slice: a status tone, or a category number (1 to 6). */
export type Slice = { label: string; value: number; color: Tone | 1 | 2 | 3 | 4 | 5 | 6; hint?: string };
const TONE_VAR: Record<Tone, string> = { neutral: '--chart-1', neutral2: '--chart-2', ok: '--ok', warn: '--warn', bad: '--bad' };
const sliceColor = (c: Slice['color']) => `rgb(var(${typeof c === 'number' ? `--cat-${c}` : TONE_VAR[c]}))`;

/**
 * A donut: the total (or a chosen figure) in the middle, slices around it, and a legend with the
 * count and share of each. Hovering a slice or its legend row lifts it and puts it in the middle.
 */
export function Donut({ slices, center, centerLabel, size = 168, label }: {
  slices: Slice[]; center?: string | number; centerLabel?: string; size?: number; label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const entered = useEntered();
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((s, x) => s + x.value, 0);
  const r = 15.9155; // circumference 100, so dash lengths are percentages
  let at = 25; // start at 12 o'clock
  const gap = shown.length > 1 ? 0.8 : 0;
  const h = hover !== null ? shown[hover] : null;
  const pctOf = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
  return (
    <div className="flex flex-col sm:flex-row items-center gap-5 min-w-0">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 42 42" className="w-full h-full -rotate-0" role="img"
          aria-label={`${label}: ${shown.map((s) => `${s.label} ${s.value}`).join(', ') || 'none'}`}>
          <circle cx="21" cy="21" r={r} fill="none" stroke="rgb(var(--mist))" strokeWidth="5.2" />
          {shown.map((s, i) => {
            const len = (s.value / total) * 100;
            const drawn = entered ? Math.max(0, len - gap) : 0;
            const el = (
              <circle key={s.label} cx="21" cy="21" r={r} fill="none" stroke={sliceColor(s.color)}
                strokeWidth={hover === i ? 6.6 : 5.2} strokeDasharray={`${drawn} ${100 - drawn}`}
                strokeDashoffset={at} className="donut-slice cursor-pointer"
                style={{ opacity: hover === null || hover === i ? 1 : 0.35 }}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
            );
            at -= len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center pointer-events-none">
          <div>
            <div className="font-display font-bold text-2xl text-ink tabular-nums leading-none">{h ? h.value : <CountUp value={center ?? total} />}</div>
            <div className="text-[11px] text-ink-soft mt-1 max-w-[90px] leading-tight">{h ? `${h.label} · ${pctOf(h.value)}%` : centerLabel}</div>
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-1.5 w-full min-w-0">
        {shown.map((s, i) => (
          <li key={s.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2.5 text-sm rounded-lg px-2 py-1 -mx-2 ${hover === i ? 'bg-mist' : ''}`}>
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: sliceColor(s.color) }} aria-hidden="true" />
            <span className="text-ink min-w-0 flex-1 truncate">{s.label}{s.hint && <span className="text-ink-soft"> · {s.hint}</span>}</span>
            <span className="text-ink font-semibold tabular-nums">{s.value}</span>
            <span className="text-ink-soft tabular-nums w-10 text-right">{pctOf(s.value)}%</span>
          </li>
        ))}
        {shown.length === 0 && <li className="text-sm text-ink-soft">Nothing to show yet.</li>}
      </ul>
    </div>
  );
}

/** A labelled horizontal bar. */
export function HBar({ label, value, max, right, tone = 'neutral', sub }: {
  label: string; value: number; max: number; right?: string; tone?: Tone; sub?: string;
}) {
  const w = max > 0 && value > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-ink min-w-0 truncate">{label}{sub && <span className="block text-[11px] text-ink-soft">{sub}</span>}</span>
        <span className="text-ink-soft tabular-nums shrink-0">{right ?? value}</span>
      </div>
      <div className="h-2 rounded-full bg-mist" aria-hidden="true">
        <div className={`grow-x h-2 rounded-full ${TONE_BG[tone]}`} style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

/** One stacked bar split into parts, with a legend underneath. */
export function StackBar({ parts, label }: { parts: { label: string; value: number; tone: Tone }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3.5 rounded-full overflow-hidden bg-mist gap-0.5" role="img"
        aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} className={`grow-x ${TONE_BG[p.tone]}`} style={{ flex: p.value }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {parts.map((p) => (
          <div key={p.label} className="min-w-0">
            <div className="font-display font-bold text-2xl text-ink tabular-nums"><CountUp value={p.value} /></div>
            <div className="flex items-center gap-1.5 text-xs text-ink-soft">
              <span className={`w-2 h-2 rounded-full shrink-0 ${TONE_BG[p.tone]}`} aria-hidden="true" />
              <span className="truncate">{p.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A chart over time: one column (or point) per day, two neutral series (`a` bottom, `b` stacked
 * on top). Bar or line follows the style picked in the top bar. Labels are thinned so they
 * never collide, on a phone too.
 */
export function DayColumns({ days, aLabel, bLabel, height = 160, style }: {
  days: { key: string; label: string; a: number; b: number }[]; aLabel: string; bLabel?: string; height?: number;
  /** Force one style; otherwise the console-wide choice. */
  style?: ChartStyle;
}) {
  const { chartStyle } = useChartStyle();
  const mode = style || chartStyle;
  const hasB = !!bLabel && days.some((d) => d.b > 0);
  const max = Math.max(1, ...days.map((d) => (mode === 'line' ? Math.max(d.a, d.b) : d.a + d.b)));
  const every = Math.max(1, Math.ceil(days.length / 8));
  const tip = (d: { label: string; a: number; b: number }) => `${d.label}: ${d.a} ${aLabel}${bLabel ? `, ${d.b} ${bLabel}` : ''}`;
  const aria = days.map(tip).join('; ');
  const ticks = [max, Math.round(max / 2), 0];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4 text-xs text-ink-soft">
        <span className="flex items-center gap-1.5"><span className={`${mode === 'line' ? 'w-3 h-0.5' : 'w-2.5 h-2.5 rounded-sm'} bg-chart-1`} aria-hidden="true" />{aLabel}</span>
        {bLabel && <span className="flex items-center gap-1.5"><span className={`${mode === 'line' ? 'w-3 h-0.5' : 'w-2.5 h-2.5 rounded-sm'} bg-chart-2`} aria-hidden="true" />{bLabel}</span>}
      </div>
      <div className="flex gap-2">
        {/* Scale */}
        <div className="flex flex-col justify-between text-[10px] text-ink-soft tabular-nums text-right w-6 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((t, i) => <span key={i} className="leading-none">{t}</span>)}
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          {mode === 'line' ? (
            <LinePlot days={days} max={max} height={height} hasB={hasB} tip={tip} aria={aria} />
          ) : (
            <div className="relative flex items-end gap-[3px] border-b border-[var(--line)]" style={{ height }} role="img" aria-label={aria}>
              <Gridlines />
              {days.map((d, i) => (
                <div key={d.key} style={{ animationDelay: `${Math.round((i / days.length) * 260)}ms` }} className="grow-y relative flex-1 min-w-0 flex flex-col justify-end items-center h-full group" title={tip(d)}>
                  {d.b > 0 && <div className="w-full max-w-[32px] bg-chart-2 rounded-t-[3px] transition-[height,opacity] duration-500 ease-glide group-hover:opacity-80" style={{ height: `${(d.b / max) * 100}%` }} />}
                  {d.a > 0 && <div className={`w-full max-w-[32px] bg-chart-1 transition-[height,opacity] duration-500 ease-glide group-hover:opacity-80 ${d.b > 0 ? '' : 'rounded-t-[3px]'}`} style={{ height: `${(d.a / max) * 100}%` }} />}
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-[3px]">
            {days.map((d, i) => (
              <div key={d.key} className="flex-1 min-w-0 text-center text-[10px] text-ink-soft whitespace-nowrap overflow-visible">
                {i === days.length - 1 || (i % every === 0 && days.length - 1 - i >= every) ? d.label : ''}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Gridlines() {
  return (
    <div className="absolute inset-0 flex flex-col justify-between pointer-events-none" aria-hidden="true">
      <span className="border-t border-dashed border-[var(--line)]" /><span className="border-t border-dashed border-[var(--line)]" /><span />
    </div>
  );
}

/**
 * The line version. Points sit at the centre of each day's slot, the same places the columns
 * stand, so the day labels line up in both styles. Strokes do not stretch with the width.
 */
function LinePlot({ days, max, height, hasB, tip, aria }: {
  days: { key: string; label: string; a: number; b: number }[]; max: number; height: number; hasB: boolean;
  tip: (d: { label: string; a: number; b: number }) => string; aria: string;
}) {
  const n = days.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / max) * 96;
  const path = (k: 'a' | 'b') => days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(d[k]).toFixed(2)}`).join(' ');
  const showDots = n <= 45;
  return (
    <div className="relative border-b border-[var(--line)]" style={{ height }} role="img" aria-label={aria}>
      <Gridlines />
      {/* Drawn left to right; a new period draws again. */}
      <div key={`${days[0]?.key}-${n}`} className="draw-x absolute inset-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
        <path d={`${path('a')} L${x(n - 1).toFixed(2)},100 L${x(0).toFixed(2)},100 Z`} className="fill-chart-1" opacity="0.08" />
        {hasB && <path d={path('b')} fill="none" className="stroke-chart-2" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
        <path d={path('a')} fill="none" className="stroke-chart-1" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {/* Hover slots with dots, in HTML so they stay round at any width. */}
      <div className="absolute inset-0 flex">
        {days.map((d) => (
          <div key={d.key} className="relative flex-1 group" title={tip(d)}>
            <span className="absolute inset-y-0 left-1/2 w-px bg-[var(--line)] opacity-0 group-hover:opacity-100" aria-hidden="true" />
            {hasB && <span className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-2 h-2 rounded-full bg-surface border-2 border-chart-2 ${showDots ? '' : 'opacity-0 group-hover:opacity-100'}`} style={{ bottom: `${(d.b / max) * 96}%` }} aria-hidden="true" />}
            <span className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-2.5 h-2.5 rounded-full bg-surface border-2 border-chart-1 ${showDots ? '' : 'opacity-0 group-hover:opacity-100'}`} style={{ bottom: `${(d.a / max) * 96}%` }} aria-hidden="true" />
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
