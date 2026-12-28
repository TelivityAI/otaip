/**
 * Expedia Group Rapid API v3 LodgingAdapter implementation.
 *
 * Uses `BaseVerticalGuard` for unsafe money-path mutations (`bookHotel`,
 * `cancelHotelBooking`) so idempotency keys and `OutcomeUnknownError` semantics
 * are enforced consistently.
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
import { buildExpediaRapidHeaders } from './auth.js';
import {
  getExpediaRapidBaseUrl,
  validateExpediaRapidConfig,
  type ExpediaRapidConfig,
} from './config.js';
import {
  EXPEDIA_RAPID_SUPPLIER_ID,
  buildCreateItineraryRequest,
  buildOccupancyParams,
  decodeExpediaRateKey,
  mapItinerary,
  mapItineraryCreation,
  mapPriceCheckResponse,
  mapPropertyAvailability,
} from './mapper.js';
import type {
  ExpediaErrorResponse,
  ExpediaItinerary,
  ExpediaItineraryCreation,
  ExpediaPropertyAvailability,
  ExpediaRoomPriceCheck,
} from './types.js';

export class ExpediaRapidApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly errorType?: string;

  constructor(status: number, message: string, errorType?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'ExpediaRapidApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
    this.errorType = errorType;
  }
}

export class ExpediaRapidAdapter implements LodgingAdapter {
  readonly supplierId = EXPEDIA_RAPID_SUPPLIER_ID;
  readonly supplierName = 'Expedia Rapid';

  private readonly config: ExpediaRapidConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: ExpediaRapidConfig) {
    this.config = validateExpediaRapidConfig(config);
    this.baseUrl = getExpediaRapidBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options: {
      body?: unknown;
      customerIp?: string;
      signal?: AbortSignal;
      expectNoContent?: boolean;
    } = {},
  ): Promise<T> {
    const headers = buildExpediaRapidHeaders(this.config, {
      customerIp: options.customerIp,
      includeContentType: options.body !== undefined,
    });
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    if (!res.ok) {
      let msg = `Expedia Rapid ${method} ${path} failed with HTTP ${res.status}`;
      let errorType: string | undefined;
      try {
        const err = (await res.json()) as ExpediaErrorResponse;
        if (err.message) msg = err.message;
        errorType = err.type;
      } catch {
        // Non-JSON error body
      }
      throw new ExpediaRapidApiError(res.status, msg, errorType);
    }

    if (options.expectNoContent || res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm how destination strings map to Expedia Rapid property_id lists (/regions + /properties/geography vs caller-supplied IDs).
    const propertyIds = this.config.defaultPropertyIds?.length
      ? this.config.defaultPropertyIds
      : [request.destination];
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';

    const params = new URLSearchParams({
      checkin: request.checkIn,
      checkout: request.checkOut,
      currency,
      country_code: this.config.countryCode,
      language: this.config.language,
      rate_plan_count: String(this.config.ratePlanCount ?? 4),
      sales_channel: this.config.salesChannel ?? 'website',
      sales_environment: this.config.salesEnvironment ?? 'hotel_only',
    });
    for (const occ of buildOccupancyParams(request)) {
      params.append('occupancy', occ);
    }
    for (const id of propertyIds) {
      params.append('property_id', id);
    }

    const properties = await this.requestJson<ExpediaPropertyAvailability[]>(
      'GET',
      `/properties/availability?${params.toString()}`,
      { signal: request.signal },
    );

    const offers: LodgingPropertyOffer[] = [];
    for (const prop of properties) {
      const offer = mapPropertyAvailability(prop, currency);
      if (offer) offers.push(offer);
    }
    return offers;
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parts = decodeExpediaRateKey(request.rateKey);
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const path =
      `/properties/${encodeURIComponent(parts.propertyId)}` +
      `/rooms/${encodeURIComponent(parts.roomId)}` +
      `/rates/${encodeURIComponent(parts.rateId)}` +
      `?token=${encodeURIComponent(parts.token)}`;
    const response = await this.requestJson<ExpediaRoomPriceCheck>('GET', path, {
      signal: request.signal,
    });
    return mapPriceCheckResponse(request.rateKey, response, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    if (!request.holder.email?.trim()) {
      throw new Error('Expedia Rapid bookHotel requires holder.email');
    }
    const parts = decodeExpediaRateKey(request.rateKey);
    const payload = buildCreateItineraryRequest(request, this.config.defaultPhoneCountryCode);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<ExpediaItineraryCreation>(
          'POST',
          `/itineraries?token=${encodeURIComponent(parts.token)}`,
          { body: payload, signal: request.signal },
        );
        return mapItineraryCreation(res, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const itinerary = await this.requestJson<ExpediaItinerary>(
      'GET',
      `/itineraries/${encodeURIComponent(bookingReference)}`,
    );
    return mapItinerary(itinerary, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm cancellation penalty calculation base and nonrefundable_date_ranges semantics when canceling multi-room Expedia Rapid itineraries.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        await this.requestJson<void>(
          'DELETE',
          `/itineraries/${encodeURIComponent(bookingReference)}`,
          { expectNoContent: true },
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
      await this.requestJson<unknown>('GET', '/references/spoken-languages');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  EXPEDIA_RAPID_PROD_BASE_URL,
  EXPEDIA_RAPID_SANDBOX_BASE_URL,
  EXPEDIA_RAPID_SPEC_URL,
  EXPEDIA_RAPID_SPEC_VERSION,
  getExpediaRapidBaseUrl,
  validateExpediaRapidConfig,
} from './config.js';
export type {
  ExpediaRapidConfig,
  ExpediaRapidSalesChannel,
  ExpediaRapidSalesEnvironment,
} from './config.js';
export {
  buildExpediaRapidAuthorization,
  buildExpediaRapidHeaders,
  computeExpediaRapidSignature,
} from './auth.js';
export { expediaRapidCapabilities } from './capabilities.js';
export {
  EXPEDIA_RAPID_SUPPLIER_ID,
  buildCreateItineraryRequest,
  buildOccupancyParams,
  decodeExpediaRateKey,
  encodeExpediaRateKey,
  extractTokenFromLink,
  mapItinerary,
  mapItineraryCreation,
  mapPriceCheckResponse,
  mapPropertyAvailability,
} from './mapper.js';
export type * from './types.js';
