import React from 'react';
import { Search, X } from 'lucide-react';

/**
 * One filter row for every section: a search box and dropdowns. Native <select>s on purpose: on a
 * phone they open the system picker, which is easier to use than a custom menu.
 */
export function FilterBar({ children, count, total, noun, onClear, active }: {
  children: React.ReactNode;
  /** Rows left after filtering, and before. */
  count?: number; total?: number; noun?: string;
  onClear?: () => void;
  /** Whether any filter is set, to show Clear. */
  active?: boolean;
}) {
  return (
    <div className="mist-panel p-3 md:p-4 flex flex-col gap-3" role="search" aria-label="Filters">
      <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">{children}</div>
      {(count !== undefined || (active && onClear)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
          {count !== undefined && (
            <span aria-live="polite">
              Showing <b className="text-ink tabular-nums">{count}</b>{total !== undefined && total !== count ? <> of <span className="tabular-nums">{total}</span></> : null} {noun}
            </span>
          )}
          {active && onClear && (
            <button type="button" onClick={onClear} className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg text-ink hover:bg-mist">
              <X size={13} aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const field = 'w-full min-h-[42px] rounded-xl border border-[var(--line)] bg-surface px-3 text-sm text-ink outline-none focus:border-ink';

export function SearchFilter({ value, onChange, placeholder = 'Search', label = 'Search' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label?: string;
}) {
  return (
    <label className="flex flex-col gap-1 lg:flex-1 lg:min-w-[220px] sm:col-span-2 lg:col-span-1">
      <span className="text-[11px] font-semibold text-ink-soft">{label}</span>
      <span className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none" aria-hidden="true" />
        <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${field} pl-9`} data-active={!!value.trim()} />
      </span>
    </label>
  );
}

/** A compact search box for a list's own heading row: filters that list as you type. */
export function ListSearch({ value, onChange, placeholder = 'Search this list', label }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label?: string;
}) {
  return (
    <label className="relative block w-full sm:w-64">
      <span className="sr-only">{label || placeholder}</span>
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none" aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} data-active={!!value.trim()}
        className="w-full h-9 rounded-lg border border-[var(--line)] bg-surface pl-8 pr-8 text-sm text-ink outline-none focus:border-ink [&::-webkit-search-cancel-button]:hidden" />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 grid place-items-center rounded-md text-ink-soft hover:text-ink hover:bg-mist">
          <X size={13} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

/** The heading row of a list or table: its name and count on the left, search (and more) on the right. */
export function ListHeader({ title, count, children }: { title: React.ReactNode; count?: number; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--line)] bg-surface">
      <div className="text-sm font-semibold text-ink">
        {title}{count !== undefined && <span className="ml-2 text-xs font-normal text-ink-soft tabular-nums">{count}</span>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">{children}</div>}
    </div>
  );
}

export function SelectFilter<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 lg:w-auto lg:min-w-[160px]">
      <span className="text-[11px] font-semibold text-ink-soft">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={field} data-active={value !== options[0]?.value}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export type Range = 'all' | '7' | '30' | '90';
export const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: 'all', label: 'Since launch' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
];

/** Whether an ISO time falls inside the chosen range, counted back from now. */
export function inRange(iso: string | null | undefined, range: Range): boolean {
  if (range === 'all') return true;
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= Date.now() - Number(range) * 86_400_000;
}

/** Case-insensitive match of a query against any of the given fields. */
/** Whether any text value inside a record (not its keys, not links) contains the search. */
export function matchesRecord(q: string, row: unknown): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const walk = (v: unknown, depth: number): boolean => {
    if (v == null || depth > 3) return false;
    if (typeof v === 'string') return !/^(https?:|data:|\/)/.test(v) && v.toLowerCase().includes(s);
    if (typeof v === 'number') return String(v).includes(s);
    if (Array.isArray(v)) return v.some((x) => walk(x, depth + 1));
    if (typeof v === 'object') return Object.values(v as Record<string, unknown>).some((x) => walk(x, depth + 1));
    return false;
  };
  return walk(row, 0);
}

export function matches(q: string, ...fields: (string | null | undefined)[]) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return fields.some((f) => (f || '').toLowerCase().includes(s));
}
