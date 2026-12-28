/**
 * Booking.com Demand API v3.3 LodgingAdapter implementation.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  LodgingAdapter,
  LodgingBookRequest,
  LodgingBookResult,
  LodgingCancelResult,
  LodgingCheckRateRequest,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingSearchRequest,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildBookingDemandHeaders } from './auth.js';
import {
  getBookingDemandBaseUrl,
  validateBookingDemandConfig,
  type BookingDemandConfig,
} from './config.js';
import {
  BOOKING_DEMAND_SUPPLIER_ID,
  buildOrderCreateRequest,
  buildSearchRequest,
  decodeBookingDemandRateKey,
  mapAccommodation,
  mapOrderCreateResponse,
  mapOrderDetail,
  mapOrderPreview,
} from './mapper.js';
import type {
  BookingDemandAccommodation,
  BookingDemandEnvelope,
  BookingDemandErrorResponse,
  BookingDemandOrderCancelRequest,
  BookingDemandOrderCancelResponse,
  BookingDemandOrderCreateResponse,
  BookingDemandOrderDetail,
  BookingDemandOrderPreviewRequest,
  BookingDemandOrderPreviewResponse,
} from './types.js';

export class BookingDemandApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly requestId?: string;

  constructor(status: number, message: string, requestId?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'BookingDemandApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
    this.requestId = requestId;
  }
}

export class BookingDemandAdapter implements LodgingAdapter {
  readonly supplierId = BOOKING_DEMAND_SUPPLIER_ID;
  readonly supplierName = 'Booking.com Demand';

  private readonly config: BookingDemandConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: BookingDemandConfig) {
    this.config = validateBookingDemandConfig(config);
    this.baseUrl = getBookingDemandBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async postJson<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<BookingDemandEnvelope<T>> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: buildBookingDemandHeaders(this.config),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Booking.com Demand POST ${path} failed with HTTP ${res.status}`;
      let requestId: string | undefined;
      try {
        const err = (await res.json()) as BookingDemandErrorResponse;
        requestId = err.request_id;
        if (err.message) msg = err.message;
        else if (err.errors?.[0]?.message) msg = err.errors[0].message;
      } catch {
        // Non-JSON error body
      }
      throw new BookingDemandApiError(res.status, msg, requestId);
    }

    return (await res.json()) as BookingDemandEnvelope<T>;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'EUR';
    const body = buildSearchRequest(request, this.config);
    const envelope = await this.postJson<BookingDemandAccommodation[]>(
      '/accommodations/search',
      body,
      request.signal,
    );
    const offers: LodgingPropertyOffer[] = [];
    for (const acc of envelope.data) {
      const mapped = mapAccommodation(acc, request, currency);
      if (mapped) offers.push(mapped);
    }
    return offers;
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parts = decodeBookingDemandRateKey(request.rateKey);
    const currency = request.currency ?? this.config.defaultCurrency ?? 'EUR';
    const body: BookingDemandOrderPreviewRequest = {
      accommodation: {
        id: parts.accommodationId,
        booker: {
          country: this.config.bookerCountry,
          platform: this.config.platform ?? 'desktop',
        },
        checkin: parts.checkIn,
        checkout: parts.checkOut,
        products: [
          {
            id: parts.productId,
            allocation: { number_of_adults: parts.adults },
          },
        ],
      },
      currency,
    };
    const envelope = await this.postJson<BookingDemandOrderPreviewResponse>(
      '/orders/preview',
      body,
      request.signal,
    );
    return mapOrderPreview(parts, envelope.data, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    if (!request.holder.email?.trim()) {
      throw new Error('Booking.com Demand bookHotel requires holder.email');
    }
    const parts = decodeBookingDemandRateKey(request.rateKey);
    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        let orderToken = parts.orderToken;
        if (!orderToken) {
          const preview = await this.checkRate({
            rateKey: request.rateKey,
            signal: request.signal,
          });
          orderToken = decodeBookingDemandRateKey(preview.rateKey).orderToken;
        }
        if (!orderToken) {
          throw new Error('Booking.com Demand /orders/preview did not return an order_token');
        }
        const payload = buildOrderCreateRequest(orderToken, request);
        const envelope = await this.postJson<BookingDemandOrderCreateResponse>(
          '/orders/create',
          payload,
          request.signal,
        );
        return mapOrderCreateResponse(envelope.data, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'EUR';
    const envelope = await this.postJson<BookingDemandOrderDetail[]>(
      '/orders/details/accommodations',
      { orders: [bookingReference], currency },
    );
    const first = envelope.data[0];
    if (!first) {
      throw new BookingDemandApiError(404, `Order ${bookingReference} not found`);
    }
    return mapOrderDetail(first, bookingReference, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm cancellation penalty calculation base and free_cancellation_until timezone rules for Booking.com Demand v3.3 orders.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const body: BookingDemandOrderCancelRequest = { order: bookingReference };
        const envelope = await this.postJson<BookingDemandOrderCancelResponse>(
          '/orders/cancel',
          body,
        );
        return {
          bookingReference,
          status: envelope.data.status.toLowerCase() === 'cancelled' || envelope.data.status.toLowerCase() === 'canceled'
            ? 'cancelled'
            : envelope.data.status,
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.postJson<unknown>('/accommodations/constants', {});
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  BOOKING_DEMAND_PROD_BASE_URL,
  BOOKING_DEMAND_SANDBOX_BASE_URL,
  BOOKING_DEMAND_SPEC_URL,
  BOOKING_DEMAND_SPEC_VERSION,
  getBookingDemandBaseUrl,
  validateBookingDemandConfig,
} from './config.js';
export type { BookingDemandConfig, BookingDemandPlatform } from './config.js';
export { buildBookingDemandHeaders } from './auth.js';
export { bookingDemandCapabilities } from './capabilities.js';
export {
  BOOKING_DEMAND_SUPPLIER_ID,
  buildOrderCreateRequest,
  buildSearchRequest,
  decodeBookingDemandRateKey,
  encodeBookingDemandRateKey,
  mapAccommodation,
  mapOrderCreateResponse,
  mapOrderDetail,
  mapOrderPreview,
} from './mapper.js';
export type * from './types.js';
