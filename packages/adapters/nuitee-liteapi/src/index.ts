/**
 * Nuitee Connect / LiteAPI v3.0 LodgingAdapter implementation.
 *
 * Uses separate verified hosts:
 *   - Search & hotel data: `https://api.liteapi.travel/v3.0`
 *   - Booking lifecycle:   `https://book.liteapi.travel/v3.0`
 *
 * Only non-PAN payment methods (`ACC_CREDIT_CARD`, `WALLET`, `CREDIT`) are sent.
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
import { buildNuiteeHeaders } from './auth.js';
import {
  NUITEE_API_BASE_URL,
  NUITEE_BOOK_BASE_URL,
  validateNuiteeConfig,
  type NuiteeLiteApiConfig,
} from './config.js';
import {
  NUITEE_SUPPLIER_ID,
  buildNuiteeBookRequest,
  buildNuiteeSearchRequest,
  mapNuiteeBooking,
  mapNuiteeHotelRate,
  mapNuiteePrebook,
} from './mapper.js';
import type {
  NuiteeBookingResponse,
  NuiteeCancelResponse,
  NuiteeErrorResponse,
  NuiteePrebookRequest,
  NuiteePrebookResponse,
  NuiteeSearchResponse,
} from './types.js';

export class NuiteeLiteApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'NuiteeLiteApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class NuiteeLiteApiAdapter implements LodgingAdapter {
  readonly supplierId = NUITEE_SUPPLIER_ID;
  readonly supplierName = 'Nuitee Connect / LiteAPI';

  private readonly config: NuiteeLiteApiConfig;
  private readonly apiBaseUrl: string;
  private readonly bookBaseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: NuiteeLiteApiConfig) {
    this.config = validateNuiteeConfig(config);
    this.apiBaseUrl = this.config.apiBaseUrl ?? NUITEE_API_BASE_URL;
    this.bookBaseUrl = this.config.bookBaseUrl ?? NUITEE_BOOK_BASE_URL;
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? !this.config.apiKey.startsWith('sand_'),
    });
  }

  private async requestJson<T>(
    baseUrl: string,
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: buildNuiteeHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Nuitee LiteAPI ${method} ${path} failed`;
      try {
        const err = (await res.json()) as NuiteeErrorResponse;
        msg = err.error?.message ?? err.error?.description ?? err.message ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new NuiteeLiteApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const body = buildNuiteeSearchRequest(request, this.config);
    const res = await this.requestJson<NuiteeSearchResponse>(
      this.apiBaseUrl,
      'POST',
      '/hotels/rates',
      body,
      request.signal,
    );
    const offers: LodgingPropertyOffer[] = [];
    for (const hotel of res.data ?? []) {
      const offer = mapNuiteeHotelRate(hotel, currency);
      if (offer) offers.push(offer);
    }
    return offers;
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const body: NuiteePrebookRequest = {
      offerId: request.rateKey,
      usePaymentSdk: false,
    };
    const res = await this.requestJson<NuiteePrebookResponse>(
      this.bookBaseUrl,
      'POST',
      '/rates/prebook',
      body,
      request.signal,
    );
    return mapNuiteePrebook(request.rateKey, res, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const method = this.config.paymentMethod ?? 'ACC_CREDIT_CARD';
    const payload = buildNuiteeBookRequest(request.rateKey, request, method);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<NuiteeBookingResponse>(
          this.bookBaseUrl,
          'POST',
          '/rates/book',
          payload,
          request.signal,
        );
        if (!res.data) {
          throw new NuiteeLiteApiError(502, 'Nuitee LiteAPI /rates/book returned empty data');
        }
        return mapNuiteeBooking(res.data, request.clientReference, currency);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const res = await this.requestJson<NuiteeBookingResponse>(
      this.bookBaseUrl,
      'GET',
      `/bookings/${encodeURIComponent(bookingReference)}`,
    );
    if (!res.data) {
      throw new NuiteeLiteApiError(404, `Booking ${bookingReference} not found`);
    }
    return mapNuiteeBooking(res.data, '', currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Nuitee LiteAPI cancellation_fee vs refund_amount reconciliation rules and mandatory fee treatment.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const res = await this.requestJson<NuiteeCancelResponse>(
          this.bookBaseUrl,
          'PUT',
          `/bookings/${encodeURIComponent(bookingReference)}`,
        );
        const data = res.data;
        return {
          bookingReference: data?.bookingId ?? bookingReference,
          status:
            data?.status?.toUpperCase() === 'CANCELLED' ||
            data?.status?.toUpperCase() === 'CANCELED' ||
            !data?.status
              ? 'cancelled'
              : data.status,
          ...(typeof data?.cancellation_fee === 'number'
            ? {
                penaltyAmount: {
                  amount: data.cancellation_fee.toFixed(2),
                  currency: data.currency ?? this.config.defaultCurrency ?? 'USD',
                },
              }
            : {}),
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>(this.apiBaseUrl, 'GET', '/data/currencies');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  NUITEE_API_BASE_URL,
  NUITEE_BOOKING_SPEC_URL,
  NUITEE_BOOK_BASE_URL,
  NUITEE_HOTEL_DATA_SPEC_URL,
  NUITEE_SEARCH_SPEC_URL,
  NUITEE_SPEC_VERSION,
  validateNuiteeConfig,
} from './config.js';
export type { NuiteeLiteApiConfig, NuiteePaymentMethod } from './config.js';
export { buildNuiteeHeaders } from './auth.js';
export { nuiteeLiteApiCapabilities } from './capabilities.js';
export {
  NUITEE_SUPPLIER_ID,
  buildNuiteeBookRequest,
  buildNuiteeSearchRequest,
  mapNuiteeBooking,
  mapNuiteeHotelRate,
  mapNuiteePrebook,
} from './mapper.js';
export type * from './types.js';
