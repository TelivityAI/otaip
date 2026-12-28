/**
 * Oracle OPERA Cloud OHIP Distribution v1 LodgingAdapter implementation.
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
import { OperaCloudAuthClient } from './auth.js';
import {
  validateOperaCloudConfig,
  type OperaCloudConfig,
} from './config.js';
import {
  OPERA_CLOUD_SUPPLIER_ID,
  buildOperaCreateReservationBody,
  decodeOperaRateKey,
  mapOperaCheckOffer,
  mapOperaCreateResponse,
  mapOperaGetResponse,
  mapOperaRoomStays,
} from './mapper.js';
import type {
  OperaCancelReservationResponse,
  OperaCheckOfferRequest,
  OperaCheckOfferResponse,
  OperaCreateReservationResponse,
  OperaGetReservationResponse,
  OperaShopOffersResponse,
} from './types.js';

export class OperaCloudApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'OperaCloudApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class OperaCloudAdapter implements LodgingAdapter {
  readonly supplierId = OPERA_CLOUD_SUPPLIER_ID;
  readonly supplierName = 'Oracle OPERA Cloud OHIP';

  private readonly config: OperaCloudConfig;
  private readonly auth: OperaCloudAuthClient;
  private readonly guard: BaseVerticalGuard;

  constructor(config: OperaCloudConfig) {
    this.config = validateOperaCloudConfig(config);
    this.auth = new OperaCloudAuthClient(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? false,
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { body?: unknown; includeTracingKey?: boolean; signal?: AbortSignal } = {},
  ): Promise<T> {
    const token = await this.auth.getAccessToken(options.signal);
    const headers = this.auth.buildHeaders(token, {
      includeTracingKey: options.includeTracingKey,
      includeContentType: options.body !== undefined,
    });
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    if (!res.ok) {
      let msg = `OPERA Cloud ${method} ${path} failed`;
      try {
        const err = (await res.json()) as { title?: string; detail?: string; message?: string };
        msg = err.detail ?? err.title ?? err.message ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new OperaCloudApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const hotelCode = this.config.defaultHotelCode ?? request.destination;
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({
      arrivalDate: request.checkIn,
      departureDate: request.checkOut,
      adults: String(request.adults),
    });
    if (request.childrenAges?.length) {
      params.set('children', String(request.childrenAges.length));
    }
    const response = await this.requestJson<OperaShopOffersResponse>(
      'GET',
      `/shop/v1/hotels/${encodeURIComponent(hotelCode)}/offers?${params.toString()}`,
      { signal: request.signal },
    );
    return mapOperaRoomStays(
      response.roomStays ?? [],
      hotelCode,
      request.checkIn,
      request.checkOut,
      request.adults,
      currency,
    );
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parts = decodeOperaRateKey(request.rateKey);
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const body: OperaCheckOfferRequest = {
      arrivalDate: parts.arrivalDate,
      departureDate: parts.departureDate,
      adults: parts.adults,
      bookingCode: parts.bookingCode,
      ...(parts.roomType ? { roomType: parts.roomType } : {}),
      ...(parts.ratePlanCode ? { ratePlanCode: parts.ratePlanCode } : {}),
    };
    const response = await this.requestJson<OperaCheckOfferResponse>(
      'POST',
      `/shop/v1/hotels/${encodeURIComponent(parts.hotelCode)}/offer`,
      { body, signal: request.signal },
    );
    return mapOperaCheckOffer(request.rateKey, response, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeOperaRateKey(request.rateKey);
    const currency = this.config.defaultCurrency ?? 'USD';
    const body = buildOperaCreateReservationBody(parts, request);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<OperaCreateReservationResponse>(
          'POST',
          `/book/v1/hotels/${encodeURIComponent(parts.hotelCode)}/reservations`,
          { body, includeTracingKey: true, signal: request.signal },
        );
        return mapOperaCreateResponse(res, request.clientReference, currency);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const hotelCode = this.config.defaultHotelCode;
    if (!hotelCode) {
      throw new Error('Oracle OPERA Cloud getHotelBooking requires defaultHotelCode in config');
    }
    const currency = this.config.defaultCurrency ?? 'USD';
    const res = await this.requestJson<OperaGetReservationResponse>(
      'GET',
      `/book/v1/hotels/${encodeURIComponent(hotelCode)}/reservations/${encodeURIComponent(bookingReference)}`,
      { includeTracingKey: true },
    );
    return mapOperaGetResponse(res, bookingReference, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    const hotelCode = this.config.defaultHotelCode;
    if (!hotelCode) {
      throw new Error('Oracle OPERA Cloud cancelHotelBooking requires defaultHotelCode in config');
    }
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm OPERA Cloud OHIP cancellation reason code and penalty calculation policy (deposit forfeit vs rate-plan rules).
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { hotelCode, bookingReference },
      fn: async () => {
        const res = await this.requestJson<OperaCancelReservationResponse>(
          'POST',
          `/book/v1/hotels/${encodeURIComponent(hotelCode)}/reservations/${encodeURIComponent(bookingReference)}/cancellations`,
          {
            body: { reservations: { hotelId: hotelCode } },
            includeTracingKey: true,
          },
        );
        return {
          bookingReference,
          status: 'cancelled',
          cancellationReference: res.cancellationNumber?.id,
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.auth.getAccessToken(undefined, true);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  OPERA_CLOUD_SPEC_URL,
  OPERA_CLOUD_SPEC_VERSION,
  validateOperaCloudConfig,
} from './config.js';
export type { OperaCloudConfig } from './config.js';
export { OperaCloudAuthClient } from './auth.js';
export { operaCloudCapabilities } from './capabilities.js';
export {
  OPERA_CLOUD_SUPPLIER_ID,
  buildOperaCreateReservationBody,
  decodeOperaRateKey,
  encodeOperaRateKey,
  mapOperaCheckOffer,
  mapOperaCreateResponse,
  mapOperaGetResponse,
  mapOperaRoomStays,
} from './mapper.js';
export type * from './types.js';
