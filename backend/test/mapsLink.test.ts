import { describe, it, expect } from 'vitest';
import { extractCoordinates, followMapsLink, inListingRegion, inServiceRegion, isGoogleMapsUrl, placeNameIn, resolveMapsLink, MapsLinkError } from '../src/lib/mapsLink';
import { nameSearches } from '../src/lib/placeLookup';
import { decodePlusCode, plusCodeIn, recoverPlusCode } from '../src/lib/plusCode';

describe('extractCoordinates', () => {
  it('reads a bare "lat, lng"', () => {
    expect(extractCoordinates('27.0360, 88.2627')).toEqual({ latitude: 27.036, longitude: 88.2627 });
  });

  it('prefers the place pin (!3d!4d) over the viewport centre (@)', () => {
    const url = 'https://www.google.com/maps/place/Norbu/@27.1,88.1,17z/data=!3m1!4b1!4m6!3m5!8m2!3d27.036!4d88.2627';
    expect(extractCoordinates(url)).toEqual({ latitude: 27.036, longitude: 88.2627 });
  });

  it('falls back to the @ viewport when there is no place pin', () => {
    expect(extractCoordinates('https://www.google.com/maps/@27.05,88.26,15z')).toEqual({ latitude: 27.05, longitude: 88.26 });
  });

  it('reads q=, query= and ll= parameters', () => {
    expect(extractCoordinates('https://www.google.com/maps?q=27.04,88.25')).toEqual({ latitude: 27.04, longitude: 88.25 });
    expect(extractCoordinates('https://www.google.com/maps/search/?api=1&query=27.04%2C88.25')).toEqual({ latitude: 27.04, longitude: 88.25 });
    expect(extractCoordinates('https://maps.google.com/?ll=27.04,88.25')).toEqual({ latitude: 27.04, longitude: 88.25 });
  });

  it('rejects out-of-range values and the null island', () => {
    expect(extractCoordinates('120.5, 88.2')).toBeNull();
    expect(extractCoordinates('0, 0')).toBeNull();
    expect(extractCoordinates('hello')).toBeNull();
  });
});

describe('inServiceRegion', () => {
  it('accepts Darjeeling, Kalimpong and Siliguri; rejects Delhi', () => {
    expect(inServiceRegion({ latitude: 27.036, longitude: 88.2627 })).toBe(true);
    expect(inServiceRegion({ latitude: 27.06, longitude: 88.47 })).toBe(true);
    expect(inServiceRegion({ latitude: 26.72, longitude: 88.43 })).toBe(true);
    expect(inServiceRegion({ latitude: 28.61, longitude: 77.2 })).toBe(false);
  });
});

describe('inListingRegion', () => {
  it('accepts anywhere in India (Darjeeling, Delhi, Kanyakumari, Port Blair, Leh); rejects abroad', () => {
    expect(inListingRegion({ latitude: 27.036, longitude: 88.2627 })).toBe(true);
    expect(inListingRegion({ latitude: 28.61, longitude: 77.2 })).toBe(true);
    expect(inListingRegion({ latitude: 8.08, longitude: 77.55 })).toBe(true);
    expect(inListingRegion({ latitude: 11.62, longitude: 92.73 })).toBe(true);
    expect(inListingRegion({ latitude: 34.15, longitude: 77.58 })).toBe(true);
    expect(inListingRegion({ latitude: 51.5074, longitude: -0.1278 })).toBe(false);
    expect(inListingRegion({ latitude: 37.422, longitude: -122.084 })).toBe(false);
  });
});

describe('isGoogleMapsUrl', () => {
  it('allows Google Maps over https and nothing else', () => {
    expect(isGoogleMapsUrl(new URL('https://www.google.com/maps/place/x'))).toBe(true);
    expect(isGoogleMapsUrl(new URL('https://maps.app.goo.gl/abc123'))).toBe(true);
    expect(isGoogleMapsUrl(new URL('http://www.google.com/maps/place/x'))).toBe(false);
    expect(isGoogleMapsUrl(new URL('https://www.google.com/search?q=x'))).toBe(false);
    expect(isGoogleMapsUrl(new URL('https://evil.example/maps'))).toBe(false);
    expect(isGoogleMapsUrl(new URL('https://google.com.evil.example/maps'))).toBe(false);
  });

  it('accepts maps.google.com at its root path, where its own links live', () => {
    expect(isGoogleMapsUrl(new URL('https://maps.google.com/?q=27.036,88.2627'))).toBe(true);
    expect(isGoogleMapsUrl(new URL('https://maps.google.co.in/?ll=27.036,88.2627'))).toBe(true);
    // The main google domains are still Maps only under /maps.
    expect(isGoogleMapsUrl(new URL('https://www.google.com/?q=27.036,88.2627'))).toBe(false);
    expect(isGoogleMapsUrl(new URL('https://maps.google.com.evil.example/?q=1,2'))).toBe(false);
  });
});

