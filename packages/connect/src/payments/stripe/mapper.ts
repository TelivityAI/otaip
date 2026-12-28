/**
 * Pure mappers and webhook signature verification for Stripe REST API v1.
 */

import { createHmac } from 'node:crypto';
import type {
  PaymentAuthorizeRequest,
  PaymentCaptureRequest,
  PaymentRefundRequest,
  PaymentTransactionResult,
  PaymentTransactionStatus,
  PaymentVoidRequest,
  PaymentWebhookEvent,
  PaymentWebhookVerificationInput,
  PaymentWebhookVerificationResult,
} from '../../pipeline/payment-provider.js';
import type { MoneyAmount } from '../../types.js';
import { fromMinorUnits, safeEqualHex, toMinorUnits } from '../shared.js';
import type {
  StripeCancellationReason,
  StripeErrorEnvelope,
  StripePaymentIntent,
  StripeRefund,
  StripeRefundReason,
  StripeWebhookEventEnvelope,
} from './types.js';

const VALID_CANCELLATION_REASONS = new Set<string>([
  'abandoned',
  'duplicate',
  'fraudulent',
  'requested_by_customer',
]);

const VALID_REFUND_REASONS = new Set<string>(['duplicate', 'fraudulent', 'requested_by_customer']);

export function mapStripePaymentIntentStatus(
  pi: Pick<StripePaymentIntent, 'status' | 'last_payment_error'>,
): PaymentTransactionStatus {
  switch (pi.status) {
    case 'requires_capture':
      return 'authorized';
    case 'succeeded':
      return 'captured';
    case 'canceled':
      return 'voided';
    case 'requires_payment_method':
      return pi.last_payment_error ? 'declined' : 'pending';
    case 'processing':
    case 'requires_action':
    case 'requires_confirmation':
      return 'pending';
  }
}

export function mapStripeRefundStatus(status: string | null | undefined): PaymentTransactionStatus {
  switch (status) {
    case 'succeeded':
      return 'refunded';
    case 'pending':
    case 'requires_action':
      return 'pending';
    case 'failed':
    case 'canceled':
      return 'failed';
    default:
      return 'pending';
  }
}

export function mapStripePaymentIntentToResult(pi: StripePaymentIntent): PaymentTransactionResult {
  const declineReason = pi.last_payment_error?.decline_code ?? pi.last_payment_error?.message;
  return {
    transactionId: pi.id,
    authorizationId: pi.id,
    status: mapStripePaymentIntentStatus(pi),
    amount: fromMinorUnits(pi.amount, pi.currency),
    ...(declineReason !== undefined ? { declineReason } : {}),
    timestamp: new Date(pi.created * 1000).toISOString(),
  };
}

export function mapStripeRefundToResult(refund: StripeRefund): PaymentTransactionResult {
  return {
    transactionId: refund.id,
    ...(refund.payment_intent ? { authorizationId: refund.payment_intent } : {}),
    status: mapStripeRefundStatus(refund.status),
    amount: fromMinorUnits(refund.amount, refund.currency),
    ...(refund.failure_reason ? { declineReason: refund.failure_reason } : {}),
    timestamp: new Date(refund.created * 1000).toISOString(),
  };
}

export function buildStripeAuthorizeForm(
  request: PaymentAuthorizeRequest,
  returnUrl?: string,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('amount', String(toMinorUnits(request.amount)));
  params.set('currency', request.amount.currency.toLowerCase());
  params.set('payment_method', request.token.tokenId);
  params.set('confirm', 'true');
  params.set('capture_method', 'manual');

  if (request.description) {
    params.set('description', request.description);
  }
  if (request.bookingRef) {
    params.set('metadata[booking_ref]', request.bookingRef);
  }
  if (request.token.customerRef) {
    params.set('customer', request.token.customerRef);
  }
  if (returnUrl) {
    params.set('return_url', returnUrl);
  } else {
    params.set('automatic_payment_methods[enabled]', 'true');
    params.set('automatic_payment_methods[allow_redirects]', 'never');
  }

  return params;
}

export function buildStripeCaptureForm(request: PaymentCaptureRequest): URLSearchParams {
  const params = new URLSearchParams();
  if (request.amount) {
    params.set('amount_to_capture', String(toMinorUnits(request.amount)));
  }
  return params;
}

export function buildStripeCancelForm(request: PaymentVoidRequest): URLSearchParams {
  const params = new URLSearchParams();
  if (request.reason && VALID_CANCELLATION_REASONS.has(request.reason)) {
    params.set('cancellation_reason', request.reason as StripeCancellationReason);
  }
  return params;
}

export function buildStripeRefundForm(request: PaymentRefundRequest): URLSearchParams {
  const params = new URLSearchParams();
  // Stripe PaymentIntent IDs start with `pi_`; Charge IDs start with `ch_` or `py_`.
  if (request.transactionId.startsWith('ch_') || request.transactionId.startsWith('py_')) {
    params.set('charge', request.transactionId);
  } else {
    params.set('payment_intent', request.transactionId);
  }
  params.set('amount', String(toMinorUnits(request.amount)));
  if (request.reason && VALID_REFUND_REASONS.has(request.reason)) {
    params.set('reason', request.reason as StripeRefundReason);
  }
  return params;
}

