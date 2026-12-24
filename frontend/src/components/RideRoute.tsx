import { useTranslation } from 'react-i18next';
import { Box } from '@/components/ag';
import { Icon } from '@/components/ag/Icon';
import { niceTime } from '@/lib/tripTime';

type Ride = { pickup_time?: string | null; pickup_place?: string | null; drop_place?: string | null; days?: number | string | null };

/** Whether a booking names a place, so its ride can be drawn as From / To. */
export const hasRoute = (b: Ride) => !!(b.pickup_place || b.drop_place);

/** A ride's pickup time and days ("Pickup 9:00 am · 4 days"); '' when it has neither. */
export function useRideFacts(b: Ride) {
  const { t, i18n } = useTranslation();
  return [
    b.pickup_time ? t('trips.pickup_at', 'Pickup {{time}}', { time: niceTime(b.pickup_time, i18n.language) }) : null,
    Number(b.days) ? (Number(b.days) === 1 ? t('listing.db_day1', '1 day') : t('listing.db_ndays_n', '{{n}} days', { n: b.days })) : null,
  ].filter(Boolean).join(' · ');
}

/**
 * A booked ride as From / To, then its pickup time and days (the app's RideRoute). Used by the host's
 * booking card and the traveller's trip card, for a ride that names at least one place (the other reads "…").
 */
export default function RideRoute({ b, testId }: { b: Ride; testId?: string }) {
  const { t } = useTranslation();
  const facts = useRideFacts(b);
  return (
    <Box tone="blush" flat data-testid={testId}>
      <dl className="ag-ride">
        <div>
          <i className="start" aria-hidden="true" />
          <dt>{t('widget.from')}</dt>
          <dd>{b.pickup_place || '…'}</dd>
        </div>
        <div>
          <Icon name="pin" />
          <dt>{t('widget.to')}</dt>
          <dd>{b.drop_place || '…'}</dd>
        </div>
      </dl>
      {facts && <p className="ag-ride-facts">{facts}</p>}
    </Box>
  );
}
