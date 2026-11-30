import { and, eq, gt, isNull, lt, ne, or } from 'drizzle-orm';
import { db, schema } from '../db';
import { findBlockingBooking, isDateExclusive, lockBookingForChange } from './bookingAvailability';
import { hasStartDatePassed, PAST_DATE_DETAIL } from './bookingRules';
import { settleBookingConfirmation } from './bookingConfirmation';
import { addHostNotification, addInAppNotification } from './inApp';
import { releaseVoucherForBooking } from './vouchers';
import { isListingPlanLapsed } from './listingPlan';
import { AWAITING_FEE } from './bookingSend';

type BookingRow = typeof schema.bookings.$inferSelect;

/**
 * The host's answer to a booking request, from whichever place they gave it: the dashboard's
 * Accept button (PATCH /bookings/:id/confirm) or the Accept / Decline quick-reply buttons on the
 * WhatsApp request message (routes/interaktWebhook.ts). One implementation, so the two can never
 * disagree on what an Accept means.
 *
 * Since 2026-11-30 an Accept confirms the booking straight away: the guest already paid the ₹1
 * (or used the pass) to send the request, so there is no second step for them. Both sides are told
 * it is confirmed and see each other's numbers, exactly as the guest's own confirm used to do.
 */

export type DecisionFail = { ok: false; status: number; code: string; detail: string; booking?: BookingRow };
export type AcceptResult = { ok: true; booking: BookingRow; already: boolean } | DecisionFail;
export type DeclineResult = { ok: true; booking: BookingRow; already: boolean } | DecisionFail;

const fail = (status: number, code: string, detail: string, booking?: BookingRow): DecisionFail =>
  ({ ok: false, status, code, detail, booking });

/** Accepts a sent request and confirms it. Callers check that the person is the host. */
export async function acceptRequest(bookingId: string): Promise<AcceptResult> {
  const [booking] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, bookingId)).limit(1);
  if (!booking) return fail(404, 'not_found', 'Booking not found');

  // Idempotent: a second tap, or the dashboard and WhatsApp both pressed, is a success.
  if (booking.status === 'confirmed') return { ok: true, booking, already: true };
  if (booking.status === 'cancelled') return fail(409, 'cancelled', 'This booking was cancelled and cannot be accepted', booking);
  if (booking.status === AWAITING_FEE) return fail(409, 'not_sent', 'This request has not been sent yet', booking);
  // A request whose date has passed (one saved before dates were checked) cannot be promised.
  if (hasStartDatePassed(booking.checkIn)) return fail(409, 'date_in_past', PAST_DATE_DETAIL, booking);

  const [listing] = await db.select({ type: schema.listings.type, planExpiresAt: schema.listings.planExpiresAt, planGrace: schema.listings.planGrace })
    .from(schema.listings).where(eq(schema.listings.id, booking.listingId)).limit(1);
  if (listing && isListingPlanLapsed(listing)) {
    return fail(409, 'plan_lapsed', 'This listing is not taking bookings right now. Renew its plan to accept requests.', booking);
  }

  // Accepting takes the dates off the market unconditionally, so it is serialised against the
  // settlement path the same way that path serialises against itself: otherwise a host could
  // accept one guest at the same instant another guest's booking confirms the same nights.
  const outcome = await db.transaction(async (tx) => {
    // Re-read under lock: the guest may have cancelled, or request expiry closed it, since the
    // checks above. Accepting must not undo either.
    const now = await lockBookingForChange(tx, booking.id);
    if (!now || now.status === 'cancelled' || now.status === AWAITING_FEE) return { closed: true as const };
    if (now.status === 'confirmed') return { already: now };
    if (now.status === 'accepted') return { accepted: now, declined: [] as BookingRow[] };
    if (isDateExclusive(booking.listingType) && booking.checkIn && booking.checkOut) {
      const clash = await findBlockingBooking(tx, booking.listingId, booking.checkIn, booking.checkOut, booking.id, now.roomName);
      if (clash && (clash.status === 'confirmed' || clash.status === 'accepted')) return { taken: true as const };
    }
    const [accepted] = await tx.update(schema.bookings)
      .set({ status: 'accepted', acceptedAt: new Date().toISOString() })
      .where(eq(schema.bookings.id, booking.id))
      .returning();
    // Other guests who asked for some of the same nights can no longer get them. Close their
    // requests now, so they are told and can look elsewhere instead of waiting on a host who
    // can no longer say yes.
    let declined: BookingRow[] = [];
    if (isDateExclusive(booking.listingType) && booking.checkIn && booking.checkOut) {
      declined = await tx.update(schema.bookings)
        // The host's yes to one guest is a no to these: a decline, because the dates are taken.
        .set({ status: 'cancelled', cancelledBy: 'host', cancelledAt: new Date().toISOString(), declined: true, cancelReason: 'fully_booked' })
        .where(and(
          eq(schema.bookings.listingId, booking.listingId),
          eq(schema.bookings.status, 'pending_payment'),
          ne(schema.bookings.id, booking.id),
          lt(schema.bookings.checkIn, booking.checkOut),
          gt(schema.bookings.checkOut, booking.checkIn),
          // Accepting Room 1 closes only the requests it makes impossible: the same room, or the
          // whole house. Requests for the other rooms stay open (BUG-04). Accepting the whole
          // house (no room) closes every overlapping request, as before.
          ...(now.roomName
            ? [or(isNull(schema.bookings.roomName), eq(schema.bookings.roomName, now.roomName))]
            : []),
        ))
        .returning();
    }
    return { accepted, declined };
  });

  if ('closed' in outcome) return fail(409, 'cancelled', 'This booking was cancelled and cannot be accepted', booking);
  if ('already' in outcome && outcome.already) return { ok: true, booking: outcome.already, already: true };
  if ('taken' in outcome) return fail(409, 'dates_taken', 'These dates have already gone to another guest', booking);

  for (const other of outcome.declined) {
    await releaseVoucherForBooking(db, other.id);
    // The ₹1 that sent it is an app convenience fee for reaching the host: it is not refunded.
    await addInAppNotification(other.userId, {
      kind: 'booking_cancelled',
      title: 'Those dates are no longer free',
      body: `The host of ${other.listingTitle} accepted another guest for some of the same nights, so your request was closed. You can ask another host.`,
      msg: { key: 'dates_taken_request', params: { place: other.listingTitle } },
      refId: other.id,
    });
  }

  // No guest step any more: confirm now. This tells both sides (in the app, WhatsApp and email)
  // and opens the numbers, the same path the guest's own confirm takes.
  const record = await settleBookingConfirmation(booking.id, booking.userId, { paid: false });
  const [final] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, booking.id)).limit(1);
  if (!record || !final) return fail(404, 'not_found', 'Booking not found');
  if (final.status === 'cancelled') return fail(409, 'cancelled', 'This booking was cancelled and cannot be accepted', final);
  return { ok: true, booking: final, already: false };
}

