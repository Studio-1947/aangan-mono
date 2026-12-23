import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { BLOCKS, type Block } from '@/assets/darjeelingBlocks';
import type { MapPoint } from '@/components/LiveMap';

/**
 * Darjeeling district, drawn by the console: each block a clean shape tinted by its subdivision,
 * one outline round the district, block names in small caps, and a circle per town on top.
 *
 * Towns are placed with a straight conversion from latitude and longitude to the drawing's units,
 * fitted against towns whose block is known (Mirik, Kurseong, Siliguri, Naxalbari, Phansidewa,
 * Takdah all land in their own block). Good to a kilometre or two: right for "which town".
 */
export const toMap = (lat: number, lon: number) => ({
  x: 85.2 + (lon - 87.98) * 795.4,
  y: 34.2 + (27.22 - lat) * 921.7,
});
/** Whether a place falls on the district drawing (Kalimpong, Lava and Pedong do not). */
export const onDistrictMap = (lat: number, lon: number) => {
  const { x, y } = toMap(lat, lon);
  return x > 60 && x < 530 && y > 20 && y < 760 && !(lon > 88.44 && lat > 26.95);
};

// The frame: the district only, without the empty margin and legend of the source drawing.
const VB = { x: 70, y: 22, w: 470, h: 748 };
const SUBDIVISIONS: Block['subdivision'][] = ['Darjeeling', 'Mirik', 'Kurseong', 'Siliguri'];
const SUB_VAR: Record<Block['subdivision'], string> = {
  Darjeeling: 'var(--dj-darjeeling)', Mirik: 'var(--dj-mirik)', Kurseong: 'var(--dj-kurseong)', Siliguri: 'var(--dj-siliguri)',
};

