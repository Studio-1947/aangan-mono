import { useLayoutEffect, useRef, useState } from 'react';

type Box = { left: number; top: number; width: number; height: number };

/**
 * The highlight of a tab bar or menu, which slides to the entry that becomes active. Put it inside
 * the bar, which must be `relative`; the entries (or any wrapper around them) must not be. The
 * active entry is the one marked data-active, else the selected tab or the current page's link.
 * `line` is the rule under a tab; `pill` is a filled shape behind it, so its bar needs `isolate`.
 */
export default function ActiveMark({ dep, variant = 'line', className = '' }: {
  /** Changes when another entry may have become the active one. */
  dep: unknown; variant?: 'line' | 'pill'; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const bar = ref.current?.parentElement;
    if (!bar) return;
    const measure = () => {
      const el = bar.querySelector<HTMLElement>('[data-active="true"]')
        ?? bar.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]');
      const next = el && el.offsetWidth ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : null;
      setBox((was) => (was && next && (Object.keys(next) as (keyof Box)[]).every((k) => was[k] === next[k]) ? was : next));
    };
    measure();
    // A font arriving, a count appearing or the window resizing all move the entries.
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    bar.querySelectorAll('a, button').forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [dep]);

  const style = box && (variant === 'line'
    ? { left: box.left, top: box.top + box.height - 2, width: box.width, height: 2 }
    : box);
  return (
    <span ref={ref} aria-hidden="true" hidden={!style} style={style ?? undefined}
      className={`absolute pointer-events-none transition-[left,top,width,height] duration-300 ease-glide ${variant === 'line' ? 'bg-ink rounded-full' : '-z-10'} ${className}`} />
  );
}
