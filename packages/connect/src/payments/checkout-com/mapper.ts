/**
 * Pure mappers and `Cko-Signature` HMAC-SHA256 webhook verification for Checkout.com v1.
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
import type { CheckoutComConfig } from './config.js';
import type {
  CheckoutActionAcceptedResponse,
  CheckoutCaptureRequest,
  CheckoutErrorResponse,
  CheckoutPaymentLinkRequest,
  CheckoutPaymentRequest,
  CheckoutPaymentResponse,
  CheckoutPaymentStatus,
  CheckoutRefundRequest,
  CheckoutVoidRequest,
  CheckoutWebhookEventEnvelope,
} from './types.js';

export function mapCheckoutPaymentStatus(status: CheckoutPaymentStatus): PaymentTransactionStatus {
  switch (status) {
    case 'Authorized':
    case 'Card Verified':
      return 'authorized';
    case 'Captured':
    case 'Partially Captured':
    case 'Paid':
      return 'captured';
    case 'Voided':
    case 'Canceled':
      return 'voided';
    case 'Refunded':
    case 'Partially Refunded':
      return 'refunded';
    case 'Declined':
      return 'declined';
    case 'Expired':
      return 'failed';
    case 'Pending':
    case 'Retry Scheduled':
      return 'pending';
  }
}

export function buildCheckoutPaymentRequest(
  request: PaymentAuthorizeRequest,
  config: CheckoutComConfig,
): CheckoutPaymentRequest {
  const tokenId = request.token.tokenId;
  const source = tokenId.startsWith('src_')
    ? { type: 'id' as const, id: tokenId }
    : { type: 'token' as const, token: tokenId };
  return {
    source,
    amount: toMinorUnits(request.amount),
    currency: request.amount.currency.toUpperCase(),
    capture: false,
    ...(request.bookingRef
      ? { reference: request.bookingRef }
      : { reference: request.idempotencyKey }),
    ...(request.description ? { description: request.description } : {}),
    ...(config.processingChannelId ? { processing_channel_id: config.processingChannelId } : {}),
  };
}

export function buildCheckoutCaptureRequest(
  request: PaymentCaptureRequest,
): CheckoutCaptureRequest {
  return {
    ...(request.amount ? { amount: toMinorUnits(request.amount) } : {}),
    reference: request.idempotencyKey,
  };
}

export function buildCheckoutVoidRequest(request: PaymentVoidRequest): CheckoutVoidRequest {
  return {
    reference: request.idempotencyKey,
  };
}

export function buildCheckoutRefundRequest(request: PaymentRefundRequest): CheckoutRefundRequest {
  return {
    amount: toMinorUnits(request.amount),
    reference: request.idempotencyKey,
  };
}

export function buildCheckoutPaymentLinkRequest(
  bookingId: string,
  amount: MoneyAmount,
  config: CheckoutComConfig,
): CheckoutPaymentLinkRequest {
  return {
    amount: toMinorUnits(amount),
    currency: amount.currency.toUpperCase(),
    reference: bookingId,
    description: `Booking ${bookingId}`,
    capture: false,
    billing: {
      address: {
        country: (config.defaultBillingCountry ?? 'US').toUpperCase(),
      },
    },
    ...(config.processingChannelId ? { processing_channel_id: config.processingChannelId } : {}),
  };
}

export function mapCheckoutPaymentResponse(
  response: CheckoutPaymentResponse,
  requestedAmount: MoneyAmount,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  const money =
    response.amount !== undefined && response.currency
      ? fromMinorUnits(response.amount, response.currency)
      : requestedAmount;
  return {
    transactionId: response.id,
    authorizationId: response.id,
    status: mapCheckoutPaymentStatus(response.status),
    amount: money,
    ...(response.response_summary && response.approved === false
      ? { declineReason: response.response_summary }
      : {}),
    timestamp: response.processed_on ?? timestamp,
  };
}

// TODO: DOMAIN_QUESTION: [Other] Confirm Checkout.com asynchronous HTTP 202 action finality semantics (captures/voids/refunds return action_id before webhook confirmation) for PaymentTransactionStatus reconciliation.
export function mapCheckoutActionResult(
  paymentId: string,
  action: CheckoutActionAcceptedResponse,
  status: 'captured' | 'voided' | 'refunded',
  amount: MoneyAmount,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  return {
    transactionId: paymentId,
    authorizationId: action.action_id,
    status,
    amount,
    timestamp,
  };
}

export function extractCheckoutErrorMessage(status: number, body: unknown): string {
  const err = body as CheckoutErrorResponse | undefined;
  if (err?.error_type || err?.error_codes?.length) {
    const codes = err.error_codes?.length ? ` [${err.error_codes.join(', ')}]` : '';
    return `Checkout.com HTTP ${status}: ${err.error_type ?? 'error'}${codes}`;
  }
  return `Checkout.com HTTP ${status}`;
}

function mapCheckoutWebhookType(ckoType: string): PaymentWebhookEvent['type'] | undefined {
  switch (ckoType) {
    case 'payment_approved':
      return 'payment.authorized';
    case 'payment_captured':
      return 'payment.captured';
    case 'payment_voided':
      return 'payment.voided';
    case 'payment_refunded':
      return 'payment.refunded';
    case 'payment_declined':
    case 'payment_canceled':
    case 'payment_expired':
    case 'payment_capture_declined':
      return 'payment.failed';
    default:
      return undefined;
  }
}

/**
 * Verify a Checkout.com webhook payload using the `Cko-Signature` hex HMAC-SHA256 header.
 */
export function verifyCheckoutWebhookSignature(
  input: PaymentWebhookVerificationInput,
): PaymentWebhookVerificationResult {
  const raw =
    typeof input.payload === 'string' ? input.payload : Buffer.from(input.payload).toString('utf8');
  const expected = createHmac('sha256', input.secret).update(raw, 'utf8').digest('hex');

  if (!safeEqualHex(input.signature, expected)) {
    return { valid: false, reason: 'Invalid Checkout.com Cko-Signature HMAC' };
  }

  try {
    const evt = JSON.parse(raw) as CheckoutWebhookEventEnvelope;
    if (!evt.id || !evt.type) {
      return { valid: false, reason: 'Checkout.com webhook event missing id or type' };
    }
    const mappedType = mapCheckoutWebhookType(evt.type);
    if (!mappedType) {
      return { valid: false, reason: `Unsupported Checkout.com webhook event type: ${evt.type}` };
    }
    const txId = evt.data?.payment_id ?? evt.data?.id ?? '';
    if (!txId) {
      return { valid: false, reason: 'Checkout.com webhook event missing payment reference' };
    }
    return {
      valid: true,
      event: {
        eventId: evt.id,
        type: mappedType,
        transactionId: txId,
        ...(evt.data?.reference ? { bookingId: evt.data.reference } : {}),
        timestamp: evt.created_on ?? new Date(0).toISOString(),
      },
    };
  } catch {
    return { valid: false, reason: 'Checkout.com webhook payload is not valid JSON' };
  }
}

export function signCheckoutWebhook(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}
