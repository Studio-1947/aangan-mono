import { describe, expect, it } from 'vitest';
import { orderPicks, showsVerified } from './verified';

const l = (title: string, location: string, aangan_verified = false) => ({ title, location, type: 'homestay', aangan_verified });
type L = ReturnType<typeof l>;
const onRoute = (x: { location: string }) => x.location === 'Kurseong';
const titles = (xs: { title: string }[]) => xs.map((x) => x.title);

describe('orderPicks', () => {
  const items = [l('Delta', 'Mirik', true), l('Beta', 'Kurseong'), l('Charlie', 'Kurseong', true), l('Alpha', 'Mirik')];

  it('puts the route first, then verified, then the name', () => {
    expect(titles(orderPicks<L>(items, onRoute, false))).toEqual(['Charlie', 'Beta', 'Delta', 'Alpha']);
  });

  it('keeps the best match first inside each group while searching', () => {
    expect(titles(orderPicks<L>(items, onRoute, true))).toEqual(['Beta', 'Charlie', 'Delta', 'Alpha']);
  });

  it('leaves the list it was given alone', () => {
    const before = titles(items);
    orderPicks<L>(items, onRoute, false);
    expect(titles(items)).toEqual(before);
  });
});

describe('showsVerified', () => {
  it('trusts the server, and falls back to the type rule', () => {
    expect(showsVerified({ type: 'homestay', aangan_verified: false, provider_verified: true })).toBe(false);
    expect(showsVerified({ type: 'cafe', provider_verified: true })).toBe(false);
    expect(showsVerified({ type: 'guide', provider_verified: true })).toBe(true);
  });
});
