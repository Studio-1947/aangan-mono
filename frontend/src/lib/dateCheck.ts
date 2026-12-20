/** One stretch of nights the server says is not free (GET /listings/:id/availability). */
export type TakenRange = { check_in: string; check_out: string; state: 'booked' | 'hold'; room_name?: string | null; mine?: boolean };

/** Whether the chosen nights can be asked for: free, held by this traveller's own request, or someone else's. */
export type DateState = 'free' | 'mine' | 'taken';

/**
 * Reads the server's answer for the chosen nights (and room). Every range it returns overlaps them.
 * Someone else's booking wins over the traveller's own: those nights cannot be had either way.
 * The app has the same function in src/lib/dateCheck.ts.
 */
export function dateState(ranges: readonly TakenRange[]): DateState {
  if (!ranges.length) return 'free';
  return ranges.every((r) => r.mine) ? 'mine' : 'taken';
}

/** Two real dates in order: the only case worth asking the server about. */
export const canCheckDates = (from?: string | null, to?: string | null): boolean => !!from && !!to && to > from;
