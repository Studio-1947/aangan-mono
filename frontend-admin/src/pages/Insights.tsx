import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useAdminData } from '@/context/AdminDataContext';
import LiveMap, { type MapPoint } from '@/components/LiveMap';
import DistrictMap, { onDistrictMap } from '@/components/DistrictMap';
import { HBar } from '@/components/charts';
import PincodeCard, { regionOf, type PinPick } from '@/components/admin/PincodeCard';
import { FilterBar, SelectFilter, ListHeader, ListSearch, RANGE_OPTIONS, inRange, matches, type Range } from '@/components/Filters';
import { Card, GhostButton } from '@/components/layout/Page';
import { hasProfile, isHostUser, isTraveller, passActive, typeLabel } from '@/lib/insights';
import ActiveMark from '@/components/ActiveMark';

/**
 * Approximate town centres (longitude, latitude) for drawing the map only. Neighbourhoods inside a
 * town count as the town (Lebong is Darjeeling), so bubbles do not pile on top of each other. A
 * place not listed is shown under the map instead of being guessed.
 */
const TOWNS: Record<string, [number, number]> = {
  Darjeeling: [88.263, 27.041], Ghoom: [88.247, 27.005], Sonada: [88.274, 26.962], Kurseong: [88.278, 26.881],
  Mirik: [88.183, 26.887], Siliguri: [88.43, 26.727], Kalimpong: [88.468, 27.06], Lamahatta: [88.334, 27.07],
  Takdah: [88.37, 27.035], 'Rangli Rangliot': [88.33, 27.01], Sittong: [88.34, 26.92], Pokhriabong: [88.215, 26.95],
  Sukhiapokhri: [88.16, 26.99], Rimbick: [88.1, 27.12], Lava: [88.66, 27.08], Pedong: [88.6, 27.16], Mungpoo: [88.39, 26.97],
};
/** Words in a listing's place → the town they count as. Longest match wins. */
const ALIASES: [string, string][] = [
  ['darjeeling', 'Darjeeling'], ['lebong', 'Darjeeling'], ['jalapahar', 'Darjeeling'], ['batasia', 'Darjeeling'],
  ['hill cart road', 'Darjeeling'], ['drc parking', 'Darjeeling'], ['chowrasta', 'Darjeeling'],
  ['ghoom', 'Ghoom'], ['ghum', 'Ghoom'], ['jorebunglow', 'Ghoom'], ['sonada', 'Sonada'], ['kurseong', 'Kurseong'],
  ['mirik', 'Mirik'], ['siliguri', 'Siliguri'], ['kalimpong', 'Kalimpong'], ['lamahatta', 'Lamahatta'], ['takdah', 'Takdah'],
  ['tinchuley', 'Takdah'], ['rangli', 'Rangli Rangliot'], ['sittong', 'Sittong'], ['latpanchar', 'Sittong'],
  ['pokhriabong', 'Pokhriabong'], ['sukhiapokhri', 'Sukhiapokhri'], ['sukhia pokhri', 'Sukhiapokhri'], ['rimbick', 'Rimbick'],
  ['lava', 'Lava'], ['pedong', 'Pedong'], ['mungpoo', 'Mungpoo'],
];
/** Places outside the hills that still deserve a name under the map. */
const OFF_MAP: [string, string][] = [['baranagar', 'Kolkata'], ['new town', 'Kolkata'], ['kolkata', 'Kolkata'], ['gangtok', 'Gangtok']];

const byLength = (xs: [string, string][]) => [...xs].sort((a, b) => b[0].length - a[0].length);
function placeOf(loc?: string | null): string | null {
  const s = (loc || '').toLowerCase();
  return s ? byLength(ALIASES).find(([k]) => s.includes(k))?.[1] ?? null : null;
}
function offMapName(loc?: string | null): string {
  const s = (loc || '').toLowerCase();
  return byLength(OFF_MAP).find(([k]) => s.includes(k))?.[1] ?? ((loc || 'No location').split(',')[0].trim() || 'No location');
}

type Layer = 'listings' | 'bookings';

type Role = 'all' | 'traveller' | 'host';
type YesNo = 'all' | 'yes' | 'no';

