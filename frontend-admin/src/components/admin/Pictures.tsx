import { useState } from 'react';
import { Car, Coffee, Compass, Home, ShoppingBag, Image as ImageIcon } from 'lucide-react';

const initials = (name?: string | null) =>
  (name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/** A person's profile photo, or their initials when there is none or it fails to load. */
export function Avatar({ src, name, size = 40 }: { src?: string | null; name?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="shrink-0 grid place-items-center rounded-full bg-mist text-ink font-bold overflow-hidden ring-1 ring-[var(--line)]"
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.32) }} aria-hidden="true">
      {src && !broken
        ? <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" onError={() => setBroken(true)} />
        : initials(name)}
    </span>
  );
}

const TYPE_ICON: Record<string, typeof Home> = { homestay: Home, driver: Car, guide: Compass, cafe: Coffee, shop: ShoppingBag };

/** A listing's cover photo, or an icon for its type. */
export function PropertyThumb({ src, type, title, size = 40, className = '' }: {
  src?: string | null; type?: string | null; title?: string | null; size?: number; className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const Icon = (type && TYPE_ICON[type]) || ImageIcon;
  return (
    <span className={`shrink-0 grid place-items-center rounded-lg bg-mist text-ink-soft overflow-hidden ring-1 ring-[var(--line)] ${className}`}
      style={{ width: size, height: size }} title={title || undefined}>
      {src && !broken
        ? <img src={src} alt={title ? `${title} photo` : ''} className="w-full h-full object-cover" loading="lazy" onError={() => setBroken(true)} />
        : <Icon size={Math.round(size * 0.42)} aria-hidden="true" />}
    </span>
  );
}
