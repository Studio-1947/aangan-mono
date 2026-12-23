import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useTheme } from '@/context/ThemeContext';

export type MapPoint = {
  name: string;
  n: number;
  /** Town centre, latitude then longitude. */
  at: [number, number];
  /** What is counted there, for the popup (listing titles). */
  items: string[];
};

// OpenStreetMap's own tiles (decision 2026-12-18: CARTO's free basemaps are for non-commercial use).
// Fine under OSM's tile policy for a staff-only console: few users, the attribution shown, no bulk
// download. OSM has one style, so dark mode dims it with a CSS filter (.leaflet-tiles-dark, index.css).
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * A real, zoomable map of the hills: one circle per town, sized by how many listings or requests
 * it has. Click a circle for what is there; `focus` flies the map to a town (from Top towns).
 */
export default function LiveMap({ points, focus, onFocus, noun }: {
  points: MapPoint[]; focus: string | null; onFocus: (name: string | null) => void; noun: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<string, L.CircleMarker>());
  const { theme } = useTheme();

  // Create the map once.
  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true })
      .setView([27.0, 88.3], 10);
    m.on('focus', () => m.scrollWheelZoom.enable()); // wheel zoom only once the map is clicked into
    m.on('blur', () => m.scrollWheelZoom.disable());
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // The card can change size after first paint (fonts, sidebar); keep the tiles filling it.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  // Tiles follow light / dark mode.
  useEffect(() => {
    const m = map.current; if (!m) return;
    tiles.current?.remove();
    tiles.current = L.tileLayer(TILES, {
      attribution: ATTRIBUTION, maxZoom: 19, className: theme === 'dark' ? 'leaflet-tiles-dark' : '',
    }).addTo(m);
  }, [theme]);

  // Circles for the current points; the view fits them whenever the set of towns changes.
  const townsKey = points.map((p) => p.name).sort().join('|');
  useEffect(() => {
    const m = map.current; const g = layer.current; if (!m || !g) return;
    g.clearLayers(); markers.current.clear();
    const max = Math.max(1, ...points.map((p) => p.n));
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--chart-1').trim();
    const colour = ink ? `rgb(${ink.replace(/\s+/g, ',')})` : '#111';
    points.forEach((p, i) => {
      const c = L.circleMarker(p.at, {
        radius: 8 + Math.sqrt(p.n / max) * 22, color: colour, weight: 2, fillColor: colour, fillOpacity: 0.18,
      });
      const list = p.items.slice(0, 8).map((t) => `<li>${esc(t)}</li>`).join('');
      c.bindPopup(`<div class="aangan-pop"><b>${esc(p.name)}</b><span>${p.n} ${esc(noun)}</span>${list ? `<ul>${list}</ul>` : ''}${p.items.length > 8 ? `<em>and ${p.items.length - 8} more</em>` : ''}</div>`);
      // Name the biggest towns on the map; the rest show their name on hover.
      c.bindTooltip(`${esc(p.name)} · ${p.n}`, { permanent: i < 6, direction: 'right', offset: [10, 0], className: 'aangan-tip' });
      c.on('click', () => onFocus(p.name));
      c.on('popupclose', () => onFocus(null));
      c.addTo(g);
      markers.current.set(p.name, c);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, noun, theme]);

  useEffect(() => {
    // Only refit when the towns themselves change, not on every count update.
    const m = map.current;
    if (m && points.length) m.fitBounds(L.latLngBounds(points.map((p) => p.at)).pad(0.25), { maxZoom: 12 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [townsKey]);

  // Fly to a town picked outside the map.
  useEffect(() => {
    const m = map.current; if (!m || !focus) return;
    const c = markers.current.get(focus);
    if (!c) return;
    m.flyTo(c.getLatLng(), Math.max(m.getZoom(), 13), { duration: 0.8 });
    c.openPopup();
  }, [focus]);

  const reset = () => {
    const m = map.current; if (!m || !points.length) return;
    m.closePopup(); onFocus(null);
    m.flyToBounds(L.latLngBounds(points.map((p) => p.at)).pad(0.25), { maxZoom: 12, duration: 0.6 });
  };

  return (
    <div className="relative">
      <div ref={box} className="aangan-map w-full rounded-2xl border border-[var(--line)] overflow-hidden" style={{ height: 420 }}
        role="region" aria-label={`Map of ${noun} by town. ${points.map((p) => `${p.name} ${p.n}`).join(', ')}`} tabIndex={0} />
      <button type="button" onClick={reset}
        className="absolute top-3 right-3 z-[500] min-h-[34px] px-3 rounded-lg bg-surface border border-[var(--line)] text-xs font-bold text-ink shadow-sm hover:bg-mist">
        Show all towns
      </button>
    </div>
  );
}
