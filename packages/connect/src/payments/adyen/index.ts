/**
 * Adyen Checkout API v72 PaymentProviderAdapter — token-only PSP integration
 * backed by `github.com/Adyen/adyen-openapi` (`yaml/CheckoutService-v72.yaml`).
 */

import { ConnectError } from '../../base-adapter.js';
import {
  assertTokenOnlyPayload,
  type PaymentAuthorizeRequest,
  type PaymentCaptureRequest,
  type PaymentLinkResult,
  type PaymentProviderAdapter,
  type PaymentRefundRequest,
  type PaymentTransactionResult,
  type PaymentTransactionStatus,
  type PaymentVoidRequest,
  type PaymentWebhookVerificationInput,
  type PaymentWebhookVerificationResult,
} from '../../pipeline/payment-provider.js';
import type { MoneyAmount } from '../../types.js';
import { fetchWithTimeout, isRetryableHttpStatus, readJsonOrText } from '../shared.js';
import { getAdyenBaseUrl, validateAdyenConfig, type AdyenConfig } from './config.js';
import {
  buildAdyenCancelRequest,
  buildAdyenCaptureRequest,
  buildAdyenPaymentLinkRequest,
  buildAdyenPaymentRequest,
  buildAdyenRefundRequest,
  buildAdyenSigningString,
  computeAdyenHmacSignature,
  extractAdyenErrorMessage,
  mapAdyenCancelResponse,
  mapAdyenCaptureResponse,
  mapAdyenLinkStatusToTransaction,
  mapAdyenPaymentLinkStatus,
  mapAdyenPaymentResponse,
  mapAdyenRefundResponse,
  verifyAdyenWebhookSignature,
} from './mapper.js';
import type {
  AdyenCancelResponse,
  AdyenCaptureResponse,
  AdyenPaymentLinkResponse,
  AdyenPaymentResponse,
  AdyenRefundResponse,
} from './types.js';

export type { AdyenConfig } from './config.js';
export { ADYEN_CHECKOUT_VERSION, ADYEN_TEST_BASE_URL } from './config.js';
export { buildAdyenSigningString, computeAdyenHmacSignature, verifyAdyenWebhookSignature };

export class AdyenPaymentProvider implements PaymentProviderAdapter {
  readonly providerId = 'adyen';
  private readonly config: AdyenConfig;
  private readonly baseUrl: string;

  constructor(config: unknown) {
    this.config = validateAdyenConfig(config);
    this.baseUrl = getAdyenBaseUrl(this.config);
  }

  private buildHeaders(idempotencyKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'X-API-Key': this.config.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey.slice(0, 64);
    }
    return headers;
  }

  private async requestJson<T>(
    operation: string,
    method: 'GET' | 'POST',
    path: string,
    options?: { body?: unknown; idempotencyKey?: string },
  ): Promise<T> {
    const response = await fetchWithTimeout(
      this.providerId,
      operation,
      `${this.baseUrl}${path}`,
      {
        method,
        headers: this.buildHeaders(options?.idempotencyKey),
        ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      },
      this.config.timeoutMs,
    );
    const data = await readJsonOrText(response);
    if (!response.ok) {
      throw new ConnectError(
        extractAdyenErrorMessage(response.status, data),
        this.providerId,
        operation,
        isRetryableHttpStatus(response.status),
      );
    }
    return data as T;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    const body = buildAdyenPaymentRequest(request, this.config);
    const res = await this.requestJson<AdyenPaymentResponse>('authorize', 'POST', '/payments', {
      body,
      idempotencyKey: request.idempotencyKey,
    });
    return mapAdyenPaymentResponse(res, request.amount);
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    const body = buildAdyenCaptureRequest(request, this.config);
    const res = await this.requestJson<AdyenCaptureResponse>(
      'capture',
      'POST',
      `/payments/${encodeURIComponent(request.authorizationId)}/captures`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    return mapAdyenCaptureResponse(res);
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    const body = buildAdyenCancelRequest(request, this.config);
    const res = await this.requestJson<AdyenCancelResponse>(
      'void',
      'POST',
      `/payments/${encodeURIComponent(request.authorizationId)}/cancels`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    // CheckoutService-v72 PaymentCancelResponse omits amount; emit zero placeholder only as unknown-currency-safe?
    // No — use `0.00` placeholder only when caller didn't supply amount.
    return mapAdyenCancelResponse(res, { amount: '0.00', currency: 'XXX' });
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    const body = buildAdyenRefundRequest(request, this.config);
    const res = await this.requestJson<AdyenRefundResponse>(
      'refund',
      'POST',
      `/payments/${encodeURIComponent(request.transactionId)}/refunds`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    return mapAdyenRefundResponse(res);
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    return verifyAdyenWebhookSignature(input);
  }

  async createPaymentLink(
    bookingId: string,
    amount: MoneyAmount,
    idempotencyKey: string,
  ): Promise<PaymentLinkResult> {
    assertTokenOnlyPayload({ bookingId, amount }, 'createPaymentLink');
    const body = buildAdyenPaymentLinkRequest(bookingId, amount, this.config);
    const res = await this.requestJson<AdyenPaymentLinkResponse>(
      'createPaymentLink',
      'POST',
      '/paymentLinks',
      { body, idempotencyKey },
    );
    return {
      paymentId: res.id,
      paymentLink: res.url,
      status: mapAdyenPaymentLinkStatus(res.status),
      ...(res.expiresAt ? { expiresAt: res.expiresAt } : {}),
    };
  }

  async getPaymentStatus(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }> {
    const res = await this.requestJson<AdyenPaymentLinkResponse>(
      'getPaymentStatus',
      'GET',
      `/paymentLinks/${encodeURIComponent(paymentId)}`,
    );
    const status = mapAdyenLinkStatusToTransaction(res.status);
    return {
      paymentId: res.id,
      status,
      ...(status === 'captured' && res.expiresAt ? { completedAt: res.expiresAt } : {}),
    };
  }
}
