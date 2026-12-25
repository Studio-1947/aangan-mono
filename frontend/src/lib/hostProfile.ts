/** What the business profile (pages/ProviderProfile) and its form (pages/ProviderProfileEdit) both work out. */

/** Languages a host picks from: the four the app is offered in (src/i18n.ts). Saved as these English names. */
export const HOST_LANGUAGES = ['English', 'Hindi', 'Nepali', 'Bengali'];
/** The saved list, with a known language in its usual spelling ("nepali" -> "Nepali") and no repeats. */
export const splitLangs = (v: unknown) => [...new Set(String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  .map((x) => HOST_LANGUAGES.find((l) => l.toLowerCase() === x.toLowerCase()) || x))];
export function languageOptions(selected: string[]): string[] {
  const known = (x: string) => HOST_LANGUAGES.some((l) => l.toLowerCase() === x.toLowerCase());
  return [...HOST_LANGUAGES, ...selected.filter((x) => !known(x))];
}

/** Years of experience to pick from: 0-40, plus an older saved value above that (the server takes up to 80). */
export function experienceOptions(current: unknown): number[] {
  const opts = Array.from({ length: 41 }, (_, i) => i);
  const n = Number(current);
  if (current !== '' && Number.isInteger(n) && n > 40 && n <= 80) opts.push(n);
  return opts;
}
export const last10 = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10);
