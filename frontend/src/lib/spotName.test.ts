import { describe, expect, it, vi } from 'vitest';
import api from '@/lib/api';
import { nameOfSpot, townOfSpot } from './spotName';

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(api.get);

describe('naming My location', () => {
  it('gives the place name, asking with a rounded position', async () => {
    get.mockResolvedValueOnce({ data: { name: 'Gorabazar, Baranagar' } });
    expect(await nameOfSpot({ lat: 22.644361, lng: 88.377912 })).toBe('Gorabazar, Baranagar');
    expect(get.mock.calls[0][1]?.params).toEqual({ lat: 22.644, lon: 88.378 });
  });

  it('is empty when the lookup fails or has no name', async () => {
    get.mockRejectedValueOnce(new Error('502'));
    expect(await nameOfSpot({ lat: 1, lng: 1 })).toBe('');
    get.mockResolvedValueOnce({ data: {} });
    expect(await nameOfSpot({ lat: 1, lng: 1 })).toBe('');
  });

  it('picks the town out of the name', () => {
    expect(townOfSpot('Gorabazar, Baranagar')).toBe('Baranagar');
    expect(townOfSpot('Ghum')).toBe('Ghum');
    expect(townOfSpot('')).toBe('');
  });
});
