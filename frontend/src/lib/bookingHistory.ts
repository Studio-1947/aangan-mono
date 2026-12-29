import type { TripFilter } from '@/components/TripStats';

/**
 * How the two booking pages (My trip, and the host's Bookings) stay short with a long history, the
 * same as the app's src/lib/bookingHistory.ts: what is still live is a full card, nearest trip
 * first; what is over is one small row, by month, a few at a time.
 */

/** History rows shown at first, and added by each Load more. */
export const HISTORY_STEP = 20;

/** The day a booking is filed under: the trip's first day, else the day it was made (India's date). */
export const tripDay = (b: any): string =>
  b.check_in ? String(b.check_in).slice(0, 10) : new Date(b.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const nearestFirst = (list: any[]) => [...list].sort((a, b) => tripDay(a).localeCompare(tripDay(b)));
export const latestFirst = (list: any[]) => [...list].sort((a, b) => tripDay(b).localeCompare(tripDay(a)));

/**
 * The host's four tiles: waiting for the host's answer (a request, or a guest asking to cancel),
 * live but with nothing to answer, finished, and cancelled or declined.
 */
export function hostBuckets(bookings: any[]): Record<TripFilter, any[]> {
  const out: Record<TripFilter, any[]> = { all: bookings, upcoming: [], waiting: [], completed: [], cancelled: [] };
  for (const b of bookings) {
    if (b.status === 'cancelled') out.cancelled.push(b);
    else if (b.completed) out.completed.push(b);
    else if (b.awaiting_host || b.cancel_request) out.waiting.push(b);
    else out.upcoming.push(b);
  }
  return out;
}

/** How many rows to show: whole steps, always enough to reach the booking a notification opened. */
export function rowsToShow(asked: number, focusIndex: number): number {
  return Math.max(asked, Math.ceil((focusIndex + 1) / HISTORY_STEP) * HISTORY_STEP);
}

/** A sorted list cut into months: [["2026-12", [...]], ["2026-11", [...]]]. */
export function byMonth(sorted: any[]): [month: string, items: any[]][] {
  const out: [string, any[]][] = [];
  for (const b of sorted) {
    const month = tripDay(b).slice(0, 7);
    const last = out[out.length - 1];
    if (last && last[0] === month) last[1].push(b);
    else out.push([month, [b]]);
  }
  return out;
}

/** A row's dates without the year, which its month heading already says: "27 - 28 Dec". */
export const rowDates = (dates: string) => dates.replace(/\s\d{4}$/, '');

/** "2026-12" as "December 2026", in the reader's language. */
export function monthLabel(month: string, locale = 'en'): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}
