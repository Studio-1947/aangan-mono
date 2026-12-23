import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FilterBar, ListSearch, SelectFilter, RANGE_OPTIONS, inRange, matches, type Range } from '@/components/Filters';
import { useAdminData } from '@/context/AdminDataContext';
import UsersTab from '@/components/admin/UsersTab';
import HostsTable from '@/components/admin/HostsTable';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate, Card } from '@/components/layout/Page';
import { Donut, type Slice } from '@/components/charts';
import { dayKey, hasProfile, isHostUser, isTraveller, passActive, typeLabel, townOf } from '@/lib/insights';
import CountUp from '@/components/CountUp';

type Tone = 'neutral' | 'ok' | 'warn' | 'bad';
const BAR: Record<Tone, string> = { neutral: 'bg-chart-1', ok: 'bg-pine', warn: 'bg-gold', bad: 'bg-flag' };

function Segment({ title, n, of, note, tone = 'neutral', to, action }: {
  title: string; n: number; of: number; note: string; tone?: Tone; to?: string; action?: string;
}) {
  const w = of > 0 ? Math.max(2, Math.round((n / of) * 100)) : 0;
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-mist/40 p-4 flex flex-col gap-2.5 min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-ink">{title}</div>
        <div className="font-display font-bold text-2xl text-ink tabular-nums"><CountUp value={n} /></div>
      </div>
      <div className="h-1.5 rounded-full bg-mist" aria-hidden="true"><div className={`grow-x h-1.5 rounded-full ${BAR[tone]}`} style={{ width: `${w}%` }} /></div>
      <div className="text-xs text-ink-soft leading-relaxed">{note}</div>
      {to && action && (
        <Link to={to} className="mt-auto inline-flex items-center justify-center min-h-[40px] rounded-xl border border-[var(--line)] bg-surface text-sm font-bold text-ink hover:bg-mist">
          {action}
        </Link>
      )}
    </div>
  );
}

const headSelect = 'h-9 rounded-lg border border-[var(--line)] bg-surface pl-3 text-sm text-ink outline-none focus:border-ink';

