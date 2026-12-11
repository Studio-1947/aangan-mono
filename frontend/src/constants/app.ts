/**
 * The aangan app's store pages, one per platform. The website starts with these values so the
 * Android download is never hidden while the API is loading. `useAppStoreUrls` then refreshes
 * them from GET /api/app/version, which lets the server enable the iOS button later without a
 * frontend deployment.
 */
export type Platform = 'android' | 'ios';

export const APP_STORE_URLS: Record<Platform, string> = {
  android: 'https://play.google.com/store/apps/details?id=io.aangan.app',
  ios: '', // App Store
};
