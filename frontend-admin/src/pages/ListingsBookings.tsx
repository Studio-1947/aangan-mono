import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAdminData } from '@/context/AdminDataContext';
import ListingsTab from '@/components/admin/ListingsTab';
import BookingsTab from '@/components/admin/BookingsTab';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate, Card } from '@/components/layout/Page';
import { typeLabel, townOf, townOptions } from '@/lib/insights';
import { FilterBar, ListSearch, SelectFilter, RANGE_OPTIONS, inRange, matches, type Range } from '@/components/Filters';

const BUSINESS = ['homestay', 'driver', 'guide', 'cafe', 'shop'];

function Bar({ label, n, max, right, tone = 'neutral' }: { label: string; n: number; max: number; right?: string; tone?: 'neutral' | 'warn' }) {
  const w = max > 0 ? Math.max(2, Math.round((n / max) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-sm"><span className="text-ink truncate">{label}</span><span className="text-ink-soft tabular-nums shrink-0">{right ?? n}</span></div>
      <div className="h-2 rounded-full bg-mist" aria-hidden="true"><div className={`grow-x h-2 rounded-full ${tone === 'warn' ? 'bg-gold' : 'bg-chart-1'}`} style={{ width: `${w}%` }} /></div>
    </div>
  );
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** First words of a place, so "Darjeeling, West Bengal" and "Darjeeling" count together. */
const areaOf = (loc?: string | null) => (loc || '').split(',')[0].trim() || 'No area given';

/** Business listings and every booking, with a summary of what looks wrong on top. */
export default function ListingsBookings({ fixedView }: { fixedView?: 'listings' | 'bookings' }) {
  const { listings, bookings, deleteListing, reload } = useAdminData();
  // ?view=bookings&status=confirmed opens straight on that list (links from Booking analytics).
  const [params] = useSearchParams();
  const view: 'listings' | 'bookings' = fixedView || (params.get('view') === 'bookings' ? 'bookings' : 'listings');

  const biz = useMemo(() => listings.filter((l) => l.type !== 'spot'), [listings]);
  const { byType, byArea, medians, flags } = useMemo(() => {
    const businessRows = biz.filter((l) => BUSINESS.includes(l.type));
    const byType = BUSINESS.map((t) => ({ t, rows: businessRows.filter((l) => l.type === t) }));
    const areaMap = new Map<string, number>();
    for (const l of businessRows) areaMap.set(areaOf(l.location), (areaMap.get(areaOf(l.location)) || 0) + 1);
    const byArea = [...areaMap.entries()].sort((a, b) => b[1] - a[1]);
    const medians: Record<string, number> = {};
    for (const { t, rows } of byType) medians[t] = median(rows.map((r) => Number(r.price) || 0).filter((p) => p > 0));

    const flags: { key: string; what: string; detail: string; ids: string[] }[] = [];
    // A price under a fifth of its kind's median is almost always a typo (₹100 for a day's drive).
    for (const l of businessRows) {
      const m = medians[l.type];
      const p = Number(l.price) || 0;
      if (m > 0 && p > 0 && p < m / 5) flags.push({ key: `p-${l.id}`, what: 'Price', detail: `${l.title} (${l.type}) at ₹${p}, the usual ${l.type} price is ₹${m}.`, ids: [l.id] });
    }
    // The same host listing the same kind of service under the same name more than once.
    const dup = new Map<string, any[]>();
    for (const l of businessRows) {
      const k = `${l.providerId}|${l.type}|${(l.title || '').trim().toLowerCase()}`;
      dup.set(k, [...(dup.get(k) || []), l]);
    }
    for (const [k, rows] of dup) if (rows.length > 1) flags.push({ key: `d-${k}`, what: `×${rows.length}`, detail: `${rows[0].title} is listed ${rows.length} times as a ${rows[0].type}.`, ids: rows.map((r) => r.id) });
    for (const l of businessRows) {
      if (/^(test|asd+|qwe+|xyz|a|d)$/i.test((l.title || '').trim())) flags.push({ key: `t-${l.id}`, what: 'Test', detail: `"${l.title}" in ${areaOf(l.location)} looks like a test entry.`, ids: [l.id] });
    }
    return { byType, byArea, medians, flags };
  }, [biz]);

  // Filters: listings view
  const [lq, setLq] = useState(view === 'bookings' ? '' : params.get('q') || '');
  const [lType, setLType] = useState('all');
  const [lArea, setLArea] = useState('all');
  const [flagged, setFlagged] = useState<'all' | 'flagged'>('all');
  const flaggedIds = new Set(flags.flatMap((f) => f.ids));
  const shownListings = biz.filter((l) => matches(lq, l.title, l.location, l.description)
    && (lType === 'all' || l.type === lType) && (lArea === 'all' || areaOf(l.location) === lArea)
    && (flagged === 'all' || flaggedIds.has(l.id)));
  const lActive = !!lq || lType !== 'all' || lArea !== 'all' || flagged !== 'all';
  const listingTypes = [...new Set(biz.map((l) => l.type))].sort();
  // Filters: bookings view
  const [bq, setBq] = useState(view === 'bookings' ? params.get('q') || '' : '');
  const [bType, setBType] = useState('all');
  const [bRange, setBRange] = useState<Range>('all');
  const [bTown, setBTown] = useState('all');
  const placeOf = useMemo(() => new Map(listings.map((l) => [l.id, l.location])), [listings]);
  const shownBookings = bookings.filter((b) => matches(bq, b.guestName, b.guestPhone, b.listingTitle)
    && (bType === 'all' || b.listingType === bType) && inRange(b.createdAt, bRange)
    && (bTown === 'all' || townOf(placeOf.get(b.listingId)) === bTown));
  const bActive = !!bq || bType !== 'all' || bRange !== 'all' || bTown !== 'all';
  const bookingTypes = [...new Set(bookings.map((b) => b.listingType).filter(Boolean))].sort();

  const maxType = Math.max(1, ...byType.map((x) => x.rows.length));
  const maxArea = Math.max(1, ...byArea.map(([, n]) => n));
  const waiting = bookings.filter((b) => b.awaitingHost).length;

  return (
    <DataGate>
      <Page testId="listings-page">
        <PageHeader
          eyebrow="Operate"
          title={view === 'listings' ? 'Listings' : 'Booking requests'}
          subtitle={view === 'listings'
            ? `${biz.length} services from ${new Set(biz.map((l) => l.providerId)).size} hosts`
            : `${bookings.length} booking requests${waiting ? ` · ${waiting} waiting for a host` : ''}. aangan introduces; host and traveller settle directly.`}
          actions={<RefreshButton />}
        />
        <ActionMessage />

        {view === 'listings' && <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
          <Card title="By type">
            {byType.map(({ t, rows }) => (
              <Bar key={t} label={typeLabel(t)} n={rows.length} max={maxType}
                right={rows.length ? `${rows.length}${medians[t] ? ` · usually ₹${medians[t].toLocaleString('en-IN')}` : ''}` : '0'} />
            ))}
          </Card>
          <Card title="By area">
            {byArea.length === 0 && <p className="text-sm text-ink-soft">No business listings yet.</p>}
            {byArea.slice(0, 7).map(([a, n]) => <Bar key={a} label={a} n={n} max={maxArea} />)}
            {byArea.length > 7 && <p className="text-xs text-ink-soft">and {byArea.length - 7} more areas</p>}
          </Card>
          <Card title="Looks wrong" right={flags.length ? <span className="px-2.5 py-0.5 rounded-full bg-flag/10 text-flag-dark text-xs font-bold">{flags.length}</span> : null}>
            {flags.length === 0 && <p className="text-sm text-ink-soft">Nothing stands out: no odd prices, repeats or test names.</p>}
            <ul className="flex flex-col gap-2.5">
              {flags.slice(0, 6).map((f) => (
                <li key={f.key} className="flex gap-3 text-sm">
                  <span className="w-12 shrink-0 font-bold text-flag">{f.what}</span>
                  <span className="text-ink">{f.detail}</span>
                </li>
              ))}
            </ul>
            {flags.length > 6 && <p className="text-xs text-ink-soft">and {flags.length - 6} more</p>}
            <Link to="/system" className="text-sm font-bold text-ink underline underline-offset-2 hover:no-underline">Run the clean-up checks</Link>
          </Card>
        </div>}


        {view === 'listings' ? (
          <>
            <FilterBar count={shownListings.length} total={biz.length} noun="services" active={lActive}
              onClear={() => { setLq(''); setLType('all'); setLArea('all'); setFlagged('all'); }}>
              <SelectFilter label="Type" value={lType} onChange={setLType}
                options={[{ value: 'all', label: 'All types' }, ...listingTypes.map((x) => ({ value: x, label: typeLabel(x) }))]} />
              <SelectFilter label="Location" value={lArea} onChange={setLArea}
                options={[{ value: 'all', label: 'All areas' }, ...byArea.map(([a]) => ({ value: a, label: a }))]} />
              <SelectFilter label="Checks" value={flagged} onChange={setFlagged}
                options={[{ value: 'all', label: 'All services' }, { value: 'flagged', label: `Looks wrong (${flaggedIds.size})` }]} />
            </FilterBar>
            <ListingsTab listings={shownListings} onDeleteListing={deleteListing}
              search={<ListSearch value={lq} onChange={setLq} placeholder="Search name or place" />} />
          </>
        ) : (
          <>
            <FilterBar count={shownBookings.length} total={bookings.length} noun="bookings" active={bActive}
              onClear={() => { setBq(''); setBType('all'); setBRange('all'); setBTown('all'); }}>
              <SelectFilter label="Type" value={bType} onChange={setBType}
                options={[{ value: 'all', label: 'All types' }, ...bookingTypes.map((x) => ({ value: x, label: typeLabel(x) }))]} />
              <SelectFilter label="Requested" value={bRange} onChange={setBRange} options={RANGE_OPTIONS} />
              <SelectFilter label="Location" value={bTown} onChange={setBTown} options={townOptions(bookings.map((b) => placeOf.get(b.listingId)))} />
            </FilterBar>
            <BookingsTab bookings={shownBookings} onChanged={() => reload({ background: true })} initialFilter={params.get('status')}
              search={<ListSearch value={bq} onChange={setBq} placeholder="Search guest, phone or listing" />} />
          </>
        )}
      </Page>
    </DataGate>
  );
}
