import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CaretDown } from '@phosphor-icons/react';
import { Button } from '@/components/ag';
import { formatTripDates } from '@/lib/dates';
import { byMonth, HISTORY_STEP, latestFirst, monthLabel, rowDates, rowsToShow, tripDay } from '@/lib/bookingHistory';

/** Whether a row is open, and what pressing it does. */
export type RowFold = { open: boolean; onToggle: () => void };

/**
 * The bookings that are over, on My trip and the host's Bookings: small rows under their month, the
 * latest trip first, 20 at a time with Load more. Give it a `key` that changes with the filter, so
 * a new list starts from its first rows. One booking is open at a time: opening another closes it.
 */
export default function BookingHistory({ items, focusId, openSignal, row, testId }: {
  items: any[];
  /** The booking a notification opened: always among the rows shown. */
  focusId?: string | null;
  /** Set when a notification opens `focusId`; each new value opens it again. */
  openSignal?: string;
  /** Pass `fold` on to the HistoryRow. */
  row: (b: any, fold: RowFold) => React.ReactNode;
  testId: string;
}) {
  const { t, i18n } = useTranslation();
  const [asked, setAsked] = useState(HISTORY_STEP);
  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  useEffect(() => { if (focusId) setOpenId(focusId); }, [focusId, openSignal]);
  const sorted = latestFirst(items);
  const shown = rowsToShow(asked, focusId ? sorted.findIndex((b) => b.id === focusId) : -1);
  const visible = sorted.slice(0, shown);
  return (
    <>
      {byMonth(visible).map(([month, list]) => (
        <section key={month} className="ag-hist-month" aria-labelledby={`${testId}-${month}`}>
          <h3 id={`${testId}-${month}`}>{monthLabel(month, i18n.language)}</h3>
          {list.map((b) => <React.Fragment key={b.id}>{row(b, { open: b.id === openId, onToggle: () => setOpenId(b.id === openId ? null : b.id) })}</React.Fragment>)}
        </section>
      ))}
      {sorted.length > visible.length && (
        <div className="flex flex-col items-center gap-1.5">
          <p className="ag-small m-0" data-testid={`${testId}-range`}>{t('home.showing_range', { from: 1, to: visible.length, total: sorted.length })}</p>
          <Button onClick={() => setAsked(shown + HISTORY_STEP)} center data-testid={`${testId}-more`}>{t('feed.load_more')}</Button>
        </div>
      )}
    </>
  );
}

/** One past booking on one or two lines; pressing it opens its full card below and brings it into view, again closes it. */
export function HistoryRow({ b, who, amount, status, hint, open, onToggle, children, testId }: {
  b: any;
  /** After the dates: the guest, on the host's side. */
  who?: string;
  amount?: number | null;
  status: React.ReactNode;
  /** Something still to do on it ("Rate your trip"). */
  hint?: string;
  /** The full card, made only while open. */
  children: () => React.ReactNode;
  testId: string;
} & RowFold) {
  const { i18n } = useTranslation();
  // Only when the person opened it: a notification does its own scrolling. "nearest" moves the page
  // just enough, or not at all; a card taller than the screen gets its top in view.
  const box = useRef<HTMLDivElement>(null);
  const justOpened = useRef(false);
  useEffect(() => {
    if (!open || !justOpened.current) return;
    justOpened.current = false;
    box.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [open]);
  const line = [rowDates(formatTripDates(tripDay(b), b.check_in ? b.check_out : null, i18n.language)), who].filter(Boolean).join(' · ');
  return (
    <div ref={box} className="ag-hist-item">
      <button type="button" className="ag-hist-row" aria-expanded={open} onClick={() => { justOpened.current = !open; onToggle(); }} data-testid={testId}>
        <span className="txt">
          <span className="ln"><b>{b.listing?.title || b.listing_title}</b>{amount ? <em>₹{Number(amount).toLocaleString('en-IN')}</em> : null}</span>
          <span className="ln"><span className="ag-small">{line}</span>{status}</span>
          {hint && <em className="hint">{hint}</em>}
        </span>
        <CaretDown className="chev" aria-hidden="true" />
      </button>
      {open && children()}
    </div>
  );
}
