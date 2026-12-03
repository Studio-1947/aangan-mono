import type { Request } from 'express';

export type Attribution = Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_term' | 'utm_content' | 'fbclid', string>>;

const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'] as const;

export function attributionFrom(req: Request): Attribution | null {
  const raw = req.header('X-Aangan-Attribution');
  if (!raw || raw.length > 1200) return null;
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const result: Attribution = {};
    for (const key of KEYS) {
      const value = body[key];
      if (typeof value === 'string' && value.trim()) result[key] = value.trim().slice(0, 160);
    }
    return Object.keys(result).length ? result : null;
  } catch {
    return null;
  }
}
