import { useMemo, useState } from 'react';
import { FilterBar, ListSearch, SelectFilter, RANGE_OPTIONS, inRange, matches, type Range } from '@/components/Filters';
import { useAdminData } from '@/context/AdminDataContext';
import PaymentsTab from '@/components/admin/PaymentsTab';
import StatCard from '@/components/admin/StatCard';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate } from '@/components/layout/Page';
import { inr, isCheckoutDone, isCollected, pct, sumAmount } from '@/lib/insights';

const FLOW: Record<string, string> = {
  platform_support: 'aangan pass', booking_commission: 'Booking fee', provider_registration: 'Host plan (older app)',
  provider_renewal: 'Host plan renewal (older app)', listing_plan: 'Listing membership', listing_renewal: 'Listing renewal', donation: 'Donation',
};

/** Money in, what is owed back, and every order with its refund button. */
export default function Payments() {
  const { payments: all, reload } = useAdminData();
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [flow, setFlow] = useState('all');
  const [status, setStatus] = useState('all');
  const [range, setRange] = useState<Range>('all');
  const flows = useMemo(() => [...new Set(all.map((p) => p.flow).filter(Boolean))].sort(), [all]);
  const statuses = useMemo(() => [...new Set(all.map((p) => p.status).filter(Boolean))].sort(), [all]);
  const payments = all.filter((p) => matches(q, p.orderId, p.referenceId, p.paymentId, p.billing?.gstin, p.billing?.legal_name)
    && (flow === 'all' || p.flow === flow) && (status === 'all' || p.status === status) && inRange(p.createdAt, range));
  const active = !!q || flow !== 'all' || status !== 'all' || range !== 'all';
  const t = useMemo(() => {
    const done = payments.filter(isCheckoutDone);
    const refunded = payments.filter((p) => p.status === 'refunded' || p.refundedAt);
    return {
      paid: done.length,
      collected: sumAmount(payments.filter(isCollected)),
      unpaid: payments.filter((p) => p.status === 'created').length,
      refunded: refunded.length,
    };
  }, [payments]);

  return (
    <DataGate>
      <Page testId="payments-page">
        <PageHeader eyebrow="Operate" title="Payments" subtitle="Memberships, passes and refunds. Money for stays and rides moves directly between host and traveller." actions={<RefreshButton />} />
        <ActionMessage />
        <FilterBar count={payments.length} total={all.length} noun="orders" active={active}
          onClear={() => { setQ(''); setFlow('all'); setStatus('all'); setRange('all'); }}>
          <SelectFilter label="Product" value={flow} onChange={setFlow}
            options={[{ value: 'all', label: 'All products' }, ...flows.map((f) => ({ value: f, label: FLOW[f] || f }))]} />
          <SelectFilter label="Status" value={status} onChange={setStatus}
            options={[{ value: 'all', label: 'Any status' }, ...statuses.map((s) => ({ value: s, label: s === 'created' ? 'Not paid' : s }))]} />
          <SelectFilter label="Created" value={range} onChange={setRange} options={RANGE_OPTIONS} />
        </FilterBar>
        <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">
          <StatCard label="Collected" value={inr(t.collected)} note={`Paid and not refunded, GST included`} />
          <StatCard label="Checkouts finished" value={`${pct(t.paid, payments.length)}%`} note={`${t.paid} of ${payments.length} started`} />
          <StatCard label="Left unpaid" value={t.unpaid} note="Checkout opened, never paid" tone={t.unpaid ? 'warn' : 'neutral'} />
          <StatCard label="Refunded" value={t.refunded} note={t.refunded ? 'Money returned' : 'None so far'} />
        </div>
        <PaymentsTab payments={payments} onRefunded={() => reload({ background: true })}
          search={<ListSearch value={q} onChange={setQ} placeholder="Search order ID, reference, GSTIN" />} />
      </Page>
    </DataGate>
  );
}
