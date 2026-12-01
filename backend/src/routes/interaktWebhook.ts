import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db, schema } from '../db';
import { INTERAKT_WEBHOOK_SECRET, log } from '../config';
import { formatStay, parseRequestCallback } from '../lib/notifications';
import { sendReply } from '../messaging';
import { acceptRequest, declineRequest } from '../lib/hostDecision';

const router = Router();
const DELIVERY_EVENTS = new Set([
  'message_api_sent',
  'message_api_delivered',
  'message_api_read',
  'message_api_failed',
]);

/** Interakt's event for a tap on a template's quick-reply or link button (Growth plan and up). */
const CLICK_EVENT = 'message_api_clicked';

type Choice = 'accept' | 'decline';

/**
 * Which button was tapped. Interakt has sent the button's label under a few names across API
 * versions, so this looks at every string under a key that names a button, a payload or a title,
 * and reads the label the template gives it (docs/WHATSAPP_TEMPLATES.md #7: "Accept", "Decline").
 * Anything it cannot read as one of the two is left alone rather than guessed.
 */
export function buttonChoice(payload: unknown): Choice | null {
  const found = new Set<Choice>();
  const walk = (v: unknown, key: string, depth: number) => {
    if (depth > 6 || v == null) return;
    if (typeof v === 'string') {
      if (!/button|payload|title|text|reply/i.test(key)) return;
      const t = v.trim().toLowerCase();
      // A button label is a word or two; a long string is the message body or something else.
      if (t.length > 20) return;
      if (/^(accept|approve|yes)\b/.test(t)) found.add('accept');
      else if (/^(decline|deny|reject|no)\b/.test(t)) found.add('decline');
      return;
    }
    if (Array.isArray(v)) { for (const x of v) walk(x, key, depth + 1); return; }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, k, depth + 1);
  };
  walk(payload, '', 0);
  return found.size === 1 ? [...found][0] : null;
}

/**
 * The host answered a booking request from WhatsApp. The request message went only to the
 * listing's contact number and its owners' numbers (notifyBookingRequest), and the reference is
 * per message, so a signed click carrying it is the host's answer. Both actions are idempotent and
 * refuse anything that is no longer a pending request, so a redelivered or stale tap is harmless.
 */
async function handleRequestClick(bookingId: string, choice: Choice, tapperPhone: string | null): Promise<void> {
  const result = choice === 'accept' ? await acceptRequest(bookingId) : await declineRequest(bookingId, 'whatsapp');
  if (result.ok) {
    log.info(`[interakt webhook] ${choice} on WhatsApp for booking ${bookingId}${result.already ? ' (already done)' : ''}`);
  } else {
    log.warn(`[interakt webhook] ${choice} on WhatsApp for booking ${bookingId} refused: ${result.code}`);
  }

  // Tell the host what their tap did, in the same chat. The tap opened WhatsApp's 24-hour window,
  // so a plain reply needs no template. A fresh Accept is skipped: the booking-confirmed message
  // already answers it.
  const text = hostReplyText(choice, result);
  if (!text || !tapperPhone) return;
  try {
    await sendReply({ phone: tapperPhone, text });
  } catch (err) {
    log.warn(`[interakt webhook] could not reply to the host about booking ${bookingId}: ${(err as Error)?.message || err}`);
  }
}

type DecisionOutcome = Awaited<ReturnType<typeof acceptRequest>> | Awaited<ReturnType<typeof declineRequest>>;

/** What the host is told after a tap, or null when another message already says it. */
export function hostReplyText(choice: Choice, result: DecisionOutcome): string | null {
  const b = result.booking;
  const what = b ? `${b.listingTitle} (${formatStay(b.checkIn, b.checkOut)})` : 'this booking request';
  const dashboard = 'Open your aangan dashboard to see your bookings.';
  if (result.ok) {
    if (choice === 'accept') return result.already ? `The booking for ${what} is already confirmed. Nothing more to do.` : null;
    return result.already
      ? `The request for ${what} is already closed. Nothing more to do.`
      : `You declined the request for ${what}. The guest has been told.`;
  }
  switch (result.code) {
    case 'already_accepted':
      return `The booking for ${what} is already confirmed, so Decline did not cancel it. To cancel, use your aangan dashboard.`;
    case 'cancelled':
      return `The request for ${what} was withdrawn or closed before your answer, so there is nothing to do.`;
    case 'dates_taken':
      return `The dates for ${what} have already gone to another guest, so this request could not be accepted.`;
    case 'date_in_past':
      return `The dates for ${what} have already passed, so this request can no longer be accepted.`;
    case 'plan_lapsed':
      return `${b?.listingTitle ?? 'This listing'} is not taking bookings because its plan has lapsed. Renew it on your aangan dashboard, then accept the request there.`;
    default:
      return `We could not find an open request for this. ${dashboard}`;
  }
}

/** The number that tapped, from Interakt's customer block. Used only to reply to that person. */
function tapperPhoneOf(payload: Record<string, unknown>): string | null {
  const data = payload.data as Record<string, unknown> | undefined;
  const customer = (data?.customer ?? payload.customer) as Record<string, unknown> | undefined;
  if (!customer) return null;
  const channel = customer.channel_phone_number;
  if (typeof channel === 'string' && /^\d{10,15}$/.test(channel)) return `+${channel}`;
  const phone = customer.phone_number;
  const cc = customer.country_code;
  if (typeof phone === 'string' && /^\d{6,14}$/.test(phone)) {
    return typeof cc === 'string' && /^\+?\d{1,3}$/.test(cc) ? `${cc.startsWith('+') ? cc : `+${cc}`}${phone}` : phone;
  }
  return null;
}

