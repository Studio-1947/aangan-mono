import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import { canCheckDates, dateState, type DateState } from '@/lib/dateCheck';

/** Book now waits this long for the answer, then goes ahead: the server checks again on every request. */
const WAIT_MS = 4000;

/**
 * Whether the chosen nights on a homestay (and the chosen room, when it has rooms) are still free.
 *
 * A check that fails counts as free. A poor connection must not tell a guest their nights are gone,
 * and POST /bookings still refuses a real clash, so this only says it sooner.
 */
export function useDateCheck(listingId: string | undefined, from: string, to: string, room: string | undefined, enabled: boolean) {
  const [state, setState] = useState<DateState>('free');

  const ask = useCallback(async (signal?: AbortSignal): Promise<DateState> => {
    if (!enabled || !listingId || !canCheckDates(from, to)) return 'free';
    const { data } = await api.get(`/listings/${listingId}/availability`, {
      params: { from, to, ...(room ? { room } : {}) }, signal, timeout: WAIT_MS,
    });
    return dateState(data?.ranges || []);
  }, [enabled, listingId, from, to, room]);

  useEffect(() => {
    setState('free');
    const stop = new AbortController();
    ask(stop.signal).then((s) => { if (!stop.signal.aborted) setState(s); }).catch(() => { /* counts as free */ });
    return () => stop.abort();
  }, [ask]);

  /** Asks again and returns the fresh answer, for the moment of booking. */
  const recheck = useCallback(async (): Promise<DateState> => {
    const s = await ask().catch(() => 'free' as const);
    setState(s);
    return s;
  }, [ask]);

  return { state, recheck };
}