/**
 * Declines a request the host has not accepted yet. Used by the WhatsApp Decline button; the
 * dashboard declines through PATCH /bookings/:id/cancel, which handles every other cancel too.
 * Only ever touches a pending request: a stale Decline tap on a booking that is already
 * confirmed must never cancel it.
 */
export async function declineRequest(bookingId: string, via: 'whatsapp'): Promise<DeclineResult> {
  const change = await db.transaction(async (tx) => {
    const now = await lockBookingForChange(tx, bookingId);
    if (!now) return null;
    if (now.status === 'cancelled') return { booking: now as BookingRow, already: true };
    if (now.status !== 'pending_payment') return { wrongState: now as BookingRow };
    const [updated] = await tx.update(schema.bookings)
      .set({
        status: 'cancelled',
        cancelledBy: 'host',
        cancelledAt: new Date().toISOString(),
        declined: true,
        cancelRequestedAt: null,
      })
      .where(eq(schema.bookings.id, bookingId))
      .returning();
    return { booking: updated as BookingRow, already: false };
  });
  if (!change) return fail(404, 'not_found', 'Booking not found');
  if ('wrongState' in change && change.wrongState) {
    const b = change.wrongState;
    return b.status === 'confirmed' || b.status === 'accepted'
      ? fail(409, 'already_accepted', 'This booking is already confirmed. Cancel it from the dashboard if you need to.', b)
      : fail(409, 'not_sent', 'This request has not been sent yet', b);
  }
  if (!('booking' in change) || !change.booking) return fail(404, 'not_found', 'Booking not found');
  if (change.already) return { ok: true, booking: change.booking, already: true };

  const booking = change.booking;
  // The guest never got anything for a declined request, so a voucher spent on it goes back.
  await releaseVoucherForBooking(db, booking.id);
  await addInAppNotification(booking.userId, {
    kind: 'booking_declined',
    title: 'Request declined',
    body: `The host of ${booking.listingTitle} declined your request. You can book somewhere else.`,
    msg: { key: 'request_declined', params: { place: booking.listingTitle, reason: '' } },
    refId: booking.id,
  });
  const [listing] = await db.select({ providerId: schema.listings.providerId })
    .from(schema.listings).where(eq(schema.listings.id, booking.listingId)).limit(1);
  // A record on the dashboard of what the WhatsApp tap did, so nobody wonders where it went.
  await addHostNotification(listing?.providerId, {
    kind: 'booking_declined',
    title: 'Request declined',
    body: `You declined the request for ${booking.listingTitle}${via === 'whatsapp' ? ' on WhatsApp' : ''}.`,
    msg: { key: 'request_declined_by_you', params: { place: booking.listingTitle } },
    refId: booking.id,
  });
  return { ok: true, booking, already: false };
}