function downloadCsv(rows: any[]) {
  // A leading = + - @ would run as a formula in Excel or Sheets; a quote mark keeps it as text.
  const cell = (v: unknown) => {
    const s = String(v ?? '');
    const risky = /^[=+\-@\t\r]/.test(s) && !/^\+?[\d\s-]+$/.test(s); // phone numbers stay as they are
    return `"${(risky ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const head = ['Name', 'Phone', 'Role', 'Business', 'Joined', 'Pass active', 'Pincode'].map(cell).join(',');
  const body = rows.map((u) => [u.name, u.phone, u.role, u.businessName, (u.createdAt || '').slice(0, 10), passActive(u) ? 'yes' : 'no', u.pincode].map(cell).join(','));
  const blob = new Blob([[head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `aangan-segment-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Where aangan's hosts and requests are, who the travellers are, and any group of them. */
/** Map, pincodes and the segment builder: a section of the Home page. */
export default function MapAndSegments() {
  const { users, listings, bookings, reload, loadedAt } = useAdminData();

  // Map filters
  const [layer, setLayer] = useState<Layer>('listings');
  const [mapType, setMapType] = useState('all');
  const business = listings.filter((l) => ['homestay', 'driver', 'guide', 'cafe', 'shop'].includes(l.type));
  const listingById = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);
  const mapRows: { loc?: string; title: string }[] = layer === 'listings'
    ? business.filter((l) => mapType === 'all' || l.type === mapType).map((l) => ({ loc: l.location, title: `${l.title} · ${typeLabel(l.type)}` }))
    : bookings.filter((b) => mapType === 'all' || b.listingType === mapType)
      .map((b) => ({ loc: listingById.get(b.listingId)?.location, title: `${b.listingTitle || 'Listing'} · ${b.guestName || 'Guest'}` }));
  const placed = new Map<string, string[]>(); const unplaced = new Map<string, number>();
  for (const r of mapRows) {
    const p = placeOf(r.loc);
    if (p) placed.set(p, [...(placed.get(p) || []), r.title]);
    else { const k = offMapName(r.loc); unplaced.set(k, (unplaced.get(k) || 0) + 1); }
  }
  const points: MapPoint[] = useMemo(() => [...placed.entries()]
    .map(([name, items]) => ({ name, n: items.length, items, at: [TOWNS[name][1], TOWNS[name][0]] as [number, number] }))
    .sort((a, b) => b.n - a.n),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [JSON.stringify([...placed.entries()])]);
  const [focus, setFocus] = useState<string | null>(null);
  // The district drawing by default; the street map (outside tiles) when someone wants streets.
  const [mapKind, setMapKind] = useState<'district' | 'street'>('district');
  const offDistrict = mapKind === 'district' ? points.filter((p) => !onDistrictMap(p.at[0], p.at[1])) : [];
  const noun = layer === 'listings' ? 'listings' : 'booking requests';

  // Live: the figures refetch quietly every minute while this page is open and visible.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload({ background: true }); }, 60_000);
    return () => clearInterval(id);
  }, [reload]);
  const types = [...new Set(business.map((l) => l.type))].sort();

  // Pincodes
  const travellers = users.filter(isTraveller);
  const pins = travellers.filter((u) => !!u.pincode).map((u) => String(u.pincode));
  const [pinPick, setPinPick] = useState<PinPick>(null);
  const pickPins = (p: PinPick) => {
    setPinPick(p);
    if (p) { setRole('traveller'); setPincode('all'); requestAnimationFrame(() => document.getElementById('seg-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
  };
  const withPin = travellers.filter((u) => !!u.pincode).length;

  // Segment builder
  const [role, setRole] = useState<Role>('traveller');
  const [joined, setJoined] = useState<Range>('all');
  const [pass, setPass] = useState<YesNo>('all');
  const [profile, setProfile] = useState<YesNo>('all');
  const [pincode, setPincode] = useState<YesNo>('all');
  const [hostStatus, setHostStatus] = useState('all');
  const [q, setQ] = useState('');
  const yn = (f: YesNo, v: boolean) => f === 'all' || (f === 'yes' ? v : !v);
  const segment = users.filter((u) =>
    u.role !== 'admin'
    && (role === 'all' || (role === 'host' ? isHostUser(u) : isTraveller(u)))
    && inRange(u.createdAt, joined)
    && yn(pass, passActive(u)) && yn(profile, hasProfile(u)) && yn(pincode, !!u.pincode)
    && (hostStatus === 'all' || (u.providerStatus || 'none') === hostStatus)
    && (!pinPick || (!!u.pincode && (pinPick.kind === 'pin' ? String(u.pincode) === pinPick.value : regionOf(String(u.pincode)) === pinPick.value)))
    && matches(q, u.name, u.phone, u.businessName, u.pincode));
  const segActive = !!pinPick || role !== 'traveller' || joined !== 'all' || pass !== 'all' || profile !== 'all' || pincode !== 'all' || hostStatus !== 'all' || !!q;
  const statuses = [...new Set(users.filter(isHostUser).map((u) => u.providerStatus || 'none'))].sort();
  const everyone = users.filter((u) => u.role !== 'admin').length;

  return (
    <section id="map" className="scroll-mt-24 flex flex-col gap-6" data-testid="insights-page" aria-labelledby="map-h">
        <div>
          <h2 id="map-h" className="font-display font-bold text-2xl text-ink">Map & segments</h2>
          <p className="text-sm text-ink-soft">Where hosts are, who travellers are, and any group of them.</p>
        </div>

        <Card title="Where aangan lives" testId="map-card" right={
          <span className="inline-flex items-center gap-2 text-xs text-ink-soft" title="The figures refresh every minute while this page is open">
            <span className="relative flex w-2 h-2" aria-hidden="true"><span className="absolute inset-0 rounded-full bg-pine opacity-60 animate-ping" /><span className="relative w-2 h-2 rounded-full bg-pine" /></span>
            Live{loadedAt ? ` · ${loadedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}
          </span>}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="relative isolate inline-flex p-1 bg-mist rounded-xl border border-[var(--line)]" role="tablist" aria-label="Show on the map">
              <ActiveMark variant="pill" dep={layer} className="rounded-lg bg-surface shadow-sm" />
              {(['listings', 'bookings'] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={layer === v} onClick={() => { setLayer(v); setFocus(null); }}
                  className={`px-3.5 min-h-[36px] text-sm rounded-lg transition-colors ${layer === v ? 'text-ink font-semibold' : 'text-ink-soft hover:text-ink'}`}>
                  {v === 'listings' ? 'Listings' : 'Booking requests'}
                </button>
              ))}
            </div>
            <div className="w-48"><SelectFilter label="Type" value={mapType} onChange={(v) => { setMapType(v); setFocus(null); }}
              options={[{ value: 'all', label: 'All types' }, ...types.map((t) => ({ value: t, label: typeLabel(t) }))]} /></div>
            <div className="w-48"><SelectFilter<'district' | 'street'> label="Map" value={mapKind} onChange={(v) => { setMapKind(v); setFocus(null); }}
              options={[{ value: 'district', label: 'Darjeeling district' }, { value: 'street', label: 'Street map' }]} /></div>
          </div>

          <div className="grid gap-5 grid-cols-1 lg:grid-cols-3 items-start">
            <div className="lg:col-span-2 min-w-0">
              {points.length === 0
                ? <p className="text-sm text-ink-soft py-10 text-center">Nothing to place on the map for these filters.</p>
                : mapKind === 'district'
                  ? <DistrictMap points={points} focus={focus} onFocus={setFocus} noun={noun} />
                  : <LiveMap points={points} focus={focus} onFocus={setFocus} noun={noun} />}
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <div className="text-xs font-semibold text-ink-soft pb-1">Top towns · click to zoom</div>
              {points.slice(0, 10).map((p) => (
                <button key={p.name} type="button" onClick={() => setFocus(p.name === focus ? null : p.name)} aria-pressed={focus === p.name}
                  className={`text-left rounded-xl px-2.5 py-2 transition-colors ${focus === p.name ? 'bg-mist' : 'hover:bg-mist/60'}`}>
                  <HBar label={p.name} value={p.n} max={points[0]?.n || 1} />
                </button>
              ))}
              {points.length === 0 && <p className="text-sm text-ink-soft">No towns matched yet.</p>}
              {(unplaced.size > 0 || offDistrict.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-3">
                  <span className="w-full text-xs text-ink-soft">Not on the map{offDistrict.length ? ' (outside Darjeeling district)' : ''}</span>
                  {offDistrict.map((p) => (
                    <button key={p.name} type="button" onClick={() => { setMapKind('street'); setFocus(p.name); }} title="Show on the street map"
                      className="px-2.5 py-0.5 rounded-full bg-mist text-ink text-xs font-bold hover:bg-[var(--line)]">{p.name} {p.n}</button>
                  ))}
                  {[...unplaced.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                    <span key={k} className="px-2.5 py-0.5 rounded-full bg-mist text-ink-soft text-xs font-bold">{k} {n}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <p className="text-xs text-ink-soft">
            Circle size is the number of {layer === 'listings' ? 'listings' : 'requests, placed at the host’s town'}. Towns are placed at their centre; click a circle to see what is there.{mapKind === 'district' ? ' District map: Wikimedia Commons, Darjeeling Subdivision Map.' : ''}
          </p>
        </Card>

        <div className="grid gap-6 grid-cols-1 items-start">
          <div className="min-w-0 flex flex-col">
          <PincodeCard pins={pins} withPin={withPin} travellers={travellers.length} picked={pinPick} onPick={pickPins} />
          </div>
        </div>

        <section className="flex flex-col gap-4" aria-labelledby="seg-h">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="seg-h" className="font-display font-bold text-xl text-ink">Segment builder</h2>
              <p className="text-sm text-ink-soft">Pick who you mean; the count and list update as you go.</p>
            </div>
            <GhostButton onClick={() => downloadCsv(segment)} testId="segment-download">
              <Download size={14} aria-hidden="true" /> Download CSV
            </GhostButton>
          </div>
          <FilterBar count={segment.length} total={everyone} noun="people" active={segActive}
            onClear={() => { setPinPick(null); setRole('traveller'); setJoined('all'); setPass('all'); setProfile('all'); setPincode('all'); setHostStatus('all'); setQ(''); }}>
            <SelectFilter<Role> label="Who" value={role} onChange={setRole}
              options={[{ value: 'all', label: 'Everyone' }, { value: 'traveller', label: 'Travellers' }, { value: 'host', label: 'Hosts' }]} />
            <SelectFilter label="Joined" value={joined} onChange={setJoined} options={RANGE_OPTIONS} />
            <SelectFilter<YesNo> label="aangan pass" value={pass} onChange={setPass}
              options={[{ value: 'all', label: 'Any' }, { value: 'yes', label: 'Active' }, { value: 'no', label: 'None or lapsed' }]} />
            <SelectFilter<YesNo> label="Profile" value={profile} onChange={setProfile}
              options={[{ value: 'all', label: 'Any' }, { value: 'yes', label: 'Set up' }, { value: 'no', label: 'Not set up' }]} />
            <SelectFilter<YesNo> label="Pincode" value={pincode} onChange={setPincode}
              options={[{ value: 'all', label: 'Any' }, { value: 'yes', label: 'Given' }, { value: 'no', label: 'Not given' }]} />
            {role !== 'traveller' && (
              <SelectFilter label="Host status" value={hostStatus} onChange={setHostStatus}
                options={[{ value: 'all', label: 'Any' }, ...statuses.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))]} />
            )}
          </FilterBar>
          {pinPick && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">From the map of pincodes:</span>
              <button type="button" onClick={() => setPinPick(null)} aria-label="Remove this pick"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-ink text-surface text-xs font-bold">
                {pinPick.kind === 'pin' ? `Pincode ${pinPick.value}` : pinPick.value} <span aria-hidden="true">✕</span>
              </button>
            </div>
          )}
          <div className="mist-panel overflow-hidden">
            <ListHeader title="People in this group" count={segment.length}>
              <ListSearch value={q} onChange={setQ} placeholder="Search name, phone, business, PIN" />
            </ListHeader>
            {segment.length === 0 ? <p className="p-5 text-sm text-ink-soft">Nobody matches these filters.</p> : (
              <ul className="divide-y divide-[var(--line)]">
                {segment.slice(0, 12).map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 md:px-5 py-3 text-sm">
                    <span className="font-semibold text-ink min-w-0 flex-1 truncate">{u.businessName || u.name || 'No name'}</span>
                    <span className="text-ink-soft tabular-nums">{u.phone}</span>
                    <span className="text-ink-soft">{(u.createdAt || '').slice(0, 10)}</span>
                    {passActive(u) && <span className="px-2 py-0.5 rounded-full bg-pine/10 text-pine-dark text-xs font-bold">Pass</span>}
                  </li>
                ))}
              </ul>
            )}
            {segment.length > 12 && <p className="px-5 py-3 text-xs text-ink-soft border-t border-[var(--line)]">and {segment.length - 12} more in the CSV</p>}
          </div>
          <p className="text-xs text-ink-soft">
            Push messages go to everyone, all travellers, all hosts or one person. To reach exactly this group, download the list.
          </p>
        </section>
    </section>
  );
}

