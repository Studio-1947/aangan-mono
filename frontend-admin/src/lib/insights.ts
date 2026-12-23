/**
 * Small, pure helpers the new console sections share. Everything here works on the rows the admin
 * API already returns (users, listings, bookings, payments), so no figure on screen is invented.
 */

/** Paise as rupees, with paise only when there are some. */
export const inr = (paise: number) => {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/** Money the platform still holds: paid and not refunded (a refund can land while status stays `paid`). */
export const isCollected = (p: any) => p.status === 'paid' && !p.refundedAt;
/** A checkout the traveller finished, even if it was refunded later. */
export const isCheckoutDone = (p: any) => p.status === 'paid' || p.status === 'refunded' || !!p.refundedAt;
export const sumAmount = (rows: any[]) => rows.reduce((s, p) => s + (Number(p.amount) || 0), 0);

export const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);

/** Local calendar day, YYYY-MM-DD, of an ISO time (or a bare date). */
export function dayKey(iso?: string | null): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export const shortDay = (key: string) =>
  new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export const isHostUser = (u: any) => u.role === 'provider';
export const isTraveller = (u: any) => u.role !== 'provider' && u.role !== 'admin';
export const passActive = (u: any) => !!u.supportExpiresAt && Date.parse(u.supportExpiresAt) > Date.now();
export const hasProfile = (u: any) => !!u.travellerType;

/** Whole days between two YYYY-MM-DD dates (b minus a). */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00`) - Date.parse(`${a}T00:00:00`)) / 86_400_000);
}

/** Counts per day, oldest first, for the days that have any. */
export function countByDay<T>(rows: T[], when: (r: T) => string | null | undefined) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = dayKey(when(r));
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export type BookingState = 'waiting' | 'accepted' | 'confirmed' | 'cancelled' | 'other';

/** The same buckets the Bookings list filters by. */
export function bookingState(bk: any): BookingState {
  if (bk.awaitingHost) return 'waiting';
  if (bk.status === 'confirmed') return 'confirmed';
  if (bk.status === 'accepted') return 'accepted';
  if (bk.status === 'cancelled') return 'cancelled';
  return 'other';
}

export const LISTING_TYPE_LABEL: Record<string, string> = {
  homestay: 'Homestays', driver: 'Drivers', guide: 'Guides', cafe: 'Cafes', shop: 'Shops',
  spot: 'Tourist spots', event: 'Events', nature: 'Nature',
};

/** The town part of a place ("Mirik, West Bengal" is Mirik). */
export const townOf = (loc?: string | null) => (loc || '').split(',')[0].trim();
/** Towns with how many rows sit in each, most first: the options of a Location filter. */
export function townOptions(locs: (string | null | undefined)[]) {
  const m = new Map<string, number>();
  for (const l of locs) { const t = townOf(l); if (t) m.set(t, (m.get(t) || 0) + 1); }
  return [{ value: 'all', label: 'Any location' }, ...[...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, n]) => ({ value: t, label: `${t} (${n})` }))];
}

export const typeLabel = (t?: string | null) => (t ? LISTING_TYPE_LABEL[t] || t : 'Unknown');

/** Every day from `from` to `to` (YYYY-MM-DD, both included), oldest first. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to && out.length < 1000; k = dayKey(new Date(Date.parse(`${k}T12:00:00`) + 86_400_000).toISOString())!) out.push(k);
  return out;
}
