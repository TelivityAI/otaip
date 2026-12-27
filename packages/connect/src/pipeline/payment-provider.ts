/**
 * PaymentProviderAdapter — PCI-safe token-only PSP bridge contract.
 *
 * Raw PAN / CVV / track data must never enter OTAIP payment payloads.
 * Callers pass tokenized references issued by their PCI-compliant PSP vault.
 */

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isLuhnValid, MoneyPathError } from '@otaip/core';
import type { MoneyAmount } from '../types.js';

export type PaymentTransactionStatus =
  | 'authorized'
  | 'captured'
  | 'voided'
  | 'refunded'
  | 'pending'
  | 'declined'
  | 'failed';

/** Tokenized payment reference — never raw card numbers or CVV. */
export interface PaymentToken {
  /** Opaque PSP token ID (e.g. `pm_tok_...`). */
  readonly tokenId: string;
  /** Optional card scheme label for display/audit (e.g. 'VI', 'MC'). */
  readonly cardBrand?: string;
  /** Optional last four digits for display/reconciliation. */
  readonly lastFour?: string;
  /** Optional PSP customer reference ID. */
  readonly customerRef?: string;
}

export interface PaymentAuthorizeRequest {
  readonly idempotencyKey: string;
  readonly amount: MoneyAmount;
  readonly token: PaymentToken;
  readonly bookingRef?: string;
  readonly description?: string;
}

export interface PaymentCaptureRequest {
  readonly idempotencyKey: string;
  readonly authorizationId: string;
  readonly amount?: MoneyAmount;
}

export interface PaymentVoidRequest {
  readonly idempotencyKey: string;
  readonly authorizationId: string;
  readonly reason?: string;
}

export interface PaymentRefundRequest {
  readonly idempotencyKey: string;
  readonly transactionId: string;
  readonly amount: MoneyAmount;
  readonly reason?: string;
}

export interface PaymentTransactionResult {
  readonly transactionId: string;
  readonly status: PaymentTransactionStatus;
  readonly amount: MoneyAmount;
  readonly authorizationId?: string;
  readonly declineReason?: string;
  readonly timestamp: string;
}

export interface PaymentLinkResult {
  readonly paymentId: string;
  readonly paymentLink: string;
  readonly status: 'pending' | 'authorized' | 'captured' | 'failed';
  readonly expiresAt?: string;
}

export interface PaymentWebhookVerificationInput {
  readonly payload: string | Uint8Array;
  readonly signature: string;
  readonly secret: string;
}

export interface PaymentWebhookEvent {
  readonly eventId: string;
  readonly type:
    | 'payment.authorized'
    | 'payment.captured'
    | 'payment.voided'
    | 'payment.refunded'
    | 'payment.failed';
  readonly transactionId: string;
  readonly bookingId?: string;
  readonly timestamp: string;
}

export interface PaymentWebhookVerificationResult {
  readonly valid: boolean;
  readonly event?: PaymentWebhookEvent;
  readonly reason?: string;
}

export interface PaymentProviderAdapter {
  readonly providerId: string;

  authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult>;
  capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult>;
  void(request: PaymentVoidRequest): Promise<PaymentTransactionResult>;
  refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult>;
  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult;

  /** Optional redirect/link handoff support. */
  createPaymentLink?(
    bookingId: string,
    amount: MoneyAmount,
    idempotencyKey: string,
  ): Promise<PaymentLinkResult>;
  getPaymentStatus?(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }>;
}

const PAN_CANDIDATE_RE = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;

const FORBIDDEN_RAW_CARD_KEYS = new Set([
  'pan',
  'cardnumber',
  'cardno',
  'primaryaccountnumber',
  'ccnumber',
  'cvv',
  'cvv2',
  'cvc',
  'cvc2',
  'securitycode',
  'track1',
  'track2',
]);

export class PciPayloadViolationError extends MoneyPathError {
  constructor(message: string) {
    super(message);
    this.name = 'PciPayloadViolationError';
  }
}

/**
 * Reject any payload containing raw card-number fields or Luhn-valid PAN digits.
 */
export function assertTokenOnlyPayload(value: unknown, path = 'payment'): void {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    const matches = value.match(PAN_CANDIDATE_RE);
    if (matches?.some((m) => isLuhnValid(m))) {
      throw new PciPayloadViolationError(
        `Raw PAN-like digit sequence rejected at '${path}' — use PSP tokens only`,
      );
    }
    return;
  }
  if (typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertTokenOnlyPayload(value[i], `${path}[${i}]`);
    }
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (FORBIDDEN_RAW_CARD_KEYS.has(norm) && v !== undefined && v !== null && v !== '') {
      throw new PciPayloadViolationError(
        `Forbidden raw card field '${k}' rejected at '${path}.${k}' — use PSP tokens only`,
      );
    }
    assertTokenOnlyPayload(v, `${path}.${k}`);
  }
}

export interface MockPaymentProviderOptions {
  readonly providerId?: string;
  /** Optional clock override. */
  readonly now?: () => Date;
  /** Optional fault injection hook keyed by operation name. */
  readonly onOperation?: (
    operation: 'authorize' | 'capture' | 'void' | 'refund',
    idempotencyKey: string,
  ) => void;
}

/**
 * Deterministic in-memory reference PSP adapter for tests, sandboxes, and demos.
 * Supports idempotent authorize/capture/void/refund and HMAC-SHA256 webhook verification.
 */
