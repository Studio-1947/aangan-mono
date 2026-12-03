export type Attribution = Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_term' | 'utm_content' | 'fbclid', string>>;

const STORAGE_KEY = 'aangan:first-attribution';
const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'] as const;

function clean(value: string | null): string | undefined {
  const trimmed = value?.trim().slice(0, 160);
  return trimmed || undefined;
}

export function attribution(): Attribution | null {
  const fromUrl = Object.fromEntries(KEYS.flatMap((key) => {
    const value = clean(new URLSearchParams(window.location.search).get(key));
    return value ? [[key, value]] : [];
  })) as Attribution;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Attribution | null;
    if (Object.keys(saved || {}).length) return saved;
    if (Object.keys(fromUrl).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(fromUrl));
  } catch { /* Storage can be unavailable in private browsing. */ }
  return Object.keys(fromUrl).length ? fromUrl : null;
}
