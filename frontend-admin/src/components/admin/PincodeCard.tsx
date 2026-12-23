import { useMemo, useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import ActiveMark from '@/components/ActiveMark';

/**
 * Where travellers come from, by the pincode they gave. Two views: each pincode, or grouped into
 * regions by India Post's pincode prefixes. Bars are proportional; hovering shows the share, and
 * clicking a row picks those people in the segment builder below.
 */
const PREFIX2: [number, number, string][] = [
  [11, 11, 'Delhi'], [12, 13, 'Haryana'], [14, 16, 'Punjab & Chandigarh'], [17, 17, 'Himachal Pradesh'], [18, 19, 'Jammu & Kashmir'],
  [20, 28, 'Uttar Pradesh & Uttarakhand'], [30, 34, 'Rajasthan'], [36, 39, 'Gujarat'], [40, 44, 'Maharashtra & Goa'],
  [45, 49, 'Madhya Pradesh & Chhattisgarh'], [50, 53, 'Telangana & Andhra Pradesh'], [56, 59, 'Karnataka'], [60, 66, 'Tamil Nadu'],
  [67, 69, 'Kerala'], [70, 74, 'West Bengal'], [75, 77, 'Odisha'], [78, 78, 'Assam'], [79, 79, 'North East'], [80, 85, 'Bihar & Jharkhand'],
];
export function regionOf(pin: string): string {
  const p = String(pin).replace(/\D/g, '');
  if (p.length !== 6) return 'Not a valid pincode';
  if (p.startsWith('7341') || p.startsWith('7342') || p.startsWith('7343')) return 'Darjeeling & Kalimpong hills';
  if (p.startsWith('734')) return 'Siliguri & plains';
  if (p.startsWith('737')) return 'Sikkim';
  const two = Number(p.slice(0, 2));
  return PREFIX2.find(([a, b]) => two >= a && two <= b)?.[2] || 'Other';
}

export type PinPick = { kind: 'pin' | 'region'; value: string } | null;

export default function PincodeCard({ pins, withPin, travellers, picked, onPick }: {
  pins: string[]; withPin: number; travellers: number; picked: PinPick; onPick: (p: PinPick) => void;
}) {
  const [view, setView] = useState<'region' | 'pin'>('region');
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pins) { const k = view === 'pin' ? p : regionOf(p); m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [pins, view]);
  const max = rows[0]?.[1] || 1;
  const shown = all ? rows : rows.slice(0, 8);
  const pct = travellers ? Math.round((withPin / travellers) * 100) : 0;

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-surface p-5 flex flex-col gap-4" data-testid="pincode-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-lg text-ink">Where travellers come from</h3>
          <p className="text-xs text-ink-soft mt-0.5">From the pincode they gave. Click a row to see those people below.</p>
        </div>
        <div className="relative isolate inline-flex p-1 bg-mist rounded-xl border border-[var(--line)]" role="tablist" aria-label="Group pincodes">
          <ActiveMark variant="pill" dep={view} className="rounded-lg bg-surface shadow-sm" />
          {(['region', 'pin'] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setAll(false); }}
              className={`px-3 min-h-[32px] text-sm rounded-lg ${view === v ? 'text-ink font-semibold' : 'text-ink-soft hover:text-ink'}`}>
              {v === 'region' ? 'By region' : 'By pincode'}
            </button>
          ))}
        </div>
      </div>

      {/* How many gave one */}
      <div>
        <div className="flex justify-between text-xs text-ink-soft mb-1.5">
          <span><b className="text-ink tabular-nums">{withPin}</b> of {travellers} travellers gave a pincode</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
        <div className="h-2 rounded-full bg-mist overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-ink transition-all duration-700" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {rows.length === 0 ? <p className="text-sm text-ink-soft">Nobody has given a pincode yet.</p> : (
        <ul className="flex flex-col gap-1">
          {shown.map(([k, n]) => {
            const on = picked?.kind === view && picked.value === k;
            return (
              <li key={k}>
                <button type="button" onClick={() => onPick(on ? null : { kind: view, value: k })} aria-pressed={on}
                  title={`${n} of ${withPin} (${Math.round((n / withPin) * 100)}%)`}
                  className={`group w-full grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 px-2.5 py-2 rounded-lg text-left text-sm transition-colors ${on ? 'bg-mist ring-1 ring-ink' : 'hover:bg-mist'}`}>
                  <span className={`truncate ${view === 'pin' ? 'font-mono' : ''} text-ink ${on ? 'font-bold' : 'font-medium'}`}>
                    {k}{view === 'pin' && <span className="block font-sans text-[11px] text-ink-soft font-normal truncate">{regionOf(k)}</span>}
                  </span>
                  <span className="h-2.5 rounded-full bg-mist overflow-hidden">
                    <span className={`block h-full rounded-full transition-all duration-500 ${on ? 'bg-ink' : 'bg-ink/40 group-hover:bg-ink/70'}`} style={{ width: `${Math.max(4, (n / max) * 100)}%` }} />
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums text-ink-soft">
                    <b className="text-ink">{n}</b>
                    <span className="w-9 text-right text-xs">{Math.round((n / withPin) * 100)}%</span>
                    <ArrowRight size={13} className={`transition-opacity ${on ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}`} aria-hidden="true" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > 8 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="self-start text-sm font-semibold text-ink-soft hover:text-ink">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      {travellers > 0 && withPin / travellers < 0.25 && (
        <p className="text-xs text-ink-soft leading-relaxed inline-flex gap-1.5"><MapPin size={13} className="mt-0.5 shrink-0" aria-hidden="true" />Too few pincodes to say much yet. Asking for it when they buy the pass would fill this in.</p>
      )}
    </div>
  );
}
