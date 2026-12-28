/**
 * Pure mappers and Adyen HMAC-SHA256 webhook verification (`CheckoutService-v72`).
 */

import { createHmac } from 'node:crypto';
import type {
  PaymentAuthorizeRequest,
  PaymentCaptureRequest,
  PaymentLinkResult,
  PaymentRefundRequest,
  PaymentTransactionResult,
  PaymentTransactionStatus,
  PaymentVoidRequest,
  PaymentWebhookEvent,
  PaymentWebhookVerificationInput,
  PaymentWebhookVerificationResult,
} from '../../pipeline/payment-provider.js';
import type { MoneyAmount } from '../../types.js';
import { fromMinorUnits, safeEqualStrings, toMinorUnits } from '../shared.js';
import type { AdyenConfig } from './config.js';
import type {
  AdyenCancelRequest,
  AdyenCancelResponse,
  AdyenCaptureRequest,
  AdyenCaptureResponse,
  AdyenNotificationRequestItem,
  AdyenPaymentLinkRequest,
  AdyenPaymentLinkStatus,
  AdyenPaymentRequest,
  AdyenPaymentResponse,
  AdyenRefundRequest,
  AdyenRefundResponse,
  AdyenResultCode,
  AdyenServiceError,
  AdyenWebhookEnvelope,
} from './types.js';

export function mapAdyenResultCode(code: AdyenResultCode | undefined): PaymentTransactionStatus {
  switch (code) {
    case 'Authorised':
    case 'PartiallyAuthorised':
      return 'authorized';
    case 'Success':
      return 'captured';
    case 'Cancelled':
      return 'voided';
    case 'Refused':
      return 'declined';
    case 'Error':
      return 'failed';
    case 'Pending':
    case 'Received':
    case 'RedirectShopper':
    case 'IdentifyShopper':
    case 'ChallengeShopper':
    case 'PresentToShopper':
    case 'AuthenticationFinished':
    case 'AuthenticationNotRequired':
    default:
      return 'pending';
  }
}

export function mapAdyenPaymentLinkStatus(
  status: AdyenPaymentLinkStatus,
): PaymentLinkResult['status'] {
  switch (status) {
    case 'completed':
    case 'paid':
      return 'captured';
    case 'expired':
      return 'failed';
    case 'active':
    case 'paymentPending':
      return 'pending';
  }
}

export function mapAdyenLinkStatusToTransaction(
  status: AdyenPaymentLinkStatus,
): PaymentTransactionStatus {
  switch (status) {
    case 'completed':
    case 'paid':
      return 'captured';
    case 'expired':
      return 'failed';
    case 'active':
    case 'paymentPending':
      return 'pending';
  }
}

export function buildAdyenPaymentRequest(
  request: PaymentAuthorizeRequest,
  config: AdyenConfig,
): AdyenPaymentRequest {
  return {
    amount: {
      currency: request.amount.currency.toUpperCase(),
      value: toMinorUnits(request.amount),
    },
    merchantAccount: config.merchantAccount,
    paymentMethod: {
      type: 'scheme',
      storedPaymentMethodId: request.token.tokenId,
    },
    reference: request.bookingRef ?? request.idempotencyKey,
    returnUrl: config.returnUrl,
    ...(config.captureDelayHours !== undefined
      ? { captureDelayHours: config.captureDelayHours }
      : {}),
    ...(request.description ? { additionalData: { description: request.description } } : {}),
  };
}

export function buildAdyenCaptureRequest(
  request: PaymentCaptureRequest,
  config: AdyenConfig,
  fallbackAmount?: MoneyAmount,
): AdyenCaptureRequest {
  const money = request.amount ?? fallbackAmount;
  if (!money) {
    throw new Error('Adyen capture requires an explicit amount (CheckoutService-v72)');
  }
  return {
    merchantAccount: config.merchantAccount,
    amount: {
      currency: money.currency.toUpperCase(),
      value: toMinorUnits(money),
    },
    reference: request.idempotencyKey,
  };
}

export function buildAdyenCancelRequest(
  request: PaymentVoidRequest,
  config: AdyenConfig,
): AdyenCancelRequest {
  return {
    merchantAccount: config.merchantAccount,
    reference: request.idempotencyKey,
  };
}

export function buildAdyenRefundRequest(
  request: PaymentRefundRequest,
  config: AdyenConfig,
): AdyenRefundRequest {
  return {
    merchantAccount: config.merchantAccount,
    amount: {
      currency: request.amount.currency.toUpperCase(),
      value: toMinorUnits(request.amount),
    },
    reference: request.idempotencyKey,
  };
}

export function buildAdyenPaymentLinkRequest(
  bookingId: string,
  amount: MoneyAmount,
  config: AdyenConfig,
): AdyenPaymentLinkRequest {
  return {
    merchantAccount: config.merchantAccount,
    amount: {
      currency: amount.currency.toUpperCase(),
      value: toMinorUnits(amount),
    },
    reference: bookingId,
    returnUrl: config.returnUrl,
    ...(config.captureDelayHours !== undefined
      ? { captureDelayHours: config.captureDelayHours }
      : {}),
  };
}

export function mapAdyenPaymentResponse(
  response: AdyenPaymentResponse,
  requestedAmount: MoneyAmount,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  const id = response.pspReference ?? '';
  return {
    transactionId: id,
    ...(id ? { authorizationId: id } : {}),
    status: mapAdyenResultCode(response.resultCode),
    amount: response.amount
      ? fromMinorUnits(response.amount.value, response.amount.currency)
      : requestedAmount,
    ...(response.refusalReason ? { declineReason: response.refusalReason } : {}),
    timestamp,
  };
}

