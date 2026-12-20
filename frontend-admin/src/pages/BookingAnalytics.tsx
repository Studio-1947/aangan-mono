import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { useAdminData } from '@/context/AdminDataContext';
import StatCard from '@/components/admin/StatCard';
import { DayColumns, HBar } from '@/components/charts';
import { FilterBar, ListSearch, SearchFilter, SelectFilter, RANGE_OPTIONS, inRange, matches, type Range } from '@/components/Filters';
import { Page, PageHeader, RefreshButton, DataGate, Card, Pill, GhostButton } from '@/components/layout/Page';
import { bookingState, countByDay, dayKey, dayRange, daysBetween, pct, shortDay, typeLabel, type BookingState, townOf, townOptions } from '@/lib/insights';

const REASON: Record<string, string> = {
  plans_changed: 'Plans changed', found_other: 'Found another place', price_details: 'Price or details',
  host_not_responding: 'Host not responding', weather_road: 'Weather or road', fully_booked: 'Fully booked',
  not_available: 'Not available', family_health: 'Family or health', no_show: 'No-show', other: 'Other',
};
const WHO: Record<string, string> = { guest: 'Traveller', host: 'Host', admin: 'Aangan team' };
const STATE_PILL: Record<BookingState, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  confirmed: { label: 'Confirmed', tone: 'ok' }, accepted: { label: 'Accepted', tone: 'neutral' },
  waiting: { label: 'Waiting for host', tone: 'warn' }, cancelled: { label: 'Cancelled', tone: 'bad' },
  other: { label: 'Open', tone: 'neutral' },
};

type Who = 'all' | 'others' | 'self';
type StatusF = 'all' | BookingState;

/**
 * How booking requests turn into trips, from the booking rows themselves: who books, how far
 * ahead, for how many, what happens to each request and, when one is cancelled, by whom and why.
 */
