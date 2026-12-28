/**
 * Stripe PaymentProviderAdapter — token-only PSP integration backed by
 * `github.com/stripe/openapi` (`spec3.json`, `2026-09-30.endive`).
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
import { getStripeBaseUrl, validateStripeConfig, type StripeConfig } from './config.js';
import {
  buildStripeAuthorizeForm,
  buildStripeCancelForm,
  buildStripeCaptureForm,
  buildStripePaymentLinkForm,
  buildStripeRefundForm,
  extractStripeErrorMessage,
  mapStripePaymentIntentStatus,
  mapStripePaymentIntentToResult,
  mapStripeRefundToResult,
  signStripeWebhook,
  verifyStripeWebhookSignature,
} from './mapper.js';
import type { StripePaymentIntent, StripePaymentLink, StripeRefund } from './types.js';

export type { StripeConfig } from './config.js';
export { STRIPE_API_BASE_URL, STRIPE_SPEC_VERSION } from './config.js';
export { signStripeWebhook, verifyStripeWebhookSignature };

export class StripePaymentProvider implements PaymentProviderAdapter {
  readonly providerId = 'stripe';
  private readonly config: StripeConfig;
  private readonly baseUrl: string;

  constructor(config: unknown) {
    this.config = validateStripeConfig(config);
    this.baseUrl = getStripeBaseUrl(this.config);
  }

  private buildHeaders(idempotencyKey?: string, formEncoded = false): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.apiKey}`,
      Accept: 'application/json',
    };
    if (formEncoded) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    if (this.config.apiVersion) {
      headers['Stripe-Version'] = this.config.apiVersion;
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    return headers;
  }

  private async requestJson<T>(
    operation: string,
    method: 'GET' | 'POST',
    path: string,
    options?: { form?: URLSearchParams; idempotencyKey?: string },
  ): Promise<T> {
    const hasForm = options?.form !== undefined;
    const response = await fetchWithTimeout(
      this.providerId,
      operation,
      `${this.baseUrl}${path}`,
      {
        method,
        headers: this.buildHeaders(options?.idempotencyKey, hasForm),
        ...(hasForm ? { body: options.form!.toString() } : {}),
      },
      this.config.timeoutMs,
    );
    const data = await readJsonOrText(response);
    if (!response.ok) {
      throw new ConnectError(
        extractStripeErrorMessage(response.status, data),
        this.providerId,
        operation,
        isRetryableHttpStatus(response.status),
      );
    }
    return data as T;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    const pi = await this.requestJson<StripePaymentIntent>(
      'authorize',
      'POST',
      '/v1/payment_intents',
      {
        form: buildStripeAuthorizeForm(request, this.config.returnUrl),
        idempotencyKey: request.idempotencyKey,
      },
    );
    return mapStripePaymentIntentToResult(pi);
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    const pi = await this.requestJson<StripePaymentIntent>(
      'capture',
      'POST',
      `/v1/payment_intents/${encodeURIComponent(request.authorizationId)}/capture`,
      {
        form: buildStripeCaptureForm(request),
        idempotencyKey: request.idempotencyKey,
      },
    );
    return mapStripePaymentIntentToResult(pi);
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    const pi = await this.requestJson<StripePaymentIntent>(
      'void',
      'POST',
      `/v1/payment_intents/${encodeURIComponent(request.authorizationId)}/cancel`,
      {
        form: buildStripeCancelForm(request),
        idempotencyKey: request.idempotencyKey,
      },
    );
    return mapStripePaymentIntentToResult(pi);
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    const refund = await this.requestJson<StripeRefund>('refund', 'POST', '/v1/refunds', {
      form: buildStripeRefundForm(request),
      idempotencyKey: request.idempotencyKey,
    });
    return mapStripeRefundToResult(refund);
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    return verifyStripeWebhookSignature(input);
  }

  async createPaymentLink(
    bookingId: string,
    amount: MoneyAmount,
    idempotencyKey: string,
  ): Promise<PaymentLinkResult> {
    assertTokenOnlyPayload({ bookingId, amount }, 'createPaymentLink');
    const link = await this.requestJson<StripePaymentLink>(
      'createPaymentLink',
      'POST',
      '/v1/payment_links',
      {
        form: buildStripePaymentLinkForm(bookingId, amount),
        idempotencyKey,
      },
    );
    return {
      paymentId: link.id,
      paymentLink: link.url,
      status: link.active ? 'pending' : 'failed',
    };
  }

  async getPaymentStatus(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }> {
    const pi = await this.requestJson<StripePaymentIntent>(
      'getPaymentStatus',
      'GET',
      `/v1/payment_intents/${encodeURIComponent(paymentId)}`,
    );
    const status = mapStripePaymentIntentStatus(pi);
    const completedAt =
      status === 'captured' || status === 'voided'
        ? new Date((pi.canceled_at ?? pi.created) * 1000).toISOString()
        : undefined;
    return {
      paymentId: pi.id,
      status,
      ...(completedAt ? { completedAt } : {}),
    };
  }
}