/** Travellers and hosts: who they are in groups first, then the full lists. */
export default function People({ mode = 'travellers' }: { mode?: 'travellers' | 'hosts' }) {
  const { users, listings, hostsWaiting, deleteUser, toggleProviderStatus, reload } = useAdminData();

  const travellers = users.filter(isTraveller);
  const hosts = users.filter(isHostUser);
  const latestDay = travellers.map((u) => dayKey(u.createdAt)).filter(Boolean).sort().at(-1) || null;
  const newest = latestDay ? travellers.filter((u) => dayKey(u.createdAt) === latestDay).length : 0;
  const withPass = travellers.filter(passActive).length;
  const withProfile = travellers.filter(hasProfile).length;
  const withPincode = travellers.filter((u) => !!u.pincode).length;

  // Filters for the lists below; the group cards above always count everyone.
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [joined, setJoined] = useState<Range>('all');
  const [pass, setPass] = useState<'all' | 'active' | 'none'>('all');
  const [hostStatus, setHostStatus] = useState('all');
  // Location: the town part of each host's listings ("Mirik, West Bengal" counts as Mirik).
  const [area, setArea] = useState('all');
  const areasOf = (u: any) => new Set(listings.filter((l) => l.providerId === u.providerId).map((l) => townOf(l.location)).filter(Boolean));
  const areaCounts = new Map<string, number>();
  for (const u of hosts) for (const a of areasOf(u)) areaCounts.set(a, (areaCounts.get(a) || 0) + 1);
  const areas = [...areaCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const statuses = [...new Set(hosts.map((u) => u.providerStatus || 'none'))].sort();
  const bizText = (u: any) => listings.filter((l) => l.providerId === u.providerId).map((l) => `${l.title} ${l.location} ${l.type}`).join(' ');
  const shown = users.filter((u) =>
    (mode === 'travellers' ? isTraveller(u) : isHostUser(u))
    && matches(q, u.name, u.phone, u.businessName, u.email, u.pincode, mode === 'hosts' ? bizText(u) : '')
    && inRange(u.createdAt, joined)
    && (pass === 'all' || (pass === 'active' ? passActive(u) : !passActive(u)))
    // Picking a host status narrows the list to hosts with that status.
    && (hostStatus === 'all' || (isHostUser(u) && (u.providerStatus || 'none') === hostStatus))
    && (mode !== 'hosts' || area === 'all' || areasOf(u).has(area)));
  const active = !!q || joined !== 'all' || pass !== 'all' || hostStatus !== 'all';

  // Hosts by where they stand: live, still going live, or suspended.
  const statusSlices: Slice[] = [
    { label: 'Live', value: hosts.filter((u) => u.providerStatus === 'active').length, color: 'ok' },
    { label: 'Not live yet', value: hosts.filter((u) => !u.providerStatus || u.providerStatus === 'pending').length, color: 'warn' },
    { label: 'Suspended', value: hosts.filter((u) => u.providerStatus === 'suspended').length, color: 'bad' },
  ];
  const otherStatus = hosts.length - statusSlices.reduce((s, x) => s + x.value, 0);
  if (otherStatus > 0) statusSlices.push({ label: 'Other', value: otherStatus, color: 'neutral2' });

  // Kinds of business: every business listed, counted by its kind (42 homestays, 43 cafes ...).
  const ORDER = ['homestay', 'driver', 'guide', 'cafe', 'shop'];
  const kinds = new Map<string, any[]>();
  for (const l of listings) kinds.set(l.type || 'other', [...(kinds.get(l.type || 'other') || []), l]);
  const kindSlices: Slice[] = [...kinds.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, rows]) => ({
    label: typeLabel(k),
    value: rows.length,
    color: ((ORDER.indexOf(k) >= 0 ? ORDER.indexOf(k) : 5) + 1) as Slice['color'],
    hint: `${new Set(rows.map((l) => l.providerId)).size} hosts`,
  }));
  const businesses = listings.length;
  const top = kindSlices[0];
  const topShare = top && businesses ? Math.round((top.value / businesses) * 100) : 0;
  const missingKinds = ORDER.filter((k) => !kinds.has(k)).map((k) => typeLabel(k).toLowerCase());
  const noListing = hosts.filter((u) => !listings.some((l) => l.providerId === u.providerId)).length;

  const c = hostsWaiting?.counts || {};
  const docsMissing = (c.upload_documents || 0) + (c.fix_rejected || 0);

  return (
    <DataGate>
      <Page testId="people-page">
        <PageHeader
          eyebrow="Operate"
          title={mode === 'travellers' ? 'Travellers' : 'Hosts'}
          subtitle={mode === 'travellers'
            ? `${travellers.length} travellers · ${withPass} with an active pass`
            : `${hosts.length} business accounts · ${listings.length} businesses listed`}
          actions={<RefreshButton />}
        />
        <ActionMessage />

        {mode === 'travellers' && <Card title="Traveller groups" right={<span className="text-xs text-ink-soft">From sign-up date, pass and profile</span>}>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <Segment title={latestDay ? `Joined ${new Date(`${latestDay}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'Newest'}
              n={newest} of={travellers.length} note="The most recent day anyone signed up." to="/notifications" action="Send a welcome push" />
            <Segment title="Pass holders" n={withPass} of={travellers.length} tone="ok" note="Active aangan pass: they can request bookings." />
            <Segment title="No pass yet" n={travellers.length - withPass} of={travellers.length} tone="warn"
              note="Signed up but never bought the pass, or it lapsed." to="/notifications" action="Remind about the pass" />
            <Segment title="Profile not set up" n={travellers.length - withProfile} of={travellers.length} tone="warn"
              note={`${withProfile} set up a profile · ${withPincode} gave a pincode.`} />
          </div>
        </Card>}

        {mode === 'hosts' && <>
        <div className="grid gap-6 grid-cols-1 lg:grid-cols-2">
          <Card title="Hosts" right={<span className="text-xs text-ink-soft">{hosts.length} business accounts</span>}>
            <Donut label="Hosts by status" slices={statusSlices} center={hosts.length} centerLabel="hosts" />
          </Card>
          <Card title="Kinds of business" right={<span className="text-xs text-ink-soft">{kindSlices.length} kinds</span>}>
            <Donut label="Businesses by kind" slices={kindSlices} center={businesses} centerLabel="businesses" />
            <p className="text-xs text-ink-soft leading-relaxed">
              {top ? `${top.label} lead with ${topShare}% of all businesses.` : 'No businesses listed yet.'}
              {missingKinds.length > 0 && ` No ${missingKinds.join(' or ')} yet.`}
              {noListing > 0 && ` ${noListing} host${noListing === 1 ? ' has' : 's have'} not listed a business yet.`}
            </p>
          </Card>
        </div>

        <Card title="Host groups" right={<span className="text-xs text-ink-soft">{hostsWaiting ? `${hostsWaiting.hosts.length} hosts not live yet` : 'Verification queue not loaded'}</span>}>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <Segment title="Waiting on your review" n={c.review_documents || 0} of={hosts.length} note="Sent everything. Your turn." to="/kyc" action="Open review" />
            <Segment title="Documents missing" n={docsMissing} of={hosts.length} tone="warn" note="Have not uploaded, or must re-upload a rejected document." to="/kyc" action="See who to nudge" />
            <Segment title="Profile or location left" n={(c.finish_profile || 0) + (c.verify_location || 0)} of={hosts.length} tone="warn" note="Mandatory profile items or the location check are not done." />
            <Segment title="Plan not paid" n={c.pay_plan || 0} of={hosts.length} tone="bad" note="Started the plan checkout and did not finish." to="/payments" action="See payments" />
          </div>
        </Card>
        </>}

        {mode === 'travellers' && <FilterBar count={shown.length} total={(mode === 'travellers' ? travellers : hosts).length} noun={mode === 'travellers' ? 'travellers' : 'hosts'} active={active}
          onClear={() => { setQ(''); setJoined('all'); setPass('all'); setHostStatus('all'); }}>
          <SelectFilter label="Joined" value={joined} onChange={setJoined} options={RANGE_OPTIONS} />
          {mode === 'travellers' ? (
            <SelectFilter label="aangan pass" value={pass} onChange={setPass}
              options={[{ value: 'all', label: 'Any' }, { value: 'active', label: 'Active' }, { value: 'none', label: 'None or lapsed' }]} />
          ) : (
            <SelectFilter label="Host status" value={hostStatus} onChange={setHostStatus}
              options={[{ value: 'all', label: 'Any' }, ...statuses.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))]} />
          )}
        </FilterBar>}

        {mode === 'hosts'
          ? <HostsTable hosts={shown} total={hosts.length} search={<>
              <select aria-label="Joined" data-active={joined !== 'all'} value={joined} onChange={(e) => setJoined(e.target.value as Range)} className={headSelect}>
                {RANGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.value === 'all' ? 'Joined: any time' : `Joined: ${o.label.toLowerCase()}`}</option>)}
              </select>
              <select aria-label="Host status" data-active={hostStatus !== 'all'} value={hostStatus} onChange={(e) => setHostStatus(e.target.value)} className={headSelect}>
                <option value="all">Any status</option>
                {statuses.map((s) => <option key={s} value={s}>{s === 'active' ? 'Live' : s === 'pending' ? 'Not live yet' : s.replace(/_/g, ' ')}</option>)}
              </select>
              <select aria-label="Location" data-active={area !== 'all'} value={area} onChange={(e) => setArea(e.target.value)} className={headSelect} data-testid="hosts-location">
                <option value="all">Any location</option>
                {areas.map(([a, n]) => <option key={a} value={a}>{a} ({n})</option>)}
              </select>
              <ListSearch value={q} onChange={setQ} placeholder="Search host, owner, phone, business, area" />
              {(active || area !== 'all') && <button type="button" onClick={() => { setQ(''); setJoined('all'); setHostStatus('all'); setArea('all'); }} className="h-9 px-2.5 rounded-lg text-xs font-semibold text-ink-soft hover:text-ink hover:bg-mist">Clear</button>}
            </>} />
          : <UsersTab only="individuals" users={shown} search={<ListSearch value={q} onChange={setQ} placeholder="Search name, phone, PIN" />} onDeleteUser={deleteUser} onToggleProviderStatus={toggleProviderStatus} onCleaned={() => reload({ background: true })} />}
      </Page>
    </DataGate>
  );
}