export default function DistrictMap({ points, focus, onFocus, noun }: {
  points: MapPoint[]; focus: string | null; onFocus: (name: string | null) => void; noun: string;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoverBlock, setHoverBlock] = useState<string | null>(null);
  const [pickedBlock, setPickedBlock] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());

  const shown = useMemo(() => points.filter((p) => onDistrictMap(p.at[0], p.at[1]))
    .map((p) => ({ ...p, ...toMap(p.at[0], p.at[1]) })), [points]);
  const max = Math.max(1, ...shown.map((p) => p.n));
  const picked = shown.find((p) => p.name === focus) || null;

  // Which block each town sits in, measured on the drawn shapes themselves.
  const [blockOf, setBlockOf] = useState<Record<string, string>>({});
  useLayoutEffect(() => {
    const out: Record<string, string> = {};
    for (const p of shown) {
      for (const b of BLOCKS) {
        const el = pathRefs.current.get(b.id);
        if (!el || typeof el.isPointInFill !== 'function') continue;
        const pt = new DOMPoint(p.x - b.dx, p.y - b.dy);
        try { if (el.isPointInFill(pt)) { out[p.name] = b.name; break; } } catch { /* older browser */ }
      }
    }
    setBlockOf(out);
  }, [shown]);

  const countIn = (blockName: string) => shown.filter((p) => blockOf[p.name] === blockName).reduce((s, p) => s + p.n, 0);
  const subCount = (sub: string) => shown.filter((p) => BLOCKS.find((b) => b.name === blockOf[p.name])?.subdivision === sub).reduce((s, p) => s + p.n, 0);

  // Picking a town (here or in Top towns) zooms in on it.
  useEffect(() => {
    if (!picked) return;
    const w = box.current?.clientWidth || 1; const h = box.current?.clientHeight || 1;
    const z = 2.4;
    setZoom(z);
    setPan({ x: (0.5 - (picked.x - VB.x) / VB.w) * w * z, y: (0.5 - (picked.y - VB.y) / VB.h) * h * z });
  }, [picked]);

  const reset = () => { setZoom(1); setPan({ x: 0, y: 0 }); onFocus(null); setPickedBlock(null); };
  const zoomBy = (f: number) => {
    const nz = Math.min(5, Math.max(1, zoom * f));
    setPan(nz === 1 ? { x: 0, y: 0 } : { x: (pan.x * nz) / zoom, y: (pan.y * nz) / zoom });
    setZoom(nz);
  };

  const activeBlock = hoverBlock || pickedBlock;
  const blockInfo = BLOCKS.find((b) => b.name === activeBlock);
  const pct = (x: number, y: number) => ({ left: `${((x - VB.x) / VB.w) * 100}%`, top: `${((y - VB.y) / VB.h) * 100}%` });
  // Name the biggest towns on the map; the rest are named on hover and in Top towns.
  const named = new Set([...shown].sort((a, b) => b.n - a.n).slice(0, zoom > 1.5 ? 12 : 5).map((p) => p.name));
  // A tag goes to the left of its circle when another named town sits just to its right.
  const tagLeft = (p: { name: string; x: number; y: number }) => shown.some((o) => o.name !== p.name && named.has(o.name)
    && o.x > p.x && o.x - p.x < 70 / zoom && Math.abs(o.y - p.y) < 16 / zoom) || p.x > VB.x + VB.w * 0.8;

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={box}
        className="relative w-full mx-auto rounded-2xl border border-[var(--line)] bg-[var(--dj-sea)] overflow-hidden touch-none select-none"
        style={{ aspectRatio: `${VB.w} / ${VB.h}`, maxWidth: 440, cursor: zoom > 1 ? 'grab' : 'default' }}
        role="region" aria-label={`Map of Darjeeling district: ${shown.map((p) => `${p.name} ${p.n}`).join(', ')}`}
        onPointerDown={(e) => { if (zoom > 1) drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current; if (!d) return;
          if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
          setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
        }}
        onPointerUp={() => { setTimeout(() => { drag.current = null; }, 0); }}
        onPointerLeave={() => { drag.current = null; }}
      >
        <div className="absolute inset-0 transition-transform duration-300 ease-out origin-center" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="absolute inset-0 w-full h-full" aria-hidden="true">
            {/* One outline round the whole district, drawn under the blocks. */}
            <g fill="none" stroke="var(--dj-edge)" strokeWidth={5} strokeLinejoin="round">
              {BLOCKS.map((b) => <path key={b.id} d={b.d} transform={`translate(${b.dx} ${b.dy})`} />)}
            </g>
            {/* Blocks, tinted by subdivision, with a thin light seam between them. */}
            <g strokeLinejoin="round">
              {BLOCKS.map((b) => {
                const on = activeBlock === b.name;
                return (
                  <path key={b.id} ref={(el) => { if (el) pathRefs.current.set(b.id, el); }}
                    d={b.d} transform={`translate(${b.dx} ${b.dy})`}
                    fill={SUB_VAR[b.subdivision]} stroke="var(--dj-seam)" strokeWidth={1.4 / zoom}
                    className="transition-[filter] duration-150 cursor-pointer"
                    style={{ filter: on ? 'brightness(0.92) saturate(1.3)' : undefined }}
                    onPointerEnter={() => setHoverBlock(b.name)} onPointerLeave={() => setHoverBlock(null)}
                    onClick={() => { if (!drag.current?.moved) setPickedBlock(pickedBlock === b.name ? null : b.name); }} />
                );
              })}
            </g>
            {/* Block names */}
            <g fill="var(--dj-label)" fontFamily="inherit" fontWeight={600} textAnchor="middle" style={{ letterSpacing: '0.08em', pointerEvents: 'none' }}>
              {BLOCKS.filter((b) => b.label).map((b) => {
                const words = b.name.toUpperCase().split(' ');
                const fs = 9.5 / Math.sqrt(zoom);
                return (
                  <text key={b.id} x={b.label![0]} y={b.label![1] - ((words.length - 1) * fs * 0.6)} fontSize={fs}>
                    {words.map((w, i) => <tspan key={i} x={b.label![0]} dy={i ? fs * 1.2 : 0}>{w}</tspan>)}
                  </text>
                );
              })}
            </g>
          </svg>

          {/* Towns */}
          {shown.map((p) => {
            const size = (12 + Math.sqrt(p.n / max) * 26) / zoom;
            const on = focus === p.name;
            return (
              <div key={p.name} className="absolute" style={pct(p.x, p.y)}>
                <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => onFocus(on ? null : p.name)}
                  aria-label={`${p.name}: ${p.n} ${noun}`} aria-pressed={on} title={`${p.name} · ${p.n}`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm transition-colors ${on ? 'bg-ink' : 'bg-ink/80 hover:bg-ink'}`}
                  style={{ width: size, height: size, boxShadow: `0 0 0 ${2 / zoom}px rgb(var(--surface))` }} />
                {named.has(p.name) && (
                  <span className="absolute whitespace-nowrap rounded-md bg-surface/95 px-1.5 py-0.5 font-semibold text-ink shadow-sm pointer-events-none"
                    style={{ fontSize: 11 / zoom, transform: tagLeft(p) ? `translate(calc(-100% - ${size / 2 + 4 / zoom}px), -50%)` : `translate(${size / 2 + 4 / zoom}px, -50%)` }}>
                    {p.name} <span className="font-normal text-ink-soft">{p.n}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="absolute top-3 left-3 flex flex-col rounded-xl overflow-hidden border border-[var(--line)] bg-surface shadow-sm">
          <button type="button" onClick={() => zoomBy(1.5)} aria-label="Zoom in" className="w-9 h-9 grid place-items-center text-ink hover:bg-mist"><Plus size={16} /></button>
          <button type="button" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out" disabled={zoom === 1} className="w-9 h-9 grid place-items-center text-ink hover:bg-mist border-t border-[var(--line)] disabled:opacity-40"><Minus size={16} /></button>
        </div>
        {(zoom > 1 || focus || pickedBlock) && (
          <button type="button" onClick={reset}
            className="absolute top-3 right-3 min-h-[34px] px-3 rounded-lg bg-surface border border-[var(--line)] text-xs font-bold text-ink shadow-sm hover:bg-mist">
            Whole district
          </button>
        )}

        {/* What is under the pointer or picked: a block, or a town */}
        {picked ? (
          <div className="absolute bottom-3 left-3 right-3 rounded-2xl border border-[var(--line)] bg-surface shadow-xl p-4 text-sm" role="status">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-display font-bold text-lg text-ink leading-tight">{picked.name}</div>
                <div className="text-xs text-ink-soft">{picked.n} {noun}{blockOf[picked.name] ? ` · ${blockOf[picked.name]} block` : ''}</div>
              </div>
              <button type="button" onClick={reset} aria-label="Close" className="w-8 h-8 -mr-1 -mt-1 grid place-items-center rounded-lg text-ink-soft hover:bg-mist"><X size={16} /></button>
            </div>
            {picked.items.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 max-h-32 overflow-y-auto text-ink">
                {picked.items.slice(0, 12).map((t, i) => <li key={i} className="truncate">· {t}</li>)}
                {picked.items.length > 12 && <li className="text-xs text-ink-soft">and {picked.items.length - 12} more</li>}
              </ul>
            )}
          </div>
        ) : blockInfo ? (
          <div className="absolute bottom-3 left-3 rounded-xl border border-[var(--line)] bg-surface/95 shadow-md px-3 py-2 text-sm pointer-events-none" role="status">
            <div className="font-semibold text-ink">{blockInfo.name} block</div>
            <div className="text-xs text-ink-soft">{blockInfo.subdivision} subdivision · {countIn(blockInfo.name)} {noun}</div>
          </div>
        ) : null}
      </div>

      {/* Subdivisions */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-ink-soft">
        {SUBDIVISIONS.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[4px] border border-[var(--dj-edge)]" style={{ background: SUB_VAR[s] }} aria-hidden="true" />
            {s} <b className="text-ink tabular-nums font-semibold">{subCount(s)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