// TODO: DOMAIN_QUESTION: [Other] Confirm Adyen asynchronous modification finality semantics (CheckoutService-v72 returns status 'received' before CAPTURE/CANCELLATION/REFUND webhook) for PaymentTransactionStatus reconciliation.
export function mapAdyenCaptureResponse(
  response: AdyenCaptureResponse,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  return {
    transactionId: response.paymentPspReference,
    authorizationId: response.pspReference,
    status: 'captured',
    amount: fromMinorUnits(response.amount.value, response.amount.currency),
    timestamp,
  };
}

export function mapAdyenCancelResponse(
  response: AdyenCancelResponse,
  fallbackAmount: MoneyAmount,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  return {
    transactionId: response.pspReference,
    authorizationId: response.paymentPspReference,
    status: 'voided',
    amount: fallbackAmount,
    timestamp,
  };
}

export function mapAdyenRefundResponse(
  response: AdyenRefundResponse,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  return {
    transactionId: response.pspReference,
    authorizationId: response.paymentPspReference,
    status: 'refunded',
    amount: fromMinorUnits(response.amount.value, response.amount.currency),
    timestamp,
  };
}

export function extractAdyenErrorMessage(status: number, body: unknown): string {
  const err = body as AdyenServiceError | undefined;
  if (err?.message) {
    const codePart = err.errorCode ? ` (${err.errorCode})` : '';
    return `Adyen HTTP ${status}${codePart}: ${err.message}`;
  }
  return `Adyen HTTP ${status}`;
}

function escapeAdyenHmacValue(val: string | number | undefined): string {
  if (val === undefined || val === null) return '';
  return String(val).replaceAll('\\', '\\\\').replaceAll(':', '\\:');
}

/**
 * Compute Adyen's canonical colon-separated signing string for a `NotificationRequestItem`.
 */
export function buildAdyenSigningString(item: AdyenNotificationRequestItem): string {
  return [
    item.pspReference,
    item.originalReference,
    item.merchantAccountCode,
    item.merchantReference,
    item.amount?.value,
    item.amount?.currency,
    item.eventCode,
    item.success,
  ]
    .map(escapeAdyenHmacValue)
    .join(':');
}

function decodeAdyenHmacKey(secret: string): Buffer | null {
  const clean = secret.trim();
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return null;
  }
  return Buffer.from(clean, 'hex');
}

export function computeAdyenHmacSignature(
  item: AdyenNotificationRequestItem,
  hexSecret: string,
): string | null {
  const keyBytes = decodeAdyenHmacKey(hexSecret);
  if (!keyBytes) return null;
  const signingString = buildAdyenSigningString(item);
  return createHmac('sha256', keyBytes).update(signingString, 'utf8').digest('base64');
}

function mapAdyenEventCode(
  eventCode: string | undefined,
  success: string | undefined,
): PaymentWebhookEvent['type'] | undefined {
  const isSuccess = success === 'true';
  switch (eventCode) {
    case 'AUTHORISATION':
      return isSuccess ? 'payment.authorized' : 'payment.failed';
    case 'CAPTURE':
      return isSuccess ? 'payment.captured' : 'payment.failed';
    case 'CANCELLATION':
    case 'CANCEL_OR_REFUND':
      return isSuccess ? 'payment.voided' : 'payment.failed';
    case 'REFUND':
      return isSuccess ? 'payment.refunded' : 'payment.failed';
    default:
      return undefined;
  }
}

/**
 * Verify an Adyen webhook notification JSON payload using Adyen's base64 HMAC-SHA256 spec.
 */
export function verifyAdyenWebhookSignature(
  input: PaymentWebhookVerificationInput,
): PaymentWebhookVerificationResult {
  const raw =
    typeof input.payload === 'string' ? input.payload : Buffer.from(input.payload).toString('utf8');

  let envelope: AdyenWebhookEnvelope;
  try {
    envelope = JSON.parse(raw) as AdyenWebhookEnvelope;
  } catch {
    return { valid: false, reason: 'Adyen webhook payload is not valid JSON' };
  }

  const item = envelope.notificationItems?.[0]?.NotificationRequestItem;
  if (!item) {
    return { valid: false, reason: 'Adyen webhook missing NotificationRequestItem' };
  }

  const suppliedSig = input.signature || item.additionalData?.hmacSignature || '';
  if (!suppliedSig) {
    return { valid: false, reason: 'Adyen webhook missing HMAC signature' };
  }

  const expected = computeAdyenHmacSignature(item, input.secret);
  if (!expected) {
    return { valid: false, reason: 'Adyen webhook secret must be a valid hex-encoded HMAC key' };
  }

  if (!safeEqualStrings(suppliedSig, expected)) {
    return { valid: false, reason: 'Invalid Adyen webhook HMAC signature' };
  }

  // Also ensure embedded hmacSignature (if present) agrees with input.signature.
  if (
    item.additionalData?.hmacSignature &&
    input.signature &&
    !safeEqualStrings(item.additionalData.hmacSignature, expected)
  ) {
    return { valid: false, reason: 'Embedded Adyen hmacSignature does not match payload' };
  }

  const mappedType = mapAdyenEventCode(item.eventCode, item.success);
  if (!mappedType) {
    return { valid: false, reason: `Unsupported Adyen eventCode: ${String(item.eventCode)}` };
  }
  if (!item.pspReference) {
    return { valid: false, reason: 'Adyen webhook missing pspReference' };
  }

  return {
    valid: true,
    event: {
      eventId: `${item.pspReference}:${item.eventCode ?? 'EVENT'}`,
      type: mappedType,
      transactionId: item.pspReference,
      ...(item.merchantReference ? { bookingId: item.merchantReference } : {}),
      timestamp: item.eventDate ?? new Date(0).toISOString(),
    },
  };
}
