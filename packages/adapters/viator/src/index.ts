/**
 * Viator Partner API v2.0 ActivityAdapter implementation.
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
import { buildViatorHeaders } from './auth.js';
import {
  getViatorBaseUrl,
  validateViatorConfig,
  type ViatorConfig,
} from './config.js';
import {
  VIATOR_SUPPLIER_ID,
  buildViatorBookRequest,
  mapViatorBookingResponse,
  mapViatorCancelResponse,
  mapViatorProductsToOffers,
} from './mapper.js';
import type {
  ViatorBookingResponse,
  ViatorCancelResponse,
  ViatorErrorResponse,
  ViatorProductsSearchRequest,
  ViatorProductsSearchResponse,
} from './types.js';

export class ViatorApiError extends Error {
  readonly status: number;
  readonly errorCode: string | undefined;
  readonly retryable: boolean;

  constructor(status: number, message: string, errorCode?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'ViatorApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryable = status === 429 || status >= 500;
  }
}

export class ViatorAdapter implements ActivityAdapter {
  readonly supplierId = VIATOR_SUPPLIER_ID;
  readonly supplierName = 'Viator';

  private readonly config: ViatorConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: ViatorConfig) {
    this.config = validateViatorConfig(config);
    this.baseUrl = getViatorBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildViatorHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Viator ${method} ${path} failed`;
      let code: string | undefined;
      try {
        const err = (await res.json()) as ViatorErrorResponse;
        code = err.code;
        msg = err.message ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new ViatorApiError(res.status, msg, code);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const payload: ViatorProductsSearchRequest = {
      filtering: {
        destination: request.destination,
        startDate: request.dateFrom,
        endDate: request.dateTo,
      },
      currency,
    };
    const res = await this.requestJson<ViatorProductsSearchResponse>(
      'POST',
      '/products/search',
      payload,
      request.signal,
    );
    return mapViatorProductsToOffers(res.products, currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Viator booking question answers, hold-before-book vs direct book flow, and required traveler communication fields (email/phone) per product.
    const currency = this.config.defaultCurrency ?? 'USD';
    const payload = buildViatorBookRequest(
      request,
      currency,
      this.config.defaultContactEmail ?? 'guest@example.com',
      this.config.defaultContactPhone ?? '+10000000000',
    );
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
        const res = await this.requestJson<ViatorBookingResponse>(
          'POST',
          '/bookings/book',
          payload,
          request.signal,
        );
        return mapViatorBookingResponse(res, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const res = await this.requestJson<ViatorBookingResponse>(
      'POST',
      '/bookings/status',
      { bookingRef: bookingReference },
    );
    return mapViatorBookingResponse(res);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Viator cancel-quote inspection and cancellation reasonCode mapping prior to invoking POST /bookings/{ref}/cancel.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const res = await this.requestJson<ViatorCancelResponse>(
          'POST',
          `/bookings/${encodeURIComponent(bookingReference)}/cancel`,
          { reasonCode: this.config.defaultCancelReasonCode ?? 'CUSTOMER_SERVICE.OTHER' },
          options?.signal,
        );
        return mapViatorCancelResponse(res);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', '/bookings/cancel-reasons');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  VIATOR_ACCEPT_HEADER,
  VIATOR_PROD_BASE_URL,
  VIATOR_SANDBOX_BASE_URL,
  VIATOR_SPEC_URL,
  VIATOR_SPEC_VERSION,
  getViatorBaseUrl,
  stripTrailingSlashes,
  validateViatorConfig,
} from './config.js';
export type { ViatorConfig } from './config.js';
export { buildViatorHeaders } from './auth.js';
export { viatorCapabilities } from './capabilities.js';
export {
  VIATOR_SUPPLIER_ID,
  buildViatorBookRequest,
  buildViatorPaxMix,
  decodeViatorModalityCode,
  encodeViatorModalityCode,
  formatViatorAmount,
  mapViatorBookingResponse,
  mapViatorBookingStatus,
  mapViatorCancelResponse,
  mapViatorProductsToOffers,
} from './mapper.js';
export type * from './types.js';
