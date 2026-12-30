/** The order a homestay's photo groups show in on its page. */
export const PHOTO_GROUP_ORDER = ['front', 'outside', 'room', 'other'] as const;

/**
 * A homestay's photos grouped by what they show (the host labels each one on their profile).
 * Untagged photos go under "other", so a host who labels nothing gets one group, as before.
 * Empty groups are left out; photo order inside a group is the gallery order.
 */
export function groupPhotos(images: string[], kinds?: Record<string, string> | null) {
  const groups = new Map<string, string[]>(PHOTO_GROUP_ORDER.map((k) => [k, []]));
  for (const url of images) {
    const kind = kinds?.[url];
    (groups.get(kind && groups.has(kind) ? kind : 'other') as string[]).push(url);
  }
  return [...groups].filter(([, urls]) => urls.length > 0).map(([kind, urls]) => ({ kind, urls }));
}

/**
 * One photo changed for another in the same place, so the rest keep their order. The new photo takes
 * over the old one's label. If the old photo was removed meanwhile, nothing changes.
 */
export function replacePhoto<K extends string>(images: string[], kinds: Record<string, K>, from: string, to: string) {
  const at = images.indexOf(from);
  if (at < 0) return { images, kinds };
  const next = images.map((url, i) => (i === at ? to : url));
  const labels = { ...kinds };
  if (labels[from]) labels[to] = labels[from];
  if (!next.includes(from)) delete labels[from];
  return { images: next, kinds: labels };
}
