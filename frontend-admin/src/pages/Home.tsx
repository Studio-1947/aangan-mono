import { useEffect, useMemo, useState } from 'react';
import { SelectFilter, RANGE_OPTIONS, inRange, type Range } from '@/components/Filters';
import { Link, useLocation } from 'react-router-dom';
import MapAndSegments from '@/pages/Insights';
import { Users as UsersIcon, Store, LayoutList, Mountain, CalendarCheck, Wallet, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAdminData } from '@/context/AdminDataContext';
import StatCard from '@/components/admin/StatCard';
import { DayColumns, StackBar } from '@/components/charts';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate, Card } from '@/components/layout/Page';
import { bookingState, countByDay, dayKey, dayRange, inr, isCollected, isHostUser, isTraveller, shortDay, sumAmount } from '@/lib/insights';
import CountUp from '@/components/CountUp';

type Task = { n: number; title: string; sub: string; to: string; cta: string; urgent?: boolean; testId?: string };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The first screen: the headline figures, what is waiting on the team, and how things are moving. */
export default function Home() {
  const { user } = useAuth();
  const { stats, users, spots, bookings, payments, hostsWaiting, loadedAt } = useAdminData();
  const [range, setRange] = useState<Range>('30');
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    return () => clearTimeout(id);
  }, [hash]);

  const d = useMemo(() => {
    const travellers = users.filter(isTraveller);
    const hosts = users.filter(isHostUser);
    const latest = users.map((u) => dayKey(u.createdAt)).filter(Boolean).sort().at(-1) || null;
    const joinedLatest = latest ? users.filter((u) => dayKey(u.createdAt) === latest).length : 0;

    // Sign-ups per day in the chosen period, for the days that had any.
    const inR = (u: any) => inRange(u.createdAt, range);
    const t = new Map(countByDay(travellers.filter(inR), (u) => u.createdAt));
    const h = new Map(countByDay(hosts.filter(inR), (u) => u.createdAt));
    // Every day from the start of the period to today, so the chart reads left to right in time.
    const seen = [...new Set([...t.keys(), ...h.keys()])].sort();
    const today = dayKey(new Date().toISOString())!;
    const first = range === 'all' ? seen[0] : dayKey(new Date(Date.now() - (Number(range) - 1) * 86_400_000).toISOString())!;
    const keys = first ? dayRange(first, today) : [];
    const days = keys.map((k) => ({ key: k, label: shortDay(k), a: t.get(k) || 0, b: h.get(k) || 0 }));

    const states = bookings.map(bookingState);
    const count = (s: string) => states.filter((x) => x === s).length;

    const unpaid = payments.filter((p) => p.status === 'created');
    const owed = payments.filter((p) => p.status === 'paid' && p.refundReason && !p.refundedAt);

    return {
      travellers, hosts, latest, joinedLatest, days,
      book: { waiting: count('waiting'), accepted: count('accepted'), confirmed: count('confirmed'), cancelled: count('cancelled') },
      collected: sumAmount(payments.filter(isCollected)),
      unpaid, owed,
      liveSpots: spots.filter((s) => s.published).length,
      drafts: spots.filter((s) => !s.published).length,
    };
  }, [users, spots, bookings, payments, range]);

  const c = hostsWaiting?.counts || {};
  const docsMissing = (c.upload_documents || 0) + (c.fix_rejected || 0);
  const unpaidValue = d.unpaid.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  const tasks: Task[] = [
    { n: c.review_documents || 0, title: 'Hosts waiting for document review', sub: 'They sent everything; nobody goes live until you check it.', to: '/kyc', cta: 'Review', urgent: true },
    { n: d.book.waiting, title: 'Booking requests waiting for a host', sub: 'You can accept for a host who has not answered.', to: '/bookings/requests?status=waiting', cta: 'Open', urgent: true },
    { n: d.owed.length, title: 'Payments owed a refund', sub: 'The automatic refund did not go through.', to: '/payments', cta: 'Refund', urgent: true },
    { n: docsMissing, title: 'Hosts who have not sent documents', sub: 'Missing, or a rejected document to upload again.', to: '/kyc', cta: 'See who' },
    { n: d.unpaid.length, title: 'Checkouts started, never paid', sub: `${inr(unpaidValue)} not completed, mostly aangan passes.`, to: '/payments', cta: 'See orders' },
    { n: stats?.open_feedback || 0, title: 'Open feedback', sub: 'From travellers and hosts.', to: '/feedback', cta: 'Read', testId: 'stat-open-feedback' },
    { n: stats?.open_deliveries || 0, title: 'Home deliveries waiting for a place', sub: 'Requests a cafe or shop has not answered.', to: '/deliveries', cta: 'Open', testId: 'stat-open-deliveries' },
    { n: d.drafts, title: 'Tourist spot drafts', sub: `${d.liveSpots} spots are live; drafts are hidden from visitors.`, to: '/content', cta: 'Edit spots' },
  ];
  const open = tasks.filter((t) => t.n > 0);
  const clear = tasks.filter((t) => t.n === 0);

  // The old Console's "Quick Insights", kept with their exact labels.
  const listingsCount = stats?.active_services ?? stats?.listings ?? 0;
  const bookingsCount = stats?.bookings || 0;
  const providerRate = (stats?.users || 0) > 0 ? Math.round(((stats?.providers || 0) / stats!.users) * 100) : 0;
  const perService = listingsCount > 0 ? (bookingsCount / listingsCount).toFixed(1) : '0';
  const paymentRate = bookingsCount > 0 ? Math.min(100, Math.round(((stats?.paid_bookings ?? 0) / bookingsCount) * 100)) : 0;

  const notLive = hostsWaiting?.hosts.length ?? null;
  const verified = notLive === null ? null : Math.max(0, (stats?.providers || 0) - notLive);

  return (
    <DataGate>
      <Page testId="admin-page">
        <PageHeader
          eyebrow={`${greeting()}${loadedAt ? ` · data as of ${loadedAt.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`}
          title={`Hey ${user?.name ? String(user.name) : 'there'}`}
          subtitle="What moved on aangan and what is waiting on you."
          actions={<RefreshButton />}
        />
        <ActionMessage />

        {stats && (
          <div className="grid gap-3 md:gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
            <StatCard label="Total Users" to="/travellers" value={stats.users} icon={UsersIcon}
              note={d.latest ? `+${d.joinedLatest} on ${shortDay(d.latest)}` : undefined} tone="ok" />
            <StatCard label="Service Providers" to="/hosts" value={stats.providers} icon={Store} note={`${d.hosts.length} host accounts`} />
            <StatCard label="Active Services" to="/listings" value={stats.active_services ?? stats.listings} icon={LayoutList} note="Bookable right now" />
            {/* Live spots only: drafts are not visible to anyone but this console. */}
            <StatCard label="Tourist Spots" to="/content" value={d.liveSpots} icon={Mountain} note={`${d.drafts} drafts`} />
            <StatCard label="Bookings Made" to="/bookings/analytics" value={stats.bookings} icon={CalendarCheck}
              note={`${d.book.confirmed} confirmed`} tone={d.book.confirmed ? 'ok' : 'neutral'} />
            <StatCard label="Paid Transactions" to="/payments" value={stats.payments} icon={Wallet} note={`${inr(d.collected)} collected`} />
          </div>
        )}

        <Card title="Sign-ups by day" right={<div className="w-44"><SelectFilter label="Period" value={range} onChange={setRange} options={RANGE_OPTIONS} /></div>}>
          {d.days.length === 0
            ? <p className="text-sm text-ink-soft">No sign-ups yet.</p>
            : <DayColumns days={d.days} aLabel="Travellers" bLabel="Hosts" height={200} />}
          <p className="text-xs text-ink-soft">
            {d.days.reduce((s, x) => s + x.a, 0)} travellers and {d.days.reduce((s, x) => s + x.b, 0)} hosts in this period.
          </p>
        </Card>

        <div className="grid gap-6 grid-cols-1 xl:grid-cols-5 items-start">
          <div className="xl:col-span-3 flex flex-col gap-6 min-w-0">
            <Card title="Needs you" right={open.length ? <span className="px-2.5 py-0.5 rounded-full bg-gold/20 text-gold-dark text-xs font-bold">{open.length} open</span> : null} testId="needs-you">
              {open.length === 0 && <p className="text-sm text-ink-soft">Nothing is waiting on the team right now.</p>}
              <ul className="flex flex-col">
                {open.map((t) => (
                  <li key={t.title} className="flex items-center gap-3 sm:gap-4 py-3.5 border-t border-[var(--line)] first:border-t-0 first:pt-0" data-testid={t.testId}>
                    <span className={`w-12 sm:w-14 shrink-0 font-display font-bold text-2xl tabular-nums ${t.urgent ? 'text-gold-dark' : 'text-ink'}`}><CountUp value={t.n} /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-ink">{t.title}</span>
                      <span className="block text-xs text-ink-soft mt-0.5 leading-relaxed">{t.sub}</span>
                    </span>
                    <Link to={t.to}
                      className={`shrink-0 inline-flex items-center gap-1 min-h-[40px] px-3 sm:px-4 rounded-xl text-sm font-bold ${t.urgent ? 'bg-primary text-primary-fg' : 'border border-[var(--line)] text-ink hover:bg-mist'}`}>
                      {t.cta} <ArrowRight size={14} aria-hidden="true" className="hidden sm:block" />
                    </Link>
                  </li>
                ))}
              </ul>
              {clear.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {clear.map((t) => (
                    <span key={t.title} className="px-2.5 py-1 rounded-full bg-pine/10 text-pine-dark text-xs font-bold">{t.title}: none</span>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-6 min-w-0">
            <Card title="Hosts going live" right={<Link to="/kyc" className="text-sm font-bold text-ink underline underline-offset-2 hover:no-underline">Verify</Link>}>
              {verified === null
                ? <p className="text-sm text-ink-soft">The verification queue could not be loaded.</p>
                : <StackBar label="Hosts" parts={[
                    { label: 'Verified', value: verified, tone: 'ok' },
                    { label: 'Your review', value: c.review_documents || 0, tone: 'neutral' },
                    { label: 'Documents missing', value: docsMissing, tone: 'warn' },
                    { label: 'Other steps', value: Math.max(0, (notLive || 0) - (c.review_documents || 0) - docsMissing), tone: 'neutral2' },
                  ]} />}
            </Card>

            <Card title="Booking outcomes" right={<Link to="/bookings/analytics" className="text-sm font-bold text-ink underline underline-offset-2 hover:no-underline">Analytics</Link>}>
              <StackBar label="Bookings" parts={[
                { label: 'Confirmed', value: d.book.confirmed, tone: 'ok' },
                { label: 'Accepted', value: d.book.accepted, tone: 'neutral' },
                { label: 'Waiting for host', value: d.book.waiting, tone: 'warn' },
                { label: 'Cancelled', value: d.book.cancelled, tone: 'bad' },
              ]} />
            </Card>

            <Card title="Quick Insights">
              <dl className="flex flex-col text-sm">
                {[
                  ['Business Conversion Rate', `${providerRate}%`],
                  ['Bookings per Active Service', perService],
                  ['Paid Bookings Rate', `${paymentRate}%`],
                  ['Active aangan passes', stats?.active_passes ?? 0, 'stat-active-passes'],
                  ['Travellers who set up their profile', stats?.traveller_profiles ?? 0],
                  ['Comments on host posts', stats?.post_comments ?? 0],
                ].map(([label, value, tid]) => (
                  <div key={String(label)} className="flex justify-between items-center gap-3 py-2.5 border-b border-[var(--line)] last:border-b-0">
                    <dt className="text-ink-soft">{label}</dt>
                    <dd className="font-bold text-ink tabular-nums" data-testid={tid as string | undefined}>{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>

        <MapAndSegments />
      </Page>
    </DataGate>
  );
}
