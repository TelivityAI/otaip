/**
 * Rezdy Agent API v1 ActivityAdapter implementation.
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
import { buildRezdyHeaders, buildRezdyUrl } from './auth.js';
import { getRezdyBaseUrl, validateRezdyConfig, type RezdyConfig } from './config.js';
import {
  REZDY_SUPPLIER_ID,
  decodeRezdyModalityCode,
  mapRezdyBooking,
  mapRezdyCancelResponse,
  mapRezdyProductsToOffers,
} from './mapper.js';
import type {
  RezdyBookingCreateRequest,
  RezdyBookingResponse,
  RezdyProductListResponse,
  RezdyRequestStatus,
} from './types.js';

export class RezdyApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryable: boolean;

  constructor(status: number, message: string, code?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'RezdyApiError';
    this.status = status;
    if (code !== undefined) this.code = code;
    this.retryable = status === 429 || status >= 500;
  }
}

function assertRequestStatus(
  status: number,
  requestStatus: RezdyRequestStatus | undefined,
  context: string,
): void {
  if (requestStatus && !requestStatus.success) {
    throw new RezdyApiError(
      status,
      requestStatus.error?.errorMessage ?? `${context} failed`,
      requestStatus.error?.errorCode,
    );
  }
}

export class RezdyAdapter implements ActivityAdapter {
  readonly supplierId = REZDY_SUPPLIER_ID;
  readonly supplierName = 'Rezdy';

  private readonly config: RezdyConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: RezdyConfig) {
    this.config = validateRezdyConfig(config);
    this.baseUrl = getRezdyBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    opts?: {
      query?: Record<string, string>;
      body?: unknown;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const url = buildRezdyUrl(this.baseUrl, path, this.config, opts?.query);
    const res = await fetch(url, {
      method,
      headers: buildRezdyHeaders(opts?.body !== undefined),
      ...(opts?.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
      ...(opts?.signal ? { signal: opts.signal } : {}),
    });

    if (!res.ok) {
      let message = `Rezdy ${method} ${path} failed`;
      let code: string | undefined;
      try {
        const err = (await res.json()) as { requestStatus?: RezdyRequestStatus };
        message = err.requestStatus?.error?.errorMessage ?? message;
        code = err.requestStatus?.error?.errorCode;
      } catch {
        // Non-JSON error body
      }
      throw new RezdyApiError(res.status, message, code);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const data = await this.requestJson<RezdyProductListResponse>(
      'GET',
      '/products/marketplace',
      {
        query: {
          search: request.destination,
          startDateLocal: request.dateFrom,
          minQuantity: String(Math.max(1, request.paxes.adults)),
        },
        ...(request.signal ? { signal: request.signal } : {}),
      },
    );
    assertRequestStatus(200, data.requestStatus, 'Rezdy product search');
    return mapRezdyProductsToOffers(data.products ?? [], currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Rezdy `paymentOption` (MANUAL_PAYMENT vs AUTOMATED_PAYMENT), `sendNotifications`, and required participant custom field mappings.
    const key = decodeRezdyModalityCode(request.modalityCode);
    const payload: RezdyBookingCreateRequest = {
      customer: {
        firstName: request.holder.name,
        lastName: request.holder.surname,
        email: this.config.defaultEmail ?? 'guest@example.com',
      },
      items: [
        {
          productCode: request.activityCode,
          startTimeLocal: key.startTimeLocal ?? `${request.date} 09:00:00`,
          quantities: [
            {
              optionLabel: key.optionLabel,
              value: Math.max(1, request.paxes.length),
            },
          ],
        },
      ],
      resellerReference: request.clientReference.slice(0, 30),
      sendNotifications: false,
    };

    return this.guard.runMutation({
      operation: 'bookActivity',
      idempotencyKey: request.idempotencyKey,
      request: payload,
      fn: async () => {
        const data = await this.requestJson<RezdyBookingResponse>('POST', '/bookings', {
          body: payload,
          ...(request.signal ? { signal: request.signal } : {}),
        });
        assertRequestStatus(200, data.requestStatus, 'Rezdy booking create');
        if (!data.booking) {
          throw new RezdyApiError(502, 'Rezdy booking response missing booking object');
        }
        return mapRezdyBooking(data.booking, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const data = await this.requestJson<RezdyBookingResponse>(
      'GET',
      `/bookings/${encodeURIComponent(bookingReference)}`,
    );
    assertRequestStatus(200, data.requestStatus, 'Rezdy booking lookup');
    if (!data.booking) {
      throw new RezdyApiError(404, `Rezdy booking ${bookingReference} not found`);
    }
    return mapRezdyBooking(data.booking);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const data = await this.requestJson<RezdyBookingResponse>(
          'DELETE',
          `/bookings/${encodeURIComponent(bookingReference)}`,
          {
            query: { sendNotifications: 'false' },
            ...(options?.signal ? { signal: options.signal } : {}),
          },
        );
        assertRequestStatus(200, data.requestStatus, 'Rezdy booking cancel');
        if (!data.booking) {
          return { status: 'CANCELLED', cancellationReference: bookingReference };
        }
        return mapRezdyCancelResponse(data.booking);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      const data = await this.requestJson<{ requestStatus: RezdyRequestStatus }>(
        'GET',
        '/categories',
        { query: { limit: '1' } },
      );
      return { healthy: Boolean(data.requestStatus?.success), latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  REZDY_AGENT_SPEC_URL,
  REZDY_PROD_BASE_URL,
  REZDY_STAGING_BASE_URL,
  REZDY_SUPPLIER_SPEC_URL,
  getRezdyBaseUrl,
  stripTrailingSlashes,
  validateRezdyConfig,
} from './config.js';
export type { RezdyConfig } from './config.js';
export { buildRezdyHeaders, buildRezdyUrl } from './auth.js';
export { rezdyCapabilities } from './capabilities.js';
export {
  REZDY_SUPPLIER_ID,
  decodeRezdyModalityCode,
  encodeRezdyModalityCode,
  mapRezdyBooking,
  mapRezdyBookingStatus,
  mapRezdyCancelResponse,
  mapRezdyProductsToOffers,
} from './mapper.js';
export type * from './types.js';