export class MockPaymentProviderAdapter implements PaymentProviderAdapter {
  readonly providerId: string;
  private readonly now: () => Date;
  private readonly onOperation?: MockPaymentProviderOptions['onOperation'];
  private readonly transactions = new Map<string, PaymentTransactionResult>();
  private readonly byIdempotencyKey = new Map<string, PaymentTransactionResult>();
  private readonly links = new Map<string, PaymentLinkResult>();

  constructor(options?: MockPaymentProviderOptions) {
    this.providerId = options?.providerId ?? 'mock-psp';
    this.now = options?.now ?? ((): Date => new Date());
    this.onOperation = options?.onOperation;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    this.onOperation?.('authorize', request.idempotencyKey);

    const existing = this.byIdempotencyKey.get(`auth:${request.idempotencyKey}`);
    if (existing) return existing;

    const id = `auth_${randomUUID().slice(0, 12)}`;
    const result: PaymentTransactionResult = {
      transactionId: id,
      authorizationId: id,
      status: 'authorized',
      amount: request.amount,
      timestamp: this.now().toISOString(),
    };
    this.transactions.set(id, result);
    this.byIdempotencyKey.set(`auth:${request.idempotencyKey}`, result);
    return result;
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    this.onOperation?.('capture', request.idempotencyKey);

    const existing = this.byIdempotencyKey.get(`cap:${request.idempotencyKey}`);
    if (existing) return existing;

    const auth = this.transactions.get(request.authorizationId);
    if (!auth) {
      throw new MoneyPathError(`Authorization not found: ${request.authorizationId}`);
    }
    if (auth.status === 'voided') {
      throw new MoneyPathError(`Cannot capture voided authorization: ${request.authorizationId}`);
    }

    const id = `cap_${randomUUID().slice(0, 12)}`;
    const result: PaymentTransactionResult = {
      transactionId: id,
      authorizationId: request.authorizationId,
      status: 'captured',
      amount: request.amount ?? auth.amount,
      timestamp: this.now().toISOString(),
    };
    this.transactions.set(id, result);
    this.byIdempotencyKey.set(`cap:${request.idempotencyKey}`, result);
    return result;
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    this.onOperation?.('void', request.idempotencyKey);

    const existing = this.byIdempotencyKey.get(`void:${request.idempotencyKey}`);
    if (existing) return existing;

    const auth = this.transactions.get(request.authorizationId);
    if (!auth) {
      throw new MoneyPathError(`Authorization not found: ${request.authorizationId}`);
    }

    const result: PaymentTransactionResult = {
      transactionId: `void_${randomUUID().slice(0, 12)}`,
      authorizationId: request.authorizationId,
      status: 'voided',
      amount: auth.amount,
      timestamp: this.now().toISOString(),
    };
    this.transactions.set(request.authorizationId, { ...auth, status: 'voided' });
    this.byIdempotencyKey.set(`void:${request.idempotencyKey}`, result);
    return result;
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    this.onOperation?.('refund', request.idempotencyKey);

    const existing = this.byIdempotencyKey.get(`ref:${request.idempotencyKey}`);
    if (existing) return existing;

    const orig = this.transactions.get(request.transactionId);
    if (!orig) {
      throw new MoneyPathError(`Transaction not found: ${request.transactionId}`);
    }

    const result: PaymentTransactionResult = {
      transactionId: `ref_${randomUUID().slice(0, 12)}`,
      ...(orig.authorizationId !== undefined ? { authorizationId: orig.authorizationId } : {}),
      status: 'refunded',
      amount: request.amount,
      timestamp: this.now().toISOString(),
    };
    this.byIdempotencyKey.set(`ref:${request.idempotencyKey}`, result);
    return result;
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    const raw =
      typeof input.payload === 'string'
        ? input.payload
        : Buffer.from(input.payload).toString('utf8');
    const expected = createHmac('sha256', input.secret).update(raw).digest('hex');
    const supplied = input.signature.replace(/^sha256=/, '');
    const a = Buffer.from(supplied, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { valid: false, reason: 'Invalid webhook HMAC signature' };
    }
    try {
      const event = JSON.parse(raw) as PaymentWebhookEvent;
      if (!event.eventId || !event.type || !event.transactionId) {
        return { valid: false, reason: 'Webhook event missing required fields' };
      }
      return { valid: true, event };
    } catch {
      return { valid: false, reason: 'Webhook payload is not valid JSON' };
    }
  }

  async createPaymentLink(
    bookingId: string,
    _amount: MoneyAmount,
    _idempotencyKey: string,
  ): Promise<PaymentLinkResult> {
    const paymentId = `link_${bookingId}`;
    const existing = this.links.get(paymentId);
    if (existing) return existing;
    const link: PaymentLinkResult = {
      paymentId,
      paymentLink: `https://pay.example.invalid/${paymentId}`,
      status: 'pending',
    };
    this.links.set(paymentId, link);
    return link;
  }

  async getPaymentStatus(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }> {
    const link = this.links.get(paymentId);
    if (!link) {
      return { paymentId, status: 'failed' };
    }
    if (link.status === 'captured' || link.status === 'authorized') {
      return { paymentId, status: link.status, completedAt: this.now().toISOString() };
    }
    return { paymentId, status: link.status };
  }

  /** Helper for tests/demos to transition a created payment link status. */
  setLinkStatus(
    bookingId: string,
    status: 'pending' | 'authorized' | 'captured' | 'failed',
  ): void {
    const paymentId = `link_${bookingId}`;
    const existing = this.links.get(paymentId);
    if (existing) {
      this.links.set(paymentId, { ...existing, status });
    }
  }
}

/** Sign a webhook payload with HMAC-SHA256 (matching MockPaymentProviderAdapter). */
export function signPaymentWebhook(payload: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
}
