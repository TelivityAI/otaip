/**
 * Channex.io Public API v1 LodgingAdapter implementation.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  LodgingAdapter,
  LodgingBookRequest,
  LodgingBookResult,
  LodgingCancelResult,
  LodgingPropertyOffer,
  LodgingSearchRequest,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildChannexHeaders } from './auth.js';
import {
  getChannexBaseUrl,
  validateChannexConfig,
  type ChannexConfig,
} from './config.js';
import {
  CHANNEX_SUPPLIER_ID,
  buildChannexBookingCreate,
  buildChannexCancelUpdate,
  decodeChannexRateKey,
  mapChannexBookingResource,
  mapChannexBookingShort,
  mapChannexOffers,
} from './mapper.js';
import type {
  ChannexBookingResource,
  ChannexBookingShortResource,
  ChannexEnvelope,
  ChannexErrorResponse,
  ChannexRatePlansResponse,
  ChannexRestrictionsResponse,
} from './types.js';

export class ChannexApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'ChannexApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class ChannexAdapter implements LodgingAdapter {
  readonly supplierId = CHANNEX_SUPPLIER_ID;
  readonly supplierName = 'Channex.io';

  private readonly config: ChannexConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: ChannexConfig) {
    this.config = validateChannexConfig(config);
    this.baseUrl = getChannexBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildChannexHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Channex ${method} ${path} failed`;
      try {
        const err = (await res.json()) as ChannexErrorResponse;
        msg = err.errors?.detail ?? err.errors?.title ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new ChannexApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const propertyId = this.config.defaultPropertyId ?? request.destination;
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const children = request.childrenAges?.length ?? 0;

    const rpParams = new URLSearchParams({
      'filter[property_id]': propertyId,
    });
    const resParams = new URLSearchParams({
      'filter[property_id]': propertyId,
      'filter[date][gte]': request.checkIn,
      'filter[date][lte]': request.checkOut,
      'filter[restrictions]': 'rate,availability,stop_sell',
    });

    const [ratePlansRes, restrictionsRes] = await Promise.all([
      this.requestJson<ChannexRatePlansResponse>(
        'GET',
        `/rate_plans?${rpParams.toString()}`,
        undefined,
        request.signal,
      ),
      this.requestJson<ChannexRestrictionsResponse>(
        'GET',
        `/restrictions?${resParams.toString()}`,
        undefined,
        request.signal,
      ),
    ]);

    return mapChannexOffers(
      propertyId,
      ratePlansRes.data,
      restrictionsRes.data,
      request.checkIn,
      request.checkOut,
      request.adults,
      children,
      currency,
    );
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeChannexRateKey(request.rateKey);
    const payload = buildChannexBookingCreate(parts, request, this.config.otaName ?? 'OTAIP');

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<ChannexEnvelope<ChannexBookingShortResource>>(
          'POST',
          '/bookings',
          { booking: payload },
          request.signal,
        );
        return mapChannexBookingShort(res.data, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const res = await this.requestJson<ChannexEnvelope<ChannexBookingResource>>(
      'GET',
      `/bookings/${encodeURIComponent(bookingReference)}`,
    );
    return mapChannexBookingResource(res.data, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Channex.io cancellation policy evaluation and penalty handling (status=cancelled update omits explicit penalty calculation).
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const current = await this.requestJson<ChannexEnvelope<ChannexBookingResource>>(
          'GET',
          `/bookings/${encodeURIComponent(bookingReference)}`,
        );
        const update = buildChannexCancelUpdate(
          current.data.attributes,
          this.config.otaName ?? 'OTAIP',
          this.config.defaultCurrency ?? 'USD',
        );
        await this.requestJson<ChannexEnvelope<ChannexBookingShortResource>>(
          'PUT',
          `/bookings/${encodeURIComponent(bookingReference)}`,
          { booking: update },
        );
        return {
          bookingReference,
          status: 'cancelled',
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', '/ping');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  CHANNEX_PROD_BASE_URL,
  CHANNEX_SPEC_URL,
  CHANNEX_SPEC_VERSION,
  CHANNEX_STAGING_BASE_URL,
  getChannexBaseUrl,
  validateChannexConfig,
} from './config.js';
export type { ChannexConfig } from './config.js';
export { buildChannexHeaders } from './auth.js';
export { channexCapabilities } from './capabilities.js';
export {
  CHANNEX_SUPPLIER_ID,
  buildChannexBookingCreate,
  buildChannexCancelUpdate,
  decodeChannexRateKey,
  encodeChannexRateKey,
  listStayDates,
  mapChannexBookingResource,
  mapChannexBookingShort,
  mapChannexOffers,
} from './mapper.js';
export type * from './types.js';
