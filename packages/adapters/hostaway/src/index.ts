/**
 * Hostaway REST API v1 LodgingAdapter implementation.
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
import { HostawayAuthClient } from './auth.js';
import {
  getHostawayBaseUrl,
  validateHostawayConfig,
  type HostawayConfig,
} from './config.js';
import {
  HOSTAWAY_SUPPLIER_ID,
  buildHostawayReservationWrite,
  decodeHostawayRateKey,
  mapHostawayListings,
  mapHostawayPriceDetails,
  mapHostawayReservation,
} from './mapper.js';
import type {
  HostawayEnvelope,
  HostawayListing,
  HostawayPriceDetailsResponse,
  HostawayReservation,
} from './types.js';

export class HostawayApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'HostawayApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class HostawayAdapter implements LodgingAdapter {
  readonly supplierId = HOSTAWAY_SUPPLIER_ID;
  readonly supplierName = 'Hostaway';

  private readonly config: HostawayConfig;
  private readonly baseUrl: string;
  private readonly auth: HostawayAuthClient;
  private readonly guard: BaseVerticalGuard;

  constructor(config: HostawayConfig) {
    this.config = validateHostawayConfig(config);
    this.baseUrl = getHostawayBaseUrl(this.config);
    this.auth = new HostawayAuthClient(this.config, this.baseUrl);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    const token = await this.auth.getAccessToken(options.signal);
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.auth.buildHeaders(token, options.body !== undefined),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    let envelope: HostawayEnvelope<T> | undefined;
    try {
      envelope = (await res.json()) as HostawayEnvelope<T>;
    } catch {
      // Non-JSON response
    }

    if (!res.ok) {
      throw new HostawayApiError(
        res.status,
        envelope?.message ?? `Hostaway ${method} ${path} failed`,
      );
    }

    if (!envelope || envelope.status === 'fail' || envelope.result === undefined) {
      throw new HostawayApiError(
        res.status,
        envelope?.message ?? `Hostaway ${method} ${path} returned status=${envelope?.status ?? 'empty'}`,
      );
    }

    return envelope.result;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const children = request.childrenAges?.length ?? 0;
    const params = new URLSearchParams({
      availabilityDateStart: request.checkIn,
      availabilityDateEnd: request.checkOut,
      availabilityGuestNumber: String(request.adults + children),
      isBookingEngineActive: '1',
    });
    if (request.destination) {
      params.set('city', request.destination);
    }

    const listings = await this.requestJson<HostawayListing[]>(
      'GET',
      `/listings?${params.toString()}`,
      { signal: request.signal },
    );
    return mapHostawayListings(
      listings,
      request.checkIn,
      request.checkOut,
      request.adults,
      children,
      currency,
    );
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parts = decodeHostawayRateKey(request.rateKey);
    const currency = request.currency ?? parts.currency;
    const priceDetails = await this.requestJson<HostawayPriceDetailsResponse>(
      'POST',
      `/listings/${parts.listingId}/calendar/priceDetails`,
      {
        body: {
          startingDate: parts.arrivalDate,
          endingDate: parts.departureDate,
          numberOfGuests: parts.adults + parts.children,
          version: 2,
        },
        signal: request.signal,
      },
    );
    return mapHostawayPriceDetails(request.rateKey, parts, priceDetails, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeHostawayRateKey(request.rateKey);
    const payload = buildHostawayReservationWrite(
      parts,
      request,
      this.config.channelId ?? 2000,
    );

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<HostawayReservation>(
          'POST',
          '/reservations',
          { body: payload, signal: request.signal },
        );
        return mapHostawayReservation(res, parts.currency, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const res = await this.requestJson<HostawayReservation>(
      'GET',
      `/reservations/${encodeURIComponent(bookingReference)}`,
    );
    return mapHostawayReservation(res, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Hostaway cancellation actor (`cancelledBy: 'guest' | 'host'`) and channel-specific cancellationPolicyDetails penalty computation.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        await this.requestJson<HostawayReservation>(
          'PUT',
          `/reservations/${encodeURIComponent(bookingReference)}/statuses/cancelled`,
          { body: { cancelledBy: 'guest' } },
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
      await this.requestJson<HostawayListing[]>('GET', '/listings?limit=1');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  HOSTAWAY_API_BASE_URL,
  HOSTAWAY_DOCS_URL,
  HOSTAWAY_SPEC_VERSION,
  getHostawayBaseUrl,
  validateHostawayConfig,
} from './config.js';
export type { HostawayConfig, HostawayCreateChannelId } from './config.js';
export { HostawayAuthClient } from './auth.js';
export { hostawayCapabilities } from './capabilities.js';
export {
  HOSTAWAY_SUPPLIER_ID,
  buildHostawayReservationWrite,
  countNights,
  decodeHostawayRateKey,
  encodeHostawayRateKey,
  fromHostawayBool,
  mapHostawayListings,
  mapHostawayPriceDetails,
  mapHostawayReservation,
  toHostawayBool,
} from './mapper.js';
export type * from './types.js';