function safeEquals(expected: string, supplied: string | undefined): boolean {
  if (!supplied || !supplied.startsWith('sha256=')) return false;
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const suppliedBuffer = Buffer.from(supplied, 'utf8');
  return expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

/**
 * Interakt signs the exact raw JSON bytes. This route is mounted behind express.raw() before the
 * normal JSON parser; do not change that order or valid webhooks will fail verification.
 */
router.post('/', async (req: Request, res: Response) => {
  if (!INTERAKT_WEBHOOK_SECRET) {
    log.error('[interakt webhook] received while no webhook secret is configured');
    return res.status(503).json({ detail: 'Webhook not configured' });
  }
  if (!Buffer.isBuffer(req.body)) {
    return res.status(500).json({ detail: 'Webhook body parser misconfigured' });
  }

  const expected = `sha256=${crypto.createHmac('sha256', INTERAKT_WEBHOOK_SECRET).update(req.body).digest('hex')}`;
  const signature = req.header('Interakt-Signature');
  if (!safeEquals(expected, signature)) {
    // Every call is logged, so a secret mismatch is never silent. Nothing from the body is logged.
    log.warn(`[interakt webhook] call rejected: ${signature ? 'signature does not match INTERAKT_WEBHOOK_SECRET' : 'no Interakt-Signature header'} (${req.body.length} bytes)`);
    return res.status(401).json({ detail: 'Invalid webhook signature' });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(req.body.toString('utf8')) as Record<string, unknown>;
  } catch {
    log.warn('[interakt webhook] call rejected: signed but not valid JSON');
    return res.status(400).json({ detail: 'Malformed webhook payload' });
  }

  // Interakt's event envelope has varied by API version, so accept the documented event field
  // and their common aliases without treating arbitrary event types as delivery evidence.
  const eventType = [payload.event, payload.eventType, payload.type].find((value) => typeof value === 'string');
  const eventData = payload.data as Record<string, unknown> | undefined;
  const message = eventData?.message as Record<string, unknown> | undefined;
  const record = (value: unknown) =>
    value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
  // A quick-reply click carries the reference only in data.message.meta_data.source_data; the
  // call-to-action variant puts it in a top-level `event` object.
  const sourceData = record(record(message?.meta_data)?.source_data);
  const clickEvent = record(payload.event);
  const callbackData = [
    payload.callbackData,
    payload.callback_data,
    eventData?.callbackData,
    eventData?.callback_data,
    message?.callbackData,
    message?.callback_data,
    sourceData?.callback_data,
    sourceData?.callbackData,
    clickEvent?.callbackData,
    clickEvent?.callback_data,
  ]
    .find((value) => typeof value === 'string');
  // The CTA-style envelope names its event in `event`, an object, not a string.
  const isClick = eventType === CLICK_EVENT || typeof clickEvent?.click_type === 'string' || typeof message?.click_type === 'string';

  // A host tapping Accept or Decline on a booking request.
  const requestId = typeof callbackData === 'string' ? parseRequestCallback(callbackData) : null;

  // One line per signed call: the event, which kind of reference it carries (never the value or
  // anything about the person), and where a click put its fields.
  const refKind = typeof callbackData !== 'string' ? 'none'
    : callbackData.startsWith('aangan:req:') ? 'aangan booking request'
    : callbackData.startsWith('aangan:otp:') ? 'aangan login code'
    : 'not aangan';
  // The tapped label sits in button_text; read it first, because the message itself also lists
  // both buttons, which would make a whole-payload search see Accept and Decline at once.
  const tapped = [message?.button_text, clickEvent?.button_text, record(record(message?.button_payload)?.payload)?.text]
    .find((value) => typeof value === 'string');
  // A button label is the template's own text ("Accept" / "Decline"), never personal data.
  const label = typeof tapped === 'string' ? `; button: "${tapped.slice(0, 20)}"` : '';
  log.info(`[interakt webhook] received ${typeof eventType === 'string' ? eventType : 'unnamed event'}; reference: ${refKind}${isClick ? (label || `; click keys: ${Object.keys(message ?? clickEvent ?? {}).join(',')}`) : ''}`);
  if (isClick && requestId) {
    const choice = (typeof tapped === 'string' ? buttonChoice({ button: tapped }) : null) ?? buttonChoice(eventData ?? payload);
    if (!choice) {
      // Only key names: enough to see where Interakt put the label, nothing about the person.
      log.warn(`[interakt webhook] click on booking request ${requestId} without a readable Accept/Decline (data keys: ${Object.keys(eventData ?? {}).join(',')})`);
      return res.status(200).json({ received: true });
    }
    // Answer Interakt at once (it retries slow webhooks); confirming sends its own messages.
    res.status(200).json({ received: true });
    void handleRequestClick(requestId, choice, tapperPhoneOf(payload)).catch((err) =>
      log.error(`[interakt webhook] ${choice} for booking ${requestId} failed: ${(err as Error)?.message || err}`));
    return;
  }

  if (typeof eventType !== 'string' || !DELIVERY_EVENTS.has(eventType) || typeof callbackData !== 'string' || !callbackData.startsWith('aangan:otp:')) {
    // Acknowledging unrelated, correctly signed Interakt events prevents retry storms. We only
    // persist the four API-template statuses subscribed for this integration.
    return res.status(200).json({ received: true });
  }

  try {
    await db.insert(schema.interaktDeliveryEvents).values({
      id: uuidv4(), callbackData, eventType, receivedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    // The unique index makes redelivery idempotent. Avoid logging callback data: it is opaque by
    // design but delivery logs should still contain no customer-associated identifiers.
    if (err?.code !== '23505') throw err;
  }

  return res.status(200).json({ received: true });
});

export default router;
