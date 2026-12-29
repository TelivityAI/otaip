/**
 * Bókun (Tripadvisor) REST API v1 ActivityAdapter implementation.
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
import { buildBokunHeaders } from './auth.js';
import {
  getBokunBaseUrl,
  validateBokunConfig,
  type BokunConfig,
} from './config.js';
import {
  BOKUN_SUPPLIER_ID,
  buildBokunBookingRequest,
  decodeBokunModalityCode,
  mapBokunBookingDetails,
  mapBokunCancelResponse,
  mapBokunSearchResults,
} from './mapper.js';
import type {
  BokunActivityAvailabilityDto,
  BokunActivityQuery,
  BokunBookingDetails,
  BokunCancelResponse,
  BokunErrorResponse,
  BokunSearchResponse,
} from './types.js';

export class BokunApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'BokunApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class BokunAdapter implements ActivityAdapter {
  readonly supplierId = BOKUN_SUPPLIER_ID;
  readonly supplierName = 'Bókun';

  private readonly config: BokunConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: BokunConfig) {
    this.config = validateBokunConfig(config);
    this.baseUrl = getBokunBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    pathWithQuery: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${pathWithQuery}`, {
      method,
      headers: buildBokunHeaders(
        this.config,
        method,
        pathWithQuery,
        body !== undefined,
      ),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Bokun ${method} ${pathWithQuery} failed`;
      try {
        const err = (await res.json()) as BokunErrorResponse;
        msg = err.message ?? err.error ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new BokunApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const lang = this.config.language ?? 'EN';
    const query: BokunActivityQuery = {
      textFilter: request.destination,
      startDate: request.dateFrom,
      endDate: request.dateTo,
      participants: request.paxes.adults + (request.paxes.children?.length ?? 0),
    };
    const searchPath = `/activity.json/search?currency=${encodeURIComponent(currency)}&lang=${encodeURIComponent(lang)}`;
    const res = await this.requestJson<BokunSearchResponse>(
      'POST',
      searchPath,
      query,
      request.signal,
    );

    const availMap = new Map<string, BokunActivityAvailabilityDto[]>();
    for (const item of res.items) {
      const availPath = `/activity.json/${encodeURIComponent(item.id)}/availabilities?start=${encodeURIComponent(request.dateFrom)}&end=${encodeURIComponent(request.dateTo)}&currency=${encodeURIComponent(currency)}&lang=${encodeURIComponent(lang)}`;
      const slots = await this.requestJson<BokunActivityAvailabilityDto[]>(
        'GET',
        availPath,
        undefined,
        request.signal,
      );
      availMap.set(item.id, slots);
    }

    return mapBokunSearchResults(res.items, availMap, currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Bókun paymentOption (ENTER_MANUALLY vs chargeRequest/tokenChargeRequest) and seller invoice settlement flow for reserve-and-confirm bookings.
    const key = decodeBokunModalityCode(request.modalityCode);
    const payload = buildBokunBookingRequest(
      request,
      key,
      this.config.defaultEmail ?? 'guest@example.com',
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
        const res = await this.requestJson<BokunBookingDetails>(
          'POST',
          '/booking.json/activity-booking/reserve-and-confirm',
          payload,
          request.signal,
        );
        return mapBokunBookingDetails(res, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const lang = this.config.language ?? 'EN';
    const path = `/booking.json/booking/${encodeURIComponent(bookingReference)}?currency=${encodeURIComponent(currency)}&lang=${encodeURIComponent(lang)}`;
    const res = await this.requestJson<BokunBookingDetails>('GET', path);
    return mapBokunBookingDetails(res);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Bókun cancel-booking refund policy flags and product-level vs booking-level cancellation rules.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        await this.requestJson<BokunCancelResponse>(
          'POST',
          `/booking.json/cancel-booking/${encodeURIComponent(bookingReference)}`,
          {},
          options?.signal,
        );
        return mapBokunCancelResponse(bookingReference);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<BokunSearchResponse>('POST', '/activity.json/search', {
        page: 1,
        pageSize: 1,
      });
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  BOKUN_PROD_BASE_URL,
  BOKUN_SPEC_URL,
  BOKUN_SPEC_VERSION,
  BOKUN_TEST_BASE_URL,
  getBokunBaseUrl,
  stripTrailingSlashes,
  validateBokunConfig,
} from './config.js';
export type { BokunConfig } from './config.js';
export { buildBokunHeaders, formatBokunUtcDate, signBokunRequest } from './auth.js';
export { bokunCapabilities } from './capabilities.js';
export {
  BOKUN_SUPPLIER_ID,
  buildBokunBookingRequest,
  decodeBokunModalityCode,
  encodeBokunModalityCode,
  mapBokunBookingDetails,
  mapBokunBookingStatus,
  mapBokunCancelResponse,
  mapBokunSearchResults,
} from './mapper.js';
export type * from './types.js';