describe('resolveMapsLink', () => {
  it('resolves a full link without any network call', async () => {
    const never = async () => { throw new Error('should not fetch'); };
    const r = await resolveMapsLink('https://www.google.com/maps/@27.05,88.26,15z', never as never);
    expect(r).toMatchObject({ latitude: 27.05, longitude: 88.26 });
  });

  it('follows a short link to the pin', async () => {
    const calls: string[] = [];
    const fake = async (url: string) => {
      calls.push(url);
      return new Response(null, {
        status: 302,
        headers: { location: 'https://www.google.com/maps/place/Norbu/@27.036,88.2627,17z' },
      });
    };
    const r = await resolveMapsLink('https://maps.app.goo.gl/AbC123', fake as never);
    expect(r).toMatchObject({ latitude: 27.036, longitude: 88.2627 });
    expect(calls).toEqual(['https://maps.app.goo.gl/AbC123']);
  });

  it('refuses to follow a redirect off Google Maps', async () => {
    const fake = async () =>
      new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data' } });
    await expect(resolveMapsLink('https://maps.app.goo.gl/x', fake as never)).rejects.toBeInstanceOf(MapsLinkError);
  });

  it('refuses non-Google links and links with no pin', async () => {
    await expect(resolveMapsLink('https://example.com/maps/@27,88,1z')).rejects.toThrow(/not a Google Maps link/);
    await expect(resolveMapsLink('not a url')).rejects.toThrow(/does not look like/);
    await expect(resolveMapsLink('https://www.google.com/maps/place/Somewhere')).rejects.toThrow(/only names your place/);
    await expect(resolveMapsLink('https://www.google.com/maps')).rejects.toThrow(/No pin found/);
  });
});

describe('Google Search share links (share.google)', () => {
  const SEARCH = 'https://www.google.com/search?hl=en-GB&kgmid=/g/11h227tgfp&q=Nawang+Homestay+2&shndl=30';
  // share.google -> google.com/share.google?q=<code> -> a Google Search for the place.
  const hops = async (url: string) => {
    if (url.startsWith('https://share.google/')) return new Response(null, { status: 302, headers: { location: 'https://www.google.com/share.google?q=k0Fz1vFP6bqfb3N31' } });
    if (url.includes('/share.google?')) return new Response(null, { status: 301, headers: { location: SEARCH } });
    throw new Error(`must not fetch ${url}`);
  };

  it('follows share.google to the place name', async () => {
    expect(await followMapsLink('https://share.google/k0Fz1vFP6bqfb3N31', hops as never)).toEqual({ placeName: 'Nawang Homestay 2' });
    expect(await followMapsLink(SEARCH, hops as never)).toEqual({ placeName: 'Nawang Homestay 2' });
  });

  it('confirms the place only through an exact lookup', async () => {
    const exact = async () => ({ pin: { latitude: 27.04, longitude: 88.26 }, exact: true });
    const rough = async () => ({ pin: { latitude: 27.04, longitude: 88.26 }, exact: false });
    expect(await resolveMapsLink('https://share.google/k0Fz1vFP6bqfb3N31', hops as never, exact)).toMatchObject({ latitude: 27.04, longitude: 88.26 });
    const err = await resolveMapsLink('https://share.google/k0Fz1vFP6bqfb3N31', hops as never, rough).catch((e) => e);
    expect(err).toBeInstanceOf(MapsLinkError);
    expect(err.code).toBe('name_only');
  });

  it('never fetches a redirect that leaves Google', async () => {
    const off = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } });
    expect(await followMapsLink('https://share.google/x', off as never)).toEqual({ placeName: null });
  });
});

describe('other Google Maps link shapes', () => {
  const never = (() => Promise.reject(new Error('must not fetch'))) as never;
  it.each([
    ['https://www.google.co.uk/maps/place/X/@27.036,88.2627,17z', 27.036, 88.2627],
    ['https://maps.google.co.in/maps?q=27.036,88.2627', 27.036, 88.2627],
    ['https://www.google.com/maps/dir//27.036,88.2627/@27.03,88.26,15z', 27.03, 88.26],
    ['https://www.google.com/maps/search/?api=1&query=27.036%2C88.2627', 27.036, 88.2627],
    ["https://www.google.com/maps/place/27%C2%B002'09.6%22N+88%C2%B015'45.7%22E", 27.036, 88.2627],
  ])('%s', async (link, lat, lng) => {
    const r = await resolveMapsLink(link, never);
    expect(r.latitude).toBeCloseTo(lat, 3);
    expect(r.longitude).toBeCloseTo(lng, 3);
  });
});

