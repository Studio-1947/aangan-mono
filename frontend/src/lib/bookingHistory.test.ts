import { describe, it, expect } from 'vitest';
import { byMonth, hostBuckets, latestFirst, monthLabel, nearestFirst, rowDates, rowsToShow, tripDay } from './bookingHistory';

const ids = (list: any[]) => list.map((b) => b.id);

describe('booking history (app src/lib/bookingHistory.ts)', () => {
  it('puts each host booking under one tile, and a guest asking to cancel under waiting', () => {
    const t = hostBuckets([
      { id: 'ask', status: 'pending_payment', awaiting_host: true },
      { id: 'pay', status: 'pending_payment', awaiting_host: false },
      { id: 'acc', status: 'accepted' },
      { id: 'conf', status: 'confirmed' },
      { id: 'cx-ask', status: 'confirmed', cancel_request: { reason: 'other' } },
      { id: 'done', status: 'confirmed', completed: true, cancel_request: { reason: 'other' } },
      { id: 'cx', status: 'cancelled' },
    ]);
    expect(ids(t.waiting)).toEqual(['ask', 'cx-ask']);
    expect(ids(t.upcoming)).toEqual(['pay', 'acc', 'conf']);
    expect(ids(t.completed)).toEqual(['done']);
    expect(ids(t.cancelled)).toEqual(['cx']);
  });

  it('files a booking under its trip day, else the day it was made in India', () => {
    expect(tripDay({ check_in: '2026-12-30T00:00:00.000Z', created_at: '2026-11-01T10:00:00Z' })).toBe('2026-12-30');
    expect(tripDay({ check_in: null, created_at: '2026-11-30T20:00:00Z' })).toBe('2026-12-01');
  });

  it('sorts live bookings nearest first and past ones latest first, cut into months', () => {
    const list = [{ id: 'a', check_in: '2026-11-30' }, { id: 'b', check_in: '2027-01-02' }, { id: 'c', check_in: '2026-11-02' }];
    expect(ids(nearestFirst(list))).toEqual(['c', 'a', 'b']);
    expect(byMonth(latestFirst(list)).map(([m, l]) => [m, ids(l)])).toEqual([['2027-01', ['b']], ['2026-11', ['a', 'c']]]);
    expect(monthLabel('2026-11')).toBe('November 2026');
  });

  it('leaves the year of a row to its month heading', () => {
    expect(rowDates('27 - 28 Dec 2026')).toBe('27 - 28 Dec');
    expect(rowDates('')).toBe('');
  });

  it('shows 20 rows, and as many steps as it takes to reach an opened booking', () => {
    expect(rowsToShow(20, -1)).toBe(20);
    expect(rowsToShow(20, 20)).toBe(40);
    expect(rowsToShow(60, 20)).toBe(60);
  });
});
