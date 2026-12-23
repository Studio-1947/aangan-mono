import { describe, expect, it } from 'vitest';
import { canCheckDates, dateState, type TakenRange } from './dateCheck';

const r = (mine?: boolean): TakenRange => ({ check_in: '2027-01-10', check_out: '2027-01-12', state: 'booked', ...(mine ? { mine } : {}) });

describe('dateState', () => {
  it('is free when nothing overlaps', () => expect(dateState([])).toBe('free'));
  it('is taken when someone else has the nights', () => expect(dateState([r()])).toBe('taken'));
  it("is the traveller's own when only their request holds them", () => expect(dateState([r(true)])).toBe('mine'));
  it('tells one booked room from a full house', () => {
    expect(dateState([{ ...r(), room_name: 'Blue' }])).toBe('room');
    expect(dateState([{ ...r(), room_name: 'Blue' }, r()])).toBe('taken');
  });
  it('is taken when both do', () => expect(dateState([r(true), r()])).toBe('taken'));
});

describe('canCheckDates', () => {
  it('needs two dates in order', () => {
    expect(canCheckDates('2027-01-10', '2027-01-12')).toBe(true);
    expect(canCheckDates('2027-01-12', '2027-01-10')).toBe(false);
    expect(canCheckDates('2027-01-10', '2027-01-10')).toBe(false);
    expect(canCheckDates('', '2027-01-10')).toBe(false);
  });
});
