/**
 * Pure mappers and HMAC-SHA256 webhook verification for WEX EnCompass REST API v1.
 */

import { createHmac } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { MoneyPathError } from '@otaip/core';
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
import { getCurrencyExponent, safeEqualHex } from '../shared.js';
import type { WexVccConfig } from './config.js';
import type {
  WexErrorMessage,
  WexPurchaseLogRequest,
  WexPurchaseLogResponse,
  WexPurchaseLogStatus,
} from './types.js';

export function mapWexStatus(status: WexPurchaseLogStatus | undefined): PaymentTransactionStatus {
  switch (status) {
    case 'open':
      return 'authorized';
    case 'reconciled':
      return 'captured';
    case 'closed':
    case 'expired':
      return 'voided';
    case 'rejected':
      return 'declined';
    case 'error':
      return 'failed';
    case 'pending':
    default:
      return 'pending';
  }
}

function toWexDecimalNumber(money: MoneyAmount): number {
  let d: Decimal;
  try {
    d = new Decimal(money.amount);
  } catch {
    throw new MoneyPathError(`Invalid decimal amount '${money.amount}'`);
  }
  if (!d.isFinite() || d.lt(0)) {
    throw new MoneyPathError(`Amount must be a non-negative finite number: '${money.amount}'`);
  }
  return d.toNumber();
}

function fromWexDecimalNumber(amount: number | undefined, currency: string): MoneyAmount {
  const exp = getCurrencyExponent(currency);
  const formatted = new Decimal(amount ?? 0).toFixed(exp);
  return { amount: formatted, currency: currency.toUpperCase() };
}

export function buildWexCreatePurchaseLog(
  request: PaymentAuthorizeRequest,
  config: WexVccConfig,
): WexPurchaseLogRequest {
  const amountNum = toWexDecimalNumber(request.amount);
  const udf: string[] = [];
  if (request.bookingRef) udf.push(`booking_ref:${request.bookingRef}`);
  if (request.token.tokenId) udf.push(`token_ref:${request.token.tokenId}`);
  return {
    ...(config.cardAccountId ? { card_account_id: config.cardAccountId } : {}),
    ...(config.poolName ? { pool_name: config.poolName } : {}),
    amount: amountNum,
    currency: request.amount.currency.toUpperCase(),
    credit_limit: amountNum,
    idempotency_key: request.idempotencyKey,
    ...(udf.length > 0 ? { user_defined_fields: udf } : {}),
  };
}

// TODO: DOMAIN_QUESTION: [Other] Confirm WEX EnCompass B2B VCC capture/settlement and refund lifecycle semantics (merchant-initiated settlement vs purchase-log status updates, partial credit handling) from partner documentation.
export function buildWexCapturePatch(request: PaymentCaptureRequest): WexPurchaseLogRequest {
  return {
    payment_status: 'reconciled',
    ...(request.amount ? { amount: toWexDecimalNumber(request.amount) } : {}),
    idempotency_key: request.idempotencyKey,
  };
}

export function buildWexVoidPatch(request: PaymentVoidRequest): WexPurchaseLogRequest {
  return {
    payment_status: 'closed',
    idempotency_key: request.idempotencyKey,
    ...(request.reason ? { user_defined_fields: [`void_reason:${request.reason}`] } : {}),
  };
}

export function buildWexRefundPatch(request: PaymentRefundRequest): WexPurchaseLogRequest {
  return {
    payment_status: 'closed',
    amount: toWexDecimalNumber(request.amount),
    idempotency_key: request.idempotencyKey,
    ...(request.reason ? { user_defined_fields: [`refund_reason:${request.reason}`] } : {}),
  };
}

export function mapWexPurchaseLogToResult(
  log: WexPurchaseLogResponse,
  fallbackAmount: MoneyAmount,
  statusOverride?: PaymentTransactionStatus,
  timestamp = new Date().toISOString(),
): PaymentTransactionResult {
  const currency = log.currency ?? fallbackAmount.currency;
  const amount =
    log.amount !== undefined ? fromWexDecimalNumber(log.amount, currency) : fallbackAmount;
  const status = statusOverride ?? mapWexStatus(log.payment_status);
  return {
    transactionId: log.id,
    authorizationId: log.id,
    status,
    amount,
    ...(log.detailed_response_message && (status === 'declined' || status === 'failed')
      ? { declineReason: log.detailed_response_message }
      : {}),
    timestamp: log.modified_date ?? log.created_date ?? timestamp,
  };
}

export function extractWexErrorMessage(status: number, body: unknown): string {
  const err = body as WexErrorMessage | undefined;
  if (err?.detailed_response_message) {
    return `WEX HTTP ${status}: ${err.detailed_response_message}`;
  }
  return `WEX HTTP ${status}`;
}

/**
 * Verify a WEX webhook payload using HMAC-SHA256 (`sha256=<hex>` or raw `<hex>`).
 *
 * TODO: DOMAIN_QUESTION: [Other] Confirm WEX EnCompass webhook signature header name and canonical signing algorithm from partner documentation.
 */
export function verifyWexWebhookSignature(
  input: PaymentWebhookVerificationInput,
): PaymentWebhookVerificationResult {
  const raw =
    typeof input.payload === 'string' ? input.payload : Buffer.from(input.payload).toString('utf8');
  const expected = createHmac('sha256', input.secret).update(raw, 'utf8').digest('hex');
  const supplied = input.signature.replace(/^sha256=/, '');

  if (!safeEqualHex(supplied, expected)) {
    return { valid: false, reason: 'Invalid WEX webhook HMAC signature' };
  }

  try {
    const event = JSON.parse(raw) as PaymentWebhookEvent;
    if (!event.eventId || !event.type || !event.transactionId) {
      return { valid: false, reason: 'WEX webhook event missing required fields' };
    }
    return { valid: true, event };
  } catch {
    return { valid: false, reason: 'WEX webhook payload is not valid JSON' };
  }
}
