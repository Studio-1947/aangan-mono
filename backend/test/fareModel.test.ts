import { describe, expect, it } from 'vitest';
import { hillHours, modelFares } from '../src/lib/fareModel';
import { roadBetween } from '../src/lib/osrm';

// A spread of checked routes from routes/routeEstimator.ts: [km, sedan, suv].
const CHECKED: Array<[number, number, number]> = [
  [7, 400, 700],     // Darjeeling–Ghum
  [14, 700, 1100],   // Bagdogra–Siliguri
  [31, 1800, 3000],  // Darjeeling–Kurseong
  [53, 2400, 3800],  // Bagdogra–Mirik
  [68, 2800, 4200],  // Bagdogra–Darjeeling
  [88, 3200, 4600],  // Kalimpong–Mirik
];

describe('modelFares', () => {
  it('stays within 25% of the checked routes it was fitted to', () => {
    for (const [km, sedan, suv] of CHECKED) {
      const f = modelFares(km);
      expect(Math.abs(f.hatchbackFare - sedan) / sedan).toBeLessThan(0.25);
      expect(Math.abs(f.suvFare - suv) / suv).toBeLessThan(0.25);
    }
  });

  it('quotes in ₹50 steps, SUV above sedan, never under the shortest-trip fare', () => {
    for (const km of [0.5, 3, 12, 40, 150]) {
      const f = modelFares(km);
      expect(f.hatchbackFare % 50).toBe(0);
      expect(f.suvFare).toBeGreaterThan(f.hatchbackFare);
      expect(f.maxFare).toBeGreaterThanOrEqual(f.suvFare);
      expect(f.hatchbackFare).toBeGreaterThanOrEqual(400);
    }
  });
});

describe('hillHours', () => {
  it('never runs faster than the hills allow, but keeps a slower routed time', () => {
    expect(hillHours(50, 1)).toBe(2);      // routed at 50 km/h → held to 25 km/h
    expect(hillHours(50, 3)).toBe(3);      // routed slower than the floor → kept
    expect(hillHours(50, null)).toBe(2);
  });
});

describe('roadBetween', () => {
  it('answers null without OSRM_URL, so callers fall back to the straight line', async () => {
    const saved = process.env.OSRM_URL;
    delete process.env.OSRM_URL;
    expect(await roadBetween({ lat: 26.68, lng: 88.33 }, { lat: 27.04, lng: 88.26 })).toBeNull();
    if (saved !== undefined) process.env.OSRM_URL = saved;
  });
});
