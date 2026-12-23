/** One stretch of nights the server says is not free (GET /listings/:id/availability). */
export type TakenRange = { check_in: string; check_out: string; state: 'booked' | 'hold'; room_name?: string | null; mine?: boolean };

/**
 * Whether the chosen nights can be asked for: free; held by this traveller's own request; or someone
 * else's, who has the chosen room ('room': another may do) or the whole house ('taken').
 */
export type DateState = 'free' | 'mine' | 'room' | 'taken';

/**
 * Reads the server's answer for the chosen nights (and room). Every range it returns overlaps them.
 * Someone else's booking wins over the traveller's own: those nights cannot be had either way.
 * The app has the same function in src/lib/dateCheck.ts.
 */
export function dateState(ranges: readonly TakenRange[]): DateState {
  if (!ranges.length) return 'free';
  const others = ranges.filter((r) => !r.mine);
  if (!others.length) return 'mine';
  return others.every((r) => r.room_name) ? 'room' : 'taken';
}

/** Two real dates in order: the only case worth asking the server about. */
export const canCheckDates = (from?: string | null, to?: string | null): boolean => !!from && !!to && to > from;
