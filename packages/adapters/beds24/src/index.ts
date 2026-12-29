/**
 * Beds24 API v2 LodgingAdapter implementation.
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
import { Beds24AuthClient } from './auth.js';
import {
  getBeds24BaseUrl,
  validateBeds24Config,
  type Beds24Config,
} from './config.js';
import {
  BEDS24_SUPPLIER_ID,
  buildBeds24BookingWrite,
  decodeBeds24RateKey,
  mapBeds24BookingRecord,
  mapBeds24Offers,
} from './mapper.js';
import type {
  Beds24BookingsResponse,
  Beds24MultiplePostResponse,
  Beds24OffersResponse,
  Beds24TokenDetailsResponse,
  Beds24UnsuccessfulResponse,
} from './types.js';

export class Beds24ApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'Beds24ApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class Beds24Adapter implements LodgingAdapter {
  readonly supplierId = BEDS24_SUPPLIER_ID;
  readonly supplierName = 'Beds24';

  private readonly config: Beds24Config;
  private readonly baseUrl: string;
  private readonly auth: Beds24AuthClient;
  private readonly guard: BaseVerticalGuard;

  constructor(config: Beds24Config) {
    this.config = validateBeds24Config(config);
    this.baseUrl = getBeds24BaseUrl(this.config);
    this.auth = new Beds24AuthClient(this.config, this.baseUrl);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    path: string,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    const token = await this.auth.getToken(options.signal);
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.auth.buildHeaders(token, options.body !== undefined),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    if (!res.ok) {
      let msg = `Beds24 ${method} ${path} failed`;
      try {
        const err = (await res.json()) as Partial<Beds24UnsuccessfulResponse>;
        if (err.error) msg = err.error;
      } catch {
        // Non-JSON error body
      }
      throw new Beds24ApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const numChild = request.childrenAges?.length ?? 0;
    const params = new URLSearchParams({
      arrival: request.checkIn,
      departure: request.checkOut,
      numAdults: String(request.adults),
    });
    if (numChild > 0) {
      params.set('numChildren', String(numChild));
    }
    const parsedDest = Number(request.destination);
    const propertyId =
      this.config.defaultPropertyId ??
      (Number.isInteger(parsedDest) && parsedDest > 0 ? parsedDest : undefined);
    if (propertyId !== undefined) {
      params.set('propertyId', String(propertyId));
    }

    const res = await this.requestJson<Beds24OffersResponse>(
      'GET',
      `/inventory/rooms/offers?${params.toString()}`,
      { signal: request.signal },
    );

    return mapBeds24Offers(
      res.data ?? [],
      request.checkIn,
      request.checkOut,
      request.adults,
      numChild,
      currency,
    );
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeBeds24RateKey(request.rateKey);
    const payload = buildBeds24BookingWrite(parts, request);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<Beds24MultiplePostResponse[]>(
          'POST',
          '/bookings',
          { body: [payload], signal: request.signal },
        );
        const first = Array.isArray(res) ? res[0] : undefined;
        if (!first || first.success === false) {
          const errMsg =
            first?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
            'Beds24 POST /bookings failed';
          throw new Beds24ApiError(400, errMsg);
        }
        const createdId = first.new?.id ?? first.modified?.id;
        if (createdId === undefined) {
          throw new Beds24ApiError(500, 'Beds24 POST /bookings response missing created booking id');
        }
        return {
          bookingReference: String(createdId),
          supplierId: BEDS24_SUPPLIER_ID,
          status: 'confirmed',
          clientReference: request.clientReference,
          totalPrice: { amount: parts.price, currency: parts.currency },
        };
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({ id: bookingReference });
    const res = await this.requestJson<Beds24BookingsResponse>(
      'GET',
      `/bookings?${params.toString()}`,
    );
    const record = res.data?.[0];
    if (!record) {
      throw new Beds24ApiError(404, `Beds24 booking ${bookingReference} not found`);
    }
    return mapBeds24BookingRecord(record, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Beds24 cancellation workflow (status="cancelled" update vs DELETE /bookings) and cancellation penalty evaluation via allowCancellation.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const numericId = Number(bookingReference);
        if (!Number.isInteger(numericId) || numericId <= 0) {
          throw new Beds24ApiError(400, 'Beds24 bookingReference must be a positive integer');
        }
        const res = await this.requestJson<Beds24MultiplePostResponse[]>(
          'POST',
          '/bookings',
          { body: [{ id: numericId, status: 'cancelled' }] },
        );
        const first = Array.isArray(res) ? res[0] : undefined;
        if (!first || first.success === false) {
          const errMsg =
            first?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
            'Beds24 booking cancellation failed';
          throw new Beds24ApiError(400, errMsg);
        }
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
      const res = await this.requestJson<Beds24TokenDetailsResponse>(
        'GET',
        '/authentication/details',
      );
      return { healthy: res.validToken !== false, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  BEDS24_API_BASE_URL,
  BEDS24_SPEC_URL,
  BEDS24_SPEC_VERSION,
  getBeds24BaseUrl,
  validateBeds24Config,
} from './config.js';
export type { Beds24Config } from './config.js';
export { Beds24AuthClient } from './auth.js';
export { beds24Capabilities } from './capabilities.js';
export {
  BEDS24_SUPPLIER_ID,
  buildBeds24BookingWrite,
  decodeBeds24RateKey,
  encodeBeds24RateKey,
  mapBeds24BookingRecord,
  mapBeds24Offers,
} from './mapper.js';
export type * from './types.js';
