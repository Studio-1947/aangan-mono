import { useEffect, useRef, useState } from 'react';

/**
 * Motion for the console, kept to one place: figures count up, charts grow in, and the highlight in
 * a menu or tab bar slides to the new entry. The CSS half is in index.css ("Motion"). Anyone whose
 * device asks for reduced motion gets the final state straight away.
 */

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const COUNT_MS = 700;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** The one number in a figure such as "₹1,23,456", "12.5%" or 42, with the text around it; null when there is none, or several. */
export function splitFigure(value: string | number): { before: string; n: number; after: string; decimals: number; grouped: boolean } | null {
  const m = /^([^\d]*?)(-?\d[\d,]*(?:\.\d+)?)([^\d]*)$/.exec(String(value));
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return { before: m[1], n, after: m[3], decimals: m[2].split('.')[1]?.length ?? 0, grouped: m[2].includes(',') };
}

/**
 * The figure, counting from what was last shown (0 the first time) to its new value. It always
 * ends on exactly the text it was given; text without a single number is returned as it is.
 */
export function useCountUp(value: string | number): string | number {
  const from = useRef(0);
  const [shown, setShown] = useState<string | number>(() => {
    const f = splitFigure(value);
    return f && f.n !== 0 && !prefersReducedMotion() ? format(f, 0) : value;
  });

  useEffect(() => {
    const f = splitFigure(value);
    if (!f || prefersReducedMotion() || from.current === f.n) {
      from.current = f?.n ?? 0;
      setShown(value);
      return;
    }
    const start = from.current;
    let t0 = 0;
    let raf = requestAnimationFrame(function step(now) {
      t0 ||= now;
      const p = Math.min(1, (now - t0) / COUNT_MS);
      const at = start + (f.n - start) * easeOut(p);
      from.current = p < 1 ? at : f.n;
      setShown(p < 1 ? format(f, at) : value);
      if (p < 1) raf = requestAnimationFrame(step);
    });
    // Frames stop in a background tab; the real figure must not wait for them.
    const done = window.setTimeout(() => { cancelAnimationFrame(raf); from.current = f.n; setShown(value); }, COUNT_MS + 300);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(done); };
  }, [value]);

  return shown;
}

function format(f: NonNullable<ReturnType<typeof splitFigure>>, at: number): string {
  const text = f.grouped
    ? at.toLocaleString('en-IN', { minimumFractionDigits: f.decimals, maximumFractionDigits: f.decimals })
    : at.toFixed(f.decimals);
  return f.before + text + f.after;
}

/** False for the first painted frame, then true: lets a CSS transition run from "empty" to the real size. */
export function useEntered(): boolean {
  const [entered, setEntered] = useState(prefersReducedMotion);
  useEffect(() => {
    if (entered) return;
    // Two frames, so the empty state is painted first; the timer covers a background tab.
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setEntered(true)); });
    const t = window.setTimeout(() => setEntered(true), 200);
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); window.clearTimeout(t); };
  }, [entered]);
  return entered;
}
