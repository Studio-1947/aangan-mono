import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ag';
import { Icon, type IconName } from '@/components/ag/Icon';

export type TripFilter = 'all' | 'upcoming' | 'waiting' | 'completed' | 'cancelled';

const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0));

/** Same rule as the server (lib/travellerDashboard.ts isCompleted): a confirmed booking is completed
 *  once its last day (check-out, else check-in) has gone by, or when it has no date. */
const isCompleted = (b: any, now = startOfToday()) => {
  if (b.status !== 'confirmed') return false;
  const end = b.check_out || b.check_in;
  return !end || new Date(end) < now;
};

/** The same buckets on the account page and in My Trips. Everything not cancelled and not finished
 *  is still ahead, so upcoming + completed + cancelled add up to all. */
export function tripBuckets(bookings: any[]) {
  const now = startOfToday();
  const completed = bookings.filter((b) => isCompleted(b, now));
  const cancelled = bookings.filter((b) => b.status === 'cancelled');
  const upcoming = bookings.filter((b) => b.status !== 'cancelled' && !isCompleted(b, now));
  return { all: bookings, upcoming, completed, cancelled };
}

/** The four My trip tiles (prototype .tdash): booked and ahead, waiting for the host or for you,
 *  finished, and cancelled or declined. */
export function tileBuckets(bookings: any[]): Record<TripFilter, any[]> {
  const b = tripBuckets(bookings);
  return {
    all: bookings,
    upcoming: b.upcoming.filter((x) => x.status === 'confirmed'),
    waiting: b.upcoming.filter((x) => x.status !== 'confirmed'),
    completed: b.completed,
    cancelled: b.cancelled,
  };
}

const TILES: { key: Exclude<TripFilter, 'all'>; icon: IconName; label: [string, string] }[] = [
  { key: 'upcoming', icon: 't_trip', label: ['trips.upcoming', 'Upcoming'] },
  { key: 'waiting', icon: 'bell', label: ['ui.trips.waiting', 'Waiting'] },
  { key: 'completed', icon: 'check', label: ['trips.completed', 'Completed'] },
  { key: 'cancelled', icon: 'close', label: ['booking.status.cancelled', 'Cancelled'] },
];

export const tileLabel = (key: TripFilter): [string, string] =>
  TILES.find((x) => x.key === key)?.label || ['ui.trips.all', 'Everything'];

/** Four tiles with counts (prototype My trip); tapping one shows only those trips, again shows all.
 *  The host's Bookings uses it too, with its own counts and what waits for the host first. */
export default function TripStats({ buckets, filter, onFilter, waitingFirst, label, testId = 'trip-stat' }: {
  buckets: Record<TripFilter, any[]>;
  filter: TripFilter;
  onFilter: (f: TripFilter) => void;
  waitingFirst?: boolean;
  label?: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const tiles = waitingFirst ? [...TILES].sort((a, b) => Number(b.key === 'waiting') - Number(a.key === 'waiting')) : TILES;
  return (
    <div className="ag-account-tdash" role="group" aria-label={label ?? t('ui.trips.filter', 'Show trips')} data-testid={`${testId}s`}>
      {tiles.map(({ key, icon, label }) => (
        <button key={key} type="button" className="ag-account-tdtile" aria-pressed={filter === key}
          onClick={() => onFilter(filter === key ? 'all' : key)} data-testid={`${testId}-${key}`}>
          <Icon name={icon} />
          <span className="go" aria-hidden="true"><Icon name="arrowne" /></span>
          <b>{String(buckets[key].length).padStart(2, '0')}</b>
          <span>{t(label[0], label[1])}</span>
        </button>
      ))}
    </div>
  );
}

/** "Completed · Everything" under the tiles while one is picked: the way back to every booking. */
export function TileFilterLine({ filter, onAll }: { filter: TripFilter; onAll: () => void }) {
  const { t } = useTranslation();
  if (filter === 'all') return null;
  return (
    <p className="ag-small">
      {t(tileLabel(filter)[0], tileLabel(filter)[1])} ·{' '}
      <Button variant="text" className="!inline-flex !p-0 align-baseline" onClick={onAll}>{t('ui.trips.all', 'Everything')}</Button>
    </p>
  );
}
