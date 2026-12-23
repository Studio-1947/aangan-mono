import { describe, expect, it } from 'vitest';
import { ownPhotoAt, samePhoto } from './photoSize';

const SITE = 'https://aanganerp.in';
const UPLOAD = '0f8fad5b-d9cb-469f-a165-70867728950e.jpg';
const SPOT = 'spots/0fed84485e1b9cde98f7883282f27244.jpg';

// Rewriting photo addresses wrongly would blank every photo on the site, so the rule is pinned.
describe('ownPhotoAt', () => {
  it('asks for uploads and spot photos at the next width up', () => {
    expect(ownPhotoAt(`${SITE}/one-darjeeling/${UPLOAD}`, 600, SITE)).toBe(`${SITE}/api/images/640/${UPLOAD}`);
    expect(ownPhotoAt(`${SITE}/one-darjeeling/${SPOT}`, 300, SITE)).toBe(`${SITE}/api/images/320/${SPOT}`);
    expect(ownPhotoAt(`${SITE}/one-darjeeling/${UPLOAD}`, 4000, SITE)).toBe(`${SITE}/api/images/1600/${UPLOAD}`);
  });

  it('works on www and in local development, where storage has its own port', () => {
    expect(ownPhotoAt(`${SITE}/one-darjeeling/${UPLOAD}`, 320, 'https://www.aanganerp.in')).toBe(`https://www.aanganerp.in/api/images/320/${UPLOAD}`);
    expect(ownPhotoAt(`http://localhost:9000/one-darjeeling/${UPLOAD}`, 320, 'http://localhost:3000')).toBe(`http://localhost:3000/api/images/320/${UPLOAD}`);
  });

  it('re-sizes an address that is already resized', () => {
    expect(ownPhotoAt(`${SITE}/api/images/320/${SPOT}`, 1600, SITE)).toBe(`${SITE}/api/images/1600/${SPOT}`);
  });

  it('leaves everything else alone', () => {
    for (const url of [
      `https://1darjeeling.in/one-darjeeling/${UPLOAD}`, 'https://images.unsplash.com/photo-1', `${SITE}/one-darjeeling/a.jpg`,
      `${SITE}/one-darjeeling/videos/${UPLOAD}`, `${SITE}/one-darjeeling-kyc/${UPLOAD}`, '/media/spots/tiger.jpg', 'data:image/png;base64,AA', '',
    ]) expect(ownPhotoAt(url, 640, SITE)).toBeNull();
  });

  it('knows the same photo at two sizes', () => {
    expect(samePhoto(`${SITE}/one-darjeeling/${UPLOAD}`, `${SITE}/api/images/1600/${UPLOAD}`)).toBe(true);
    expect(samePhoto(`${SITE}/one-darjeeling/${UPLOAD}`, `${SITE}/one-darjeeling/${SPOT}`)).toBe(false);
    expect(samePhoto('', undefined)).toBe(true);
  });
});
