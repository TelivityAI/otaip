/**
 * Checkout.com PaymentProviderAdapter — token-only PSP integration backed by
 * `https://api-reference.checkout.com/v1/swagger.json` (OAS 3.0.1, `v1.0.0`).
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
import {
  getCheckoutComBaseUrl,
  validateCheckoutComConfig,
  type CheckoutComConfig,
} from './config.js';
import {
  buildCheckoutCaptureRequest,
  buildCheckoutPaymentLinkRequest,
  buildCheckoutPaymentRequest,
  buildCheckoutRefundRequest,
  buildCheckoutVoidRequest,
  extractCheckoutErrorMessage,
  mapCheckoutActionResult,
  mapCheckoutPaymentResponse,
  mapCheckoutPaymentStatus,
  signCheckoutWebhook,
  verifyCheckoutWebhookSignature,
} from './mapper.js';
import type {
  CheckoutActionAcceptedResponse,
  CheckoutPaymentDetails,
  CheckoutPaymentLinksResponse,
  CheckoutPaymentResponse,
} from './types.js';

export type { CheckoutComConfig } from './config.js';
export { CHECKOUT_SPEC_VERSION } from './config.js';
export { signCheckoutWebhook, verifyCheckoutWebhookSignature };

export class CheckoutComPaymentProvider implements PaymentProviderAdapter {
  readonly providerId = 'checkout-com';
  private readonly config: CheckoutComConfig;
  private readonly baseUrl: string;

  constructor(config: unknown) {
    this.config = validateCheckoutComConfig(config);
    this.baseUrl = getCheckoutComBaseUrl(this.config);
  }

  private buildHeaders(idempotencyKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.secretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (idempotencyKey) {
      headers['Cko-Idempotency-Key'] = idempotencyKey;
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
        extractCheckoutErrorMessage(response.status, data),
        this.providerId,
        operation,
        isRetryableHttpStatus(response.status),
      );
    }
    return data as T;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    const body = buildCheckoutPaymentRequest(request, this.config);
    const res = await this.requestJson<CheckoutPaymentResponse>('authorize', 'POST', '/payments', {
      body,
      idempotencyKey: request.idempotencyKey,
    });
    return mapCheckoutPaymentResponse(res, request.amount);
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    const body = buildCheckoutCaptureRequest(request);
    const res = await this.requestJson<CheckoutActionAcceptedResponse>(
      'capture',
      'POST',
      `/payments/${encodeURIComponent(request.authorizationId)}/captures`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    return mapCheckoutActionResult(
      request.authorizationId,
      res,
      'captured',
      request.amount ?? { amount: '0.00', currency: 'XXX' },
    );
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    const body = buildCheckoutVoidRequest(request);
    const res = await this.requestJson<CheckoutActionAcceptedResponse>(
      'void',
      'POST',
      `/payments/${encodeURIComponent(request.authorizationId)}/voids`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    return mapCheckoutActionResult(request.authorizationId, res, 'voided', {
      amount: '0.00',
      currency: 'XXX',
    });
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    const body = buildCheckoutRefundRequest(request);
    const res = await this.requestJson<CheckoutActionAcceptedResponse>(
      'refund',
      'POST',
      `/payments/${encodeURIComponent(request.transactionId)}/refunds`,
      { body, idempotencyKey: request.idempotencyKey },
    );
    return mapCheckoutActionResult(request.transactionId, res, 'refunded', request.amount);
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    return verifyCheckoutWebhookSignature(input);
  }

  async createPaymentLink(
    bookingId: string,
    amount: MoneyAmount,
    idempotencyKey: string,
  ): Promise<PaymentLinkResult> {
    assertTokenOnlyPayload({ bookingId, amount }, 'createPaymentLink');
    const body = buildCheckoutPaymentLinkRequest(bookingId, amount, this.config);
    const res = await this.requestJson<CheckoutPaymentLinksResponse>(
      'createPaymentLink',
      'POST',
      '/payment-links',
      { body, idempotencyKey },
    );
    const redirectUrl = res._links.redirect?.href;
    if (!redirectUrl) {
      throw new ConnectError(
        'Checkout.com payment link response missing _links.redirect.href',
        this.providerId,
        'createPaymentLink',
        false,
      );
    }
    return {
      paymentId: res.id,
      paymentLink: redirectUrl,
      status: 'pending',
      ...(res.expires_on ? { expiresAt: res.expires_on } : {}),
    };
  }

  async getPaymentStatus(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }> {
    const res = await this.requestJson<CheckoutPaymentDetails>(
      'getPaymentStatus',
      'GET',
      `/payments/${encodeURIComponent(paymentId)}`,
    );
    const status = mapCheckoutPaymentStatus(res.status);
    return {
      paymentId: res.id,
      status,
      ...(status === 'captured' && res.requested_on ? { completedAt: res.requested_on } : {}),
    };
  }
}