export default function BookingAnalytics() {
  const { bookings, users, listings } = useAdminData();
  const [range, setRange] = useState<Range>('all');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState<StatusF>('all');
  const [who, setWho] = useState<Who>('all');
  const [q, setQ] = useState('');
  const [hostQ, setHostQ] = useState('');
  const [town, setTown] = useState('all');

  // A self-booking: the guest's account owns the business the listing belongs to.
  const { providerOfUser, providerOfListing, hostName } = useMemo(() => {
    const providerOfUser = new Map<string, string>();
    const hostName = new Map<string, string>();
    for (const u of users) if (u.providerId) { providerOfUser.set(u.id, u.providerId); hostName.set(u.providerId, u.businessName || u.name || 'Host'); }
    const providerOfListing = new Map<string, string>(listings.map((l) => [l.id, l.providerId]));
    return { providerOfUser, providerOfListing, hostName };
  }, [users, listings]);
  const isSelf = (b: any) => {
    const p = providerOfListing.get(b.listingId);
    return !!p && providerOfUser.get(b.userId) === p;
  };

  const types = useMemo(() => [...new Set(bookings.map((b) => b.listingType).filter(Boolean))].sort(), [bookings]);
  const placeOfListing = useMemo(() => new Map(listings.map((l) => [l.id, l.location])), [listings]);
  const rows = bookings.filter((b) =>
    inRange(b.createdAt, range)
    && (type === 'all' || b.listingType === type)
    && (status === 'all' || bookingState(b) === status)
    && (who === 'all' || (who === 'self' ? isSelf(b) : !isSelf(b)))
    && (town === 'all' || townOf(placeOfListing.get(b.listingId)) === town)
    && matches(q, b.guestName, b.guestPhone, b.listingTitle));
  const active = range !== 'all' || type !== 'all' || status !== 'all' || who !== 'all' || town !== 'all' || !!q;
  const clear = () => { setRange('all'); setType('all'); setStatus('all'); setWho('all'); setTown('all'); setQ(''); };

  const a = useMemo(() => {
    const st = (s: BookingState) => rows.filter((b) => bookingState(b) === s).length;
    const confirmed = st('confirmed'); const cancelled = st('cancelled'); const waiting = st('waiting'); const accepted = st('accepted');
    // A request without a guest count is one person, the same rule the group-size chart uses.
    const guests = rows.reduce((s, b) => s + (Number(b.guests) || 1), 0);

    // Lead time: from the day it was asked for to the first day of the trip.
    const lead = { '0–1 days': 0, '2–3 days': 0, '4–7 days': 0, '8–30 days': 0, 'Over a month': 0 };
    const leads: number[] = [];
    for (const b of rows) {
      const made = dayKey(b.createdAt); const start = dayKey(b.checkIn);
      if (!made || !start) continue;
      const n = Math.max(0, daysBetween(made, start)); leads.push(n);
      if (n <= 1) lead['0–1 days']++; else if (n <= 3) lead['2–3 days']++; else if (n <= 7) lead['4–7 days']++; else if (n <= 30) lead['8–30 days']++; else lead['Over a month']++;
    }
    const party = { Solo: 0, Two: 0, '3–4': 0, '5 or more': 0 };
    for (const b of rows) { const g = Number(b.guests) || 1; if (g <= 1) party.Solo++; else if (g === 2) party.Two++; else if (g <= 4) party['3–4']++; else party['5 or more']++; }
    const length = { 'Same day': 0, '1 night or day': 0, '2 nights or days': 0, '3 or more': 0 };
    for (const b of rows) {
      const s = dayKey(b.checkIn); const e = dayKey(b.checkOut);
      const n = Number(b.days) || (s && e ? daysBetween(s, e) : 0);
      if (n <= 0) length['Same day']++; else if (n === 1) length['1 night or day']++; else if (n === 2) length['2 nights or days']++; else length['3 or more']++;
    }
    const cancelledRows = rows.filter((b) => bookingState(b) === 'cancelled');
    const byWho = new Map<string, number>(); const byReason = new Map<string, number>();
    for (const b of cancelledRows) {
      const w = b.cancelledBy ? WHO[b.cancelledBy] || b.cancelledBy : 'Not recorded';
      byWho.set(w, (byWho.get(w) || 0) + 1);
      const r = b.cancelReason ? REASON[b.cancelReason] || b.cancelReason : 'No reason given';
      byReason.set(r, (byReason.get(r) || 0) + 1);
    }
    const byType = [...new Set(rows.map((b) => b.listingType || 'unknown'))].map((t) => {
      const r = rows.filter((b) => (b.listingType || 'unknown') === t);
      const n = (s: BookingState) => r.filter((b) => bookingState(b) === s).length;
      return { t, total: r.length, confirmed: n('confirmed'), cancelled: n('cancelled'), open: r.length - n('confirmed') - n('cancelled') };
    }).sort((x, y) => y.total - x.total);
    const hostMap = new Map<string, any[]>();
    for (const b of rows) { const p = providerOfListing.get(b.listingId) || 'unknown'; hostMap.set(p, [...(hostMap.get(p) || []), b]); }
    const byHost = [...hostMap.entries()].map(([p, r]) => ({
      p, name: hostName.get(p) || r[0]?.listingTitle || 'Unknown host', total: r.length,
      confirmed: r.filter((b) => bookingState(b) === 'confirmed').length,
      cancelled: r.filter((b) => bookingState(b) === 'cancelled').length,
    })).sort((x, y) => y.total - x.total);
    const today = dayKey(new Date().toISOString())!;
    const upcoming = rows.filter((b) => ['confirmed', 'accepted', 'waiting'].includes(bookingState(b)) && (dayKey(b.checkIn) || '') >= today)
      .sort((x, y) => String(x.checkIn).localeCompare(String(y.checkIn)));
    const byDay = new Map(countByDay(rows, (b) => b.createdAt));
    const firstDay = [...byDay.keys()][0];
    const perDay = firstDay ? dayRange(firstDay, dayKey(new Date().toISOString())!).map((k) => ({ key: k, label: shortDay(k), a: byDay.get(k) || 0, b: 0 })) : [];
    const medianLead = leads.length ? [...leads].sort((x, y) => x - y)[Math.floor(leads.length / 2)] : null;
    return { confirmed, cancelled, waiting, accepted, guests, lead, party, length, byWho, byReason, cancelledRows, byType, byHost, upcoming, perDay, medianLead,
      self: rows.filter(isSelf).length };
  }, [rows, providerOfListing, hostName]);

  const total = rows.length;
  const funnel = [
    { label: 'Requested', n: total, tone: 'neutral' as const },
    { label: 'Not cancelled', n: total - a.cancelled, tone: 'neutral' as const },
    { label: 'Accepted or confirmed', n: a.accepted + a.confirmed, tone: 'neutral' as const },
    { label: 'Confirmed', n: a.confirmed, tone: 'ok' as const },
  ];
  const maxOf = (o: Record<string, number>) => Math.max(1, ...Object.values(o));
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((x, y) => y[1] - x[1]);

  return (
    <DataGate>
      <Page testId="booking-analytics-page">
        <PageHeader
          eyebrow="Overview"
          title="Booking analytics"
          subtitle="aangan introduces host and traveller; the money for the stay or ride moves directly between them."
          actions={<><GhostButton to="/bookings/requests">All requests</GhostButton><RefreshButton /></>}
        />

        <FilterBar count={total} total={bookings.length} noun="booking requests" active={active} onClear={clear}>
          <SearchFilter value={q} onChange={setQ} placeholder="Guest, phone or listing" />
          <SelectFilter label="Requested" value={range} onChange={setRange} options={RANGE_OPTIONS} />
          <SelectFilter label="Listing type" value={type} onChange={setType}
            options={[{ value: 'all', label: 'All types' }, ...types.map((t) => ({ value: t, label: typeLabel(t) }))]} />
          <SelectFilter<StatusF> label="Status" value={status} onChange={setStatus} options={[
            { value: 'all', label: 'Any status' }, { value: 'waiting', label: 'Waiting for host' }, { value: 'accepted', label: 'Accepted' },
            { value: 'confirmed', label: 'Confirmed' }, { value: 'cancelled', label: 'Cancelled' }]} />
          <SelectFilter<Who> label="Who booked" value={who} onChange={setWho} options={[
            { value: 'all', label: 'Everyone' }, { value: 'others', label: 'Hide self-bookings' }, { value: 'self', label: 'Self-bookings only' }]} />
          <SelectFilter label="Location" value={town} onChange={setTown} options={townOptions(bookings.map((b) => placeOfListing.get(b.listingId)))} />
        </FilterBar>

        <div className="grid gap-3 md:gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
          <StatCard label="Requests" to="/bookings/requests" value={total} note={a.self ? `${a.self} are hosts booking themselves` : 'No self-bookings'} tone={a.self ? 'warn' : 'neutral'} />
          <StatCard label="Confirmed" to="/bookings/requests?status=confirmed" value={a.confirmed} note={`${pct(a.confirmed, total)}% of requests`} tone={a.confirmed ? 'ok' : 'neutral'} />
          <StatCard label="Cancelled" to="/bookings/requests?status=cancelled" value={a.cancelled} note={`${pct(a.cancelled, total)}% of requests`} tone={a.cancelled ? 'bad' : 'neutral'} />
          <StatCard label="Waiting for host" to="/bookings/requests?status=waiting" value={a.waiting} note={a.waiting ? 'Need an answer' : 'None waiting'} tone={a.waiting ? 'warn' : 'neutral'} />
          <StatCard label="Guests asked for" to="/bookings/requests" value={a.guests} note={total ? `${(a.guests / total).toFixed(1)} per request` : '—'} />
          <StatCard label="Booked ahead" to="#how-far-ahead" value={a.medianLead === null ? '—' : `${a.medianLead} d`} note="Median days before the trip" />
        </div>

        {total === 0 ? (
          <Card><p className="text-sm text-ink-soft">No booking requests match these filters.</p></Card>
        ) : (
          <>
            <div className="grid gap-6 grid-cols-1 xl:grid-cols-5 items-start">
              <Card title="From request to trip" className="xl:col-span-3">
                <div className="flex flex-col gap-3">
                  {funnel.map((f) => <HBar key={f.label} label={f.label} value={f.n} max={total} tone={f.tone} right={`${f.n} · ${pct(f.n, total)}%`} />)}
                </div>
              </Card>
              <Card title="Why requests were cancelled" className="xl:col-span-2">
                {a.cancelled === 0 ? <p className="text-sm text-ink-soft">None cancelled.</p> : (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2.5">
                      <div className="text-xs font-semibold text-ink-soft">Cancelled by</div>
                      {sorted(a.byWho).map(([k, n]) => <HBar key={k} label={k} value={n} max={a.cancelled} tone="bad" />)}
                    </div>
                    <div className="flex flex-col gap-2.5">
                      <div className="text-xs font-semibold text-ink-soft">Reason</div>
                      {sorted(a.byReason).map(([k, n]) => <HBar key={k} label={k} value={n} max={a.cancelled} tone="neutral2" />)}
                    </div>
                  </div>
                )}
              </Card>
            </div>

            <Card title="Requests by the day they were made">
              <DayColumns days={a.perDay} aLabel="Requests" />
            </Card>

            <div className="grid gap-6 grid-cols-1 md:grid-cols-3">
              <Card title="How far ahead" id="how-far-ahead">{Object.entries(a.lead).map(([k, n]) => <HBar key={k} label={k} value={n} max={maxOf(a.lead)} />)}</Card>
              <Card title="Group size">{Object.entries(a.party).map(([k, n]) => <HBar key={k} label={k} value={n} max={maxOf(a.party)} />)}</Card>
              <Card title="Trip length">{Object.entries(a.length).map(([k, n]) => <HBar key={k} label={k} value={n} max={maxOf(a.length)} />)}</Card>
            </div>

            <div className="grid gap-6 grid-cols-1 xl:grid-cols-2 items-start">
              <Card title="By listing type">
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead><tr className="text-left text-xs text-ink-soft border-b border-[var(--line)]">
                      <th scope="col" className="py-2 px-1 font-semibold">Type</th><th scope="col" className="py-2 px-1 font-semibold text-right">Requests</th>
                      <th scope="col" className="py-2 px-1 font-semibold text-right">Confirmed</th><th scope="col" className="py-2 px-1 font-semibold text-right">Cancelled</th>
                      <th scope="col" className="py-2 px-1 font-semibold text-right">Open</th></tr></thead>
                    <tbody>
                      {a.byType.map((r) => (
                        <tr key={r.t} className="border-b border-[var(--line)] last:border-b-0">
                          <th scope="row" className="py-2.5 px-1 text-left font-semibold text-ink">{typeLabel(r.t)}</th>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.total}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.confirmed}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.cancelled}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.open}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card title="Hosts receiving requests" right={<ListSearch value={hostQ} onChange={setHostQ} placeholder="Search hosts" />}>
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead><tr className="text-left text-xs text-ink-soft border-b border-[var(--line)]">
                      <th scope="col" className="py-2 px-1 font-semibold">Host</th><th scope="col" className="py-2 px-1 font-semibold text-right">Requests</th>
                      <th scope="col" className="py-2 px-1 font-semibold text-right">Confirmed</th><th scope="col" className="py-2 px-1 font-semibold text-right">Cancelled</th></tr></thead>
                    <tbody>
                      {a.byHost.filter((r) => matches(hostQ, r.name)).slice(0, hostQ ? 50 : 10).map((r) => (
                        <tr key={r.p} className="border-b border-[var(--line)] last:border-b-0">
                          <th scope="row" className="py-2.5 px-1 text-left font-semibold text-ink">{r.p !== 'unknown' ? <Link to={`/hosts/${r.p}`} className="underline-offset-2 hover:underline">{r.name}</Link> : r.name}</th>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.total}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.confirmed}</td>
                          <td className="py-2.5 px-1 text-right tabular-nums">{r.cancelled}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!hostQ && a.byHost.length > 10 && <p className="text-xs text-ink-soft">Top 10 of {a.byHost.length} hosts</p>}
              </Card>
            </div>

            <Card title="Coming up" right={<span className="text-xs text-ink-soft">Not cancelled, starting today or later</span>}>
              {a.upcoming.length === 0 ? <p className="text-sm text-ink-soft">No upcoming trips in these filters.</p> : (
                <ul className="flex flex-col gap-2">
                  {a.upcoming.slice(0, 8).map((b) => {
                    const s = STATE_PILL[bookingState(b)];
                    const start = dayKey(b.checkIn);
                    return (
                      <li key={b.id} className="flex items-center gap-3 sm:gap-4 p-3 rounded-xl bg-mist/60">
                        <div className="w-12 text-center shrink-0">
                          <div className="text-[10px] uppercase text-ink-soft">{start ? new Date(`${start}T00:00:00`).toLocaleDateString('en-IN', { month: 'short' }) : ''}</div>
                          <div className="font-display font-bold text-xl text-ink">{start ? Number(start.slice(8)) : '?'}</div>
                        </div>
                        <div className="flex-1 min-w-0 text-sm">
                          <div className="font-semibold text-ink truncate">{b.listingTitle || 'Listing'} <span className="text-ink-soft font-normal">· {typeLabel(b.listingType)}</span></div>
                          <div className="text-xs text-ink-soft truncate">{b.guestName || 'Guest'} · {b.guests || 1} {Number(b.guests) === 1 ? 'guest' : 'guests'}</div>
                        </div>
                        <Pill tone={s.tone}>{s.label}</Pill>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </>
        )}
      </Page>
    </DataGate>
  );
}
