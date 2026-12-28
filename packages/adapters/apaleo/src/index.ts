/**
 * Apaleo PMS API v1 LodgingAdapter implementation.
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
import { ApaleoAuthClient } from './auth.js';
import {
  getApaleoBaseUrl,
  validateApaleoConfig,
  type ApaleoConfig,
} from './config.js';
import {
  APALEO_SUPPLIER_ID,
  buildApaleoCreateBooking,
  decodeApaleoRateKey,
  mapApaleoBookingCreated,
  mapApaleoOffers,
  mapApaleoReservation,
} from './mapper.js';
import type {
  ApaleoBookingCreatedResponse,
  ApaleoMessageItemCollection,
  ApaleoPropertyListResponse,
  ApaleoReservationModel,
  ApaleoStayOffersResponse,
} from './types.js';

export class ApaleoApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'ApaleoApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class ApaleoAdapter implements LodgingAdapter {
  readonly supplierId = APALEO_SUPPLIER_ID;
  readonly supplierName = 'Apaleo PMS';

  private readonly config: ApaleoConfig;
  private readonly baseUrl: string;
  private readonly auth: ApaleoAuthClient;
  private readonly guard: BaseVerticalGuard;

  constructor(config: ApaleoConfig) {
    this.config = validateApaleoConfig(config);
    this.baseUrl = getApaleoBaseUrl(this.config);
    this.auth = new ApaleoAuthClient(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {},
  ): Promise<T | undefined> {
    const token = await this.auth.getAccessToken(options.signal);
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.auth.buildHeaders(token, {
        includeContentType: options.body !== undefined,
        ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      }),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    if (!res.ok) {
      let msg = `Apaleo ${method} ${path} failed`;
      try {
        const err = (await res.json()) as ApaleoMessageItemCollection;
        if (err.messages?.length) {
          msg = err.messages.join('; ');
        }
      } catch {
        // Non-JSON error body
      }
      throw new ApaleoApiError(res.status, msg);
    }

    if (res.status === 204) return undefined;
    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const propertyId = this.config.defaultPropertyId ?? request.destination;
    const params = new URLSearchParams({
      propertyId,
      arrival: request.checkIn,
      departure: request.checkOut,
      adults: String(request.adults),
    });
    if (request.childrenAges?.length) {
      params.set('childrenAges', request.childrenAges.join(','));
    }
    if (this.config.channelCode) {
      params.set('channelCode', this.config.channelCode);
    }

    const res = await this.requestJson<ApaleoStayOffersResponse>(
      'GET',
      `/booking/v1/offers?${params.toString()}`,
      { signal: request.signal },
    );
    if (!res) return [];
    return mapApaleoOffers(res, request.adults, request.childrenAges);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeApaleoRateKey(request.rateKey);
    const payload = buildApaleoCreateBooking(
      parts,
      request,
      this.config.channelCode ?? 'Ibe',
    );

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<ApaleoBookingCreatedResponse>(
          'POST',
          '/booking/v1/bookings',
          {
            body: payload,
            idempotencyKey: request.idempotencyKey,
            signal: request.signal,
          },
        );
        if (!res) {
          throw new ApaleoApiError(500, 'Apaleo POST /booking/v1/bookings returned empty body');
        }
        return mapApaleoBookingCreated(res, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const res = await this.requestJson<ApaleoReservationModel>(
      'GET',
      `/booking/v1/reservations/${encodeURIComponent(bookingReference)}`,
    );
    if (!res) {
      throw new ApaleoApiError(404, `Apaleo reservation ${bookingReference} returned empty body`);
    }
    return mapApaleoReservation(res);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Apaleo cancellation fee invoicing/folio posting and guarantee release rules when canceling via reservation-actions/{id}/cancel.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        await this.requestJson<void>(
          'PUT',
          `/booking/v1/reservation-actions/${encodeURIComponent(bookingReference)}/cancel`,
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
      await this.requestJson<ApaleoPropertyListResponse>(
        'GET',
        '/inventory/v1/properties?pageSize=1',
      );
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  APALEO_API_BASE_URL,
  APALEO_BOOKING_SPEC_URL,
  APALEO_INVENTORY_SPEC_URL,
  APALEO_SPEC_VERSION,
  APALEO_TOKEN_URL,
  getApaleoBaseUrl,
  validateApaleoConfig,
} from './config.js';
export type { ApaleoChannelCode, ApaleoConfig } from './config.js';
export { ApaleoAuthClient } from './auth.js';
export { apaleoCapabilities } from './capabilities.js';
export {
  APALEO_SUPPLIER_ID,
  buildApaleoCreateBooking,
  decodeApaleoRateKey,
  encodeApaleoRateKey,
  mapApaleoBookingCreated,
  mapApaleoOffers,
  mapApaleoReservation,
} from './mapper.js';
export type * from './types.js';
