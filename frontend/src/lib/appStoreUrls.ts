import React from 'react';
import { APP_STORE_URLS, type Platform } from '@/constants/app';
import api from '@/lib/api';

export type AppStoreUrls = Record<Platform, string>;

/** Keep only public web URLs before using a server-supplied value in a link. */
function publicStoreUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * Store URLs are served by the backend, so an operator can set PLAY_STORE_URL or APP_STORE_URL
 * there and the website will pick up the change within the API's five-minute cache window. Defaults keep the published
 * Android listing available if that public endpoint is temporarily unavailable.
 */
export function useAppStoreUrls(): AppStoreUrls {
  const [urls, setUrls] = React.useState<AppStoreUrls>(APP_STORE_URLS);

  React.useEffect(() => {
    let active = true;
    api.get('/app/version').then(({ data }) => {
      if (!active) return;
      setUrls({
        android: publicStoreUrl(data?.android_url) || APP_STORE_URLS.android,
        ios: publicStoreUrl(data?.ios_url) || APP_STORE_URLS.ios,
      });
    }).catch(() => {
      // The page remains usable with the built-in Android URL while offline or during an outage.
    });
    return () => { active = false; };
  }, []);

  return urls;
}