export function buildStripePaymentLinkForm(
  bookingId: string,
  amount: MoneyAmount,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', amount.currency.toLowerCase());
  params.set('line_items[0][price_data][unit_amount]', String(toMinorUnits(amount)));
  params.set('line_items[0][price_data][product_data][name]', `Booking ${bookingId}`);
  params.set('metadata[booking_id]', bookingId);
  return params;
}

export function extractStripeErrorMessage(status: number, body: unknown): string {
  const envelope = body as StripeErrorEnvelope | undefined;
  const err = envelope?.error;
  if (err?.message) {
    const codePart = err.code ? ` (${err.code})` : '';
    return `Stripe HTTP ${status}${codePart}: ${err.message}`;
  }
  return `Stripe HTTP ${status}`;
}

/**
 * Parse Stripe's `Stripe-Signature` header: `t=<unix_ts>,v1=<hex>[,v1=<hex>...]`.
 */
export function parseStripeSignatureHeader(header: string): {
  timestamp?: string;
  signatures: string[];
} {
  let timestamp: string | undefined;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!val) continue;
    if (key === 't' && !timestamp) {
      timestamp = val;
    } else if (key === 'v1') {
      signatures.push(val);
    }
  }
  return { ...(timestamp !== undefined ? { timestamp } : {}), signatures };
}

function mapStripeWebhookType(stripeType: string): PaymentWebhookEvent['type'] | undefined {
  switch (stripeType) {
    case 'payment_intent.amount_capturable_updated':
      return 'payment.authorized';
    case 'payment_intent.succeeded':
      return 'payment.captured';
    case 'payment_intent.canceled':
      return 'payment.voided';
    case 'charge.refunded':
    case 'refund.created':
    case 'refund.updated':
      return 'payment.refunded';
    case 'payment_intent.payment_failed':
      return 'payment.failed';
    default:
      return undefined;
  }
}

export interface VerifyStripeWebhookOptions {
  /** Reject events whose header timestamp differs from `nowMs` by more than this many seconds. */
  toleranceSeconds?: number;
  nowMs?: number;
}

/**
 * Verify a Stripe webhook payload using HMAC-SHA256 over `${t}.${rawPayload}`.
 */
export function verifyStripeWebhookSignature(
  input: PaymentWebhookVerificationInput,
  options?: VerifyStripeWebhookOptions,
): PaymentWebhookVerificationResult {
  const parsed = parseStripeSignatureHeader(input.signature);
  if (!parsed.timestamp || parsed.signatures.length === 0) {
    return { valid: false, reason: 'Invalid Stripe-Signature header format' };
  }

  const tsNum = Number(parsed.timestamp);
  if (!Number.isFinite(tsNum) || !/^\d+$/.test(parsed.timestamp)) {
    return { valid: false, reason: 'Invalid Stripe-Signature timestamp' };
  }

  if (options?.toleranceSeconds !== undefined && options.nowMs !== undefined) {
    const ageSeconds = Math.abs(options.nowMs / 1000 - tsNum);
    if (ageSeconds > options.toleranceSeconds) {
      return { valid: false, reason: 'Stripe-Signature timestamp outside tolerance' };
    }
  }

  const raw =
    typeof input.payload === 'string' ? input.payload : Buffer.from(input.payload).toString('utf8');
  const signedPayload = `${parsed.timestamp}.${raw}`;
  const expected = createHmac('sha256', input.secret).update(signedPayload, 'utf8').digest('hex');

  const matched = parsed.signatures.some((sig) => safeEqualHex(sig, expected));
  if (!matched) {
    return { valid: false, reason: 'Invalid Stripe webhook HMAC signature' };
  }

  try {
    const evt = JSON.parse(raw) as StripeWebhookEventEnvelope;
    if (!evt.id || !evt.type) {
      return { valid: false, reason: 'Stripe webhook event missing id or type' };
    }
    const mappedType = mapStripeWebhookType(evt.type);
    if (!mappedType) {
      return { valid: false, reason: `Unsupported Stripe webhook event type: ${evt.type}` };
    }
    const obj = evt.data?.object;
    const transactionId = obj?.id ?? obj?.payment_intent ?? '';
    if (!transactionId) {
      return { valid: false, reason: 'Stripe webhook event missing transaction reference' };
    }
    const bookingId = obj?.metadata?.['booking_id'] ?? obj?.metadata?.['booking_ref'];
    return {
      valid: true,
      event: {
        eventId: evt.id,
        type: mappedType,
        transactionId,
        ...(bookingId ? { bookingId } : {}),
        timestamp: new Date((evt.created ?? tsNum) * 1000).toISOString(),
      },
    };
  } catch {
    return { valid: false, reason: 'Stripe webhook payload is not valid JSON' };
  }
}

/**
 * Helper to sign a Stripe-format webhook header (`t=<ts>,v1=<hex>`) for tests.
 */
export function signStripeWebhook(
  payload: string,
  secret: string,
  timestampSeconds = 1766793600,
): string {
  const sig = createHmac('sha256', secret)
    .update(`${timestampSeconds}.${payload}`, 'utf8')
    .digest('hex');
  return `t=${timestampSeconds},v1=${sig}`;
}