describe('iPhone Google Maps share links (a place name, no pin)', () => {
  const IOS = 'https://maps.google.com/?q=Norbu+Homestay,+Lebong+Cart+Rd,+Darjeeling,+West+Bengal+734101&ftid=0x39e42e5:0x9a1b&entry=gps&g_st=ic';
  const toIos = async () => new Response(null, { status: 302, headers: { location: IOS } });

  it('followMapsLink gives the place name when the link has no pin', async () => {
    const r = await followMapsLink('https://maps.app.goo.gl/AbC123?g_st=ic', toIos as never);
    expect(r).toEqual({ placeName: 'Norbu Homestay, Lebong Cart Rd, Darjeeling, West Bengal 734101' });
  });

  it('resolveMapsLink still refuses it: a name never confirms a place', async () => {
    await expect(resolveMapsLink('https://maps.app.goo.gl/AbC123?g_st=ic', toIos as never)).rejects.toThrow(/only names your place/);
  });

  it('takes the link out of text the share sheet copied with it', async () => {
    const pin = async () => new Response(null, { status: 302, headers: { location: 'https://www.google.com/maps/place/N/@27.036,88.2627,17z' } });
    const r = await followMapsLink('Norbu Homestay\nhttps://maps.app.goo.gl/AbC123?g_st=ic', pin as never);
    expect(r).toMatchObject({ latitude: 27.036, longitude: 88.2627 });
  });

  it('placeNameIn ignores coordinates and reads /maps/place/<name>', () => {
    expect(placeNameIn(new URL('https://maps.google.com/?q=27.03,88.26'))).toBeNull();
    expect(placeNameIn(new URL('https://www.google.com/maps/place/Norbu+Homestay/data=!4m2'))).toBe('Norbu Homestay');
  });

  it('nameSearches drops from the front down to the town, writes Rd as Road and skips house numbers', () => {
    expect(nameSearches('Norbu Homestay, 26, Lebong Cart Rd, Darjeeling, West Bengal 734101')).toEqual([
      'Norbu Homestay, Lebong Cart Road, Darjeeling, West Bengal 734101',
      'Lebong Cart Road, Darjeeling, West Bengal 734101',
      'Darjeeling, West Bengal 734101',
    ]);
    expect(nameSearches('Norbu Homestay')).toEqual(['Norbu Homestay']);
    // Long addresses: the first three and always the town and state last, four searches at most.
    expect(nameSearches('A, B Lane, C Road, Ghoom, Darjeeling, West Bengal')).toEqual([
      'A, B Lane, C Road, Ghoom, Darjeeling, West Bengal',
      'B Lane, C Road, Ghoom, Darjeeling, West Bengal',
      'C Road, Ghoom, Darjeeling, West Bengal',
      'Darjeeling, West Bengal',
    ]);
  });
});

describe('plus codes (iPhone links name places this way)', () => {
  // Reference values from the Open Location Code project: 8FVC9G8F+6X is in Zurich.
  it('decodes a full code', () => {
    const p = decodePlusCode('8FVC9G8F+6X')!;
    expect(p.latitude).toBeCloseTo(47.3655625, 6);
    expect(p.longitude).toBeCloseTo(8.5249375, 6); // -180 + 9*20 + 8*1 + 10*0.05 + 9*0.0025 + 19*0.000125, cell centre
  });

  it('recovers a short code from a nearby point', () => {
    const p = recoverPlusCode('9G8F+6X', { latitude: 47.4, longitude: 8.6 })!;
    expect(p.latitude).toBeCloseTo(47.3655625, 6);
    expect(p.longitude).toBeCloseTo(8.5249375, 6); // -180 + 9*20 + 8*1 + 10*0.05 + 9*0.0025 + 19*0.000125, cell centre
  });

  it('reads the code at the start of an iPhone link name, with the + turned into a space', () => {
    expect(plusCodeIn('V5JP V64 Mirik Helipad, Mirik, West Bengal 734214')).toEqual({ code: 'V5JP+V64', rest: 'Mirik Helipad, Mirik, West Bengal 734214' });
    expect(plusCodeIn('V5JP+V64 Mirik Helipad, Mirik')).toMatchObject({ code: 'V5JP+V64' });
    expect(plusCodeIn("Glenary's, Nehru Rd, Darjeeling")).toBeNull();
    expect(plusCodeIn('Hotel 2 Rooms')).toBeNull();
  });

  it('places the Mirik Helipad code within its town, whichever nearby point is used', () => {
    const a = recoverPlusCode('V5JP+V64', { latitude: 26.887, longitude: 88.187 })!; // Mirik town
    const b = recoverPlusCode('V5JP+V64', { latitude: 27.04, longitude: 88.26 })!; // Darjeeling
    expect(a).toEqual(b);
    expect(a.latitude).toBeGreaterThan(26.8);
    expect(a.latitude).toBeLessThan(27.0);
    expect(a.longitude).toBeGreaterThan(88.1);
    expect(a.longitude).toBeLessThan(88.3);
  });
});
