/**
 * WEX Virtual Payments (EnCompass REST API v1) PaymentProviderAdapter.
 *
 * Backed by live Swagger 2.0 `https://services.encompass-suite.com/api/swagger/docs/v1`
 * and Okta OAuth 2.0 `client_credentials` authentication.
 *
 * Enforces token-only payloads: raw card PAN/CVV/track fields are rejected before
 * any outbound request, and sensitive card fields returned by WEX are never mapped.
 */

import { ConnectError } from '../../base-adapter.js';
import {
  assertTokenOnlyPayload,
  type PaymentAuthorizeRequest,
  type PaymentCaptureRequest,
  type PaymentProviderAdapter,
  type PaymentRefundRequest,
  type PaymentTransactionResult,
  type PaymentTransactionStatus,
  type PaymentVoidRequest,
  type PaymentWebhookVerificationInput,
  type PaymentWebhookVerificationResult,
} from '../../pipeline/payment-provider.js';
import { fetchWithTimeout, isRetryableHttpStatus, readJsonOrText } from '../shared.js';
import { WexTokenManager } from './auth.js';
import { getWexBaseUrl, validateWexVccConfig, type WexVccConfig } from './config.js';
import {
  buildWexCapturePatch,
  buildWexCreatePurchaseLog,
  buildWexRefundPatch,
  buildWexVoidPatch,
  extractWexErrorMessage,
  mapWexPurchaseLogToResult,
  mapWexStatus,
  verifyWexWebhookSignature,
} from './mapper.js';
import type { WexPurchaseLogResponse } from './types.js';

export type { WexVccConfig } from './config.js';
export { WEX_DEFAULT_BASE_URL, WEX_DEFAULT_OKTA_TOKEN_URL, WEX_SPEC_VERSION } from './config.js';
export { WexTokenManager } from './auth.js';
export { verifyWexWebhookSignature };

export class WexVccPaymentProvider implements PaymentProviderAdapter {
  readonly providerId = 'wex-vcc';
  private readonly config: WexVccConfig;
  private readonly baseUrl: string;
  private readonly tokenManager: WexTokenManager;

  constructor(config: unknown) {
    this.config = validateWexVccConfig(config);
    this.baseUrl = getWexBaseUrl(this.config);
    this.tokenManager = new WexTokenManager(this.config, this.providerId);
  }

  private async requestJson<T>(
    operation: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const token = await this.tokenManager.getBearerToken();
    const response = await fetchWithTimeout(
      this.providerId,
      operation,
      `${this.baseUrl}${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      },
      this.config.timeoutMs,
    );
    const data = await readJsonOrText(response);
    if (!response.ok) {
      throw new ConnectError(
        extractWexErrorMessage(response.status, data),
        this.providerId,
        operation,
        isRetryableHttpStatus(response.status),
      );
    }
    return data as T;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    const body = buildWexCreatePurchaseLog(request, this.config);
    const res = await this.requestJson<WexPurchaseLogResponse>(
      'authorize',
      'POST',
      '/purchase-logs/v1',
      body,
    );
    return mapWexPurchaseLogToResult(res, request.amount);
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    const body = buildWexCapturePatch(request);
    // PUT /purchase-logs/v1/{id} is documented as equivalent to PATCH in EnCompass Swagger 2.0.
    const res = await this.requestJson<WexPurchaseLogResponse>(
      'capture',
      'PUT',
      `/purchase-logs/v1/${encodeURIComponent(request.authorizationId)}`,
      body,
    );
    return mapWexPurchaseLogToResult(
      res,
      request.amount ?? { amount: '0.00', currency: 'XXX' },
      res.payment_status === 'reconciled' ? 'captured' : undefined,
    );
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    const body = buildWexVoidPatch(request);
    const res = await this.requestJson<WexPurchaseLogResponse>(
      'void',
      'PATCH',
      `/purchase-logs/v1/${encodeURIComponent(request.authorizationId)}`,
      body,
    );
    return mapWexPurchaseLogToResult(
      res,
      { amount: '0.00', currency: 'XXX' },
      res.payment_status === 'closed' ? 'voided' : undefined,
    );
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    const body = buildWexRefundPatch(request);
    const res = await this.requestJson<WexPurchaseLogResponse>(
      'refund',
      'PATCH',
      `/purchase-logs/v1/${encodeURIComponent(request.transactionId)}`,
      body,
    );
    return mapWexPurchaseLogToResult(res, request.amount, 'refunded');
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    return verifyWexWebhookSignature(input);
  }

  async getPaymentStatus(
    paymentId: string,
  ): Promise<{ paymentId: string; status: PaymentTransactionStatus; completedAt?: string }> {
    const res = await this.requestJson<WexPurchaseLogResponse>(
      'getPaymentStatus',
      'GET',
      `/purchase-logs/v1/${encodeURIComponent(paymentId)}`,
    );
    const status = mapWexStatus(res.payment_status);
    return {
      paymentId: res.id,
      status,
      ...(status === 'captured' && res.modified_date ? { completedAt: res.modified_date } : {}),
    };
  }
}
