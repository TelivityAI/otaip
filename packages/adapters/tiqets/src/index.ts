/**
 * Tiqets Distributor API v2.10.0 ActivityAdapter implementation.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  ActivityAdapter,
  ActivityBookRequest,
  ActivityBookResponse,
  ActivityCancelResponse,
  ActivityOffer,
  ActivitySearchRequest,
  VerticalCancelOptions,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildTiqetsHeaders } from './auth.js';
import {
  getTiqetsBaseUrl,
  validateTiqetsConfig,
  type TiqetsConfig,
} from './config.js';
import {
  TIQETS_SUPPLIER_ID,
  buildTiqetsOrderCreateRequest,
  decodeTiqetsModalityCode,
  mapTiqetsCancelResponse,
  mapTiqetsOrderDetail,
  mapTiqetsProductsToOffers,
} from './mapper.js';
import type {
  TiqetsErrorResponse,
  TiqetsOrderCancelResponse,
  TiqetsOrderConfirmRequest,
  TiqetsOrderConfirmResponse,
  TiqetsOrderCreateResponse,
  TiqetsOrderDetailResponse,
  TiqetsOrderTicketsResponse,
  TiqetsProductsResponse,
} from './types.js';

export class TiqetsApiError extends Error {
  readonly status: number;
  readonly errorCode: string | undefined;
  readonly retryable: boolean;

  constructor(status: number, message: string, errorCode?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'TiqetsApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryable = status === 429 || status >= 500;
  }
}

export class TiqetsAdapter implements ActivityAdapter {
  readonly supplierId = TIQETS_SUPPLIER_ID;
  readonly supplierName = 'Tiqets';

  private readonly config: TiqetsConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: TiqetsConfig) {
    this.config = validateTiqetsConfig(config);
    this.baseUrl = getTiqetsBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildTiqetsHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Tiqets ${method} ${path} failed`;
      let code: string | undefined;
      try {
        const err = (await res.json()) as TiqetsErrorResponse;
        code = err.error_code;
        msg = err.message ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new TiqetsApiError(res.status, msg, code);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'EUR';
    const params = new URLSearchParams({
      query: request.destination,
      lang: this.config.language ?? 'en',
    });
    const res = await this.requestJson<TiqetsProductsResponse>(
      'GET',
      `/products?${params.toString()}`,
      undefined,
      request.signal,
    );
    return mapTiqetsProductsToOffers(res.products, currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Tiqets two-step order create + payment_confirmation_token confirm flow, async ticket fulfilment polling (`pending` -> `done`), and visitor detail requirements.
    const key = decodeTiqetsModalityCode(request.modalityCode);
    const email = this.config.defaultEmail ?? 'guest@example.com';
    const createPayload = buildTiqetsOrderCreateRequest(request, key, email);

    return this.guard.runMutation({
      operation: 'bookActivity',
      idempotencyKey: request.idempotencyKey,
      request: {
        activityCode: request.activityCode,
        modalityCode: request.modalityCode,
        date: request.date,
        clientReference: request.clientReference,
      },
      fn: async () => {
        const created = await this.requestJson<TiqetsOrderCreateResponse>(
          'POST',
          `/orders?lang=${encodeURIComponent(this.config.language ?? 'en')}`,
          createPayload,
          request.signal,
        );
        const confirmPayload: TiqetsOrderConfirmRequest = {
          payment_confirmation_token: created.payment_confirmation_token,
        };
        const confirmed = await this.requestJson<TiqetsOrderConfirmResponse>(
          'PUT',
          `/orders/${encodeURIComponent(created.order_reference_id)}`,
          confirmPayload,
          request.signal,
        );
        return {
          bookingReference: created.order_reference_id,
          status: confirmed.success ? 'CONFIRMED' : 'PRECONFIRMED',
          clientReference: request.clientReference,
        };
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const detail = await this.requestJson<TiqetsOrderDetailResponse>(
      'GET',
      `/orders/${encodeURIComponent(bookingReference)}`,
    );
    let voucherUrl: string | undefined;
    if (detail.order_status.toLowerCase() === 'done') {
      const tickets = await this.requestJson<TiqetsOrderTicketsResponse>(
        'GET',
        `/orders/${encodeURIComponent(bookingReference)}/tickets`,
      );
      voucherUrl = tickets.tickets_pdf_url ?? undefined;
    }
    return mapTiqetsOrderDetail(detail, voucherUrl);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Tiqets cancellation_deadline timezone rules and whether is_currently_cancellable must be checked before DELETE /orders/{orderReferenceId}.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const res = await this.requestJson<TiqetsOrderCancelResponse>(
          'DELETE',
          `/orders/${encodeURIComponent(bookingReference)}`,
          { cancellation_reason: this.config.defaultCancellationReason ?? 'OTHER' },
          options?.signal,
        );
        return mapTiqetsCancelResponse(bookingReference, res.success);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', '/cities');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  TIQETS_PROD_BASE_URL,
  TIQETS_SPEC_URL,
  TIQETS_SPEC_VERSION,
  TIQETS_TEST_BASE_URL,
  getTiqetsBaseUrl,
  stripTrailingSlashes,
  validateTiqetsConfig,
} from './config.js';
export type { TiqetsConfig } from './config.js';
export { buildTiqetsHeaders } from './auth.js';
export { tiqetsCapabilities } from './capabilities.js';
export {
  TIQETS_SUPPLIER_ID,
  buildTiqetsOrderCreateRequest,
  decodeTiqetsModalityCode,
  encodeTiqetsModalityCode,
  mapTiqetsCancelResponse,
  mapTiqetsOrderDetail,
  mapTiqetsOrderStatus,
  mapTiqetsProductsToOffers,
} from './mapper.js';
export type * from './types.js';
