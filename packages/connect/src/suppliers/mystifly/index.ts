/**
 * Mystifly (MyFareBox) REST/JSON air aggregator adapter for @otaip/connect.
 */

import { BaseAdapter, ConnectError, type BaseAdapterResilienceConfig } from '../../base-adapter.js';
import type {
  BookingResult,
  BookingStatusResult,
  ConnectAdapter,
  CreateBookingInput,
  FlightOffer,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import { MystiflyAuth } from './auth.js';
import { getBaseUrl, validateMystiflyConfig, type MystiflyConfig } from './config.js';
import {
  mapBookRequest,
  mapBookResponse,
  mapCancelResponse,
  mapRevalidateResponse,
  mapSearchRequest,
  mapSearchResponse,
  mapTripDetailsResponse,
} from './mapper.js';
import type {
  MystiflyBookResponse,
  MystiflyCancelResponse,
  MystiflyRevalidateResponse,
  MystiflySearchResponse,
  MystiflyTripDetailsResponse,
} from './types.js';

export class MystiflyAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'mystifly';
  readonly supplierName = 'Mystifly (MyFareBox)';
  private readonly config: MystiflyConfig;
  private readonly auth: MystiflyAuth;
  private readonly baseUrl: string;
  private readonly target: 'Test' | 'Production';

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateMystiflyConfig(config);
    this.auth = new MystiflyAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
    this.target = this.config.target ?? (this.config.environment === 'prod' ? 'Production' : 'Test');
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.target);
      const response = await this.mfRequest<MystiflySearchResponse>(
        'POST',
        '/v1/Search/Flight',
        body,
        'searchFlights',
      );
      if (response.Errors?.length) {
        throw new ConnectError(
          `Search error: ${response.Errors.map((e) => e.Message ?? e.Code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'searchFlights',
          false,
        );
      }
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const response = await this.mfRequest<MystiflyRevalidateResponse>(
        'POST',
        '/v1/Revalidate/Flight',
        { Target: this.target, FareSourceCode: offerId },
        'priceItinerary',
      );
      if (response.Errors?.length) {
        throw new ConnectError(
          `Revalidate error: ${response.Errors.map((e) => e.Message ?? e.Code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'priceItinerary',
          false,
        );
      }
      return mapRevalidateResponse(response, offerId, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const body = mapBookRequest(input, this.target);
      const response = await this.mfRequest<MystiflyBookResponse>(
        'POST',
        '/v1/Book/Flight',
        body,
        'createBooking',
      );
      if (response.Errors?.length) {
        throw new ConnectError(
          `Book error: ${response.Errors.map((e) => e.Message ?? e.Code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'createBooking',
          false,
        );
      }
      return mapBookResponse(response, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.mfRequest<MystiflyTripDetailsResponse>(
        'GET',
        `/v1/TripDetails/${encodeURIComponent(bookingId)}`,
        undefined,
        'getBookingStatus',
      );
      return mapTripDetailsResponse(response, bookingId, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    // TODO: DOMAIN_QUESTION: [GDS] Confirm Mystifly MyFareBox ticketing time-limit (TTL) rules, form of payment, and commission/endorsement requirements prior to live issuance.
    return this.withRetry('requestTicketing', async () => {
      const response = await this.mfRequest<MystiflyTripDetailsResponse>(
        'POST',
        '/v1/OrderTicket/Flight',
        { Target: this.target, UniqueID: bookingId },
        'requestTicketing',
      );
      if (response.Errors?.length) {
        throw new ConnectError(
          `Ticketing error: ${response.Errors.map((e) => e.Message ?? e.Code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'requestTicketing',
          false,
        );
      }
      return mapTripDetailsResponse(response, bookingId, this.config.defaultCurrency);
    });
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [Other] Confirm Mystifly cancel vs void window vs refund routing and fare-source cancellation penalty rules.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.mfRequest<MystiflyCancelResponse>(
        'POST',
        '/v1/Cancel/Flight',
        { Target: this.target, UniqueID: bookingId },
        'cancelBooking',
      );
      return mapCancelResponse(response, bookingId);
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const sessionId = await this.auth.getSessionId();
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/TripDetails/HEALTH`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${sessionId}`,
            Accept: 'application/json',
          },
        },
        5_000,
      );
      return {
        healthy: response.status !== 503,
        latencyMs: Date.now() - start,
      };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async mfRequest<T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const sessionId = await this.auth.getSessionId();
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${sessionId}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (response.status === 401) {
      this.auth.invalidate();
      throw new ConnectError(
        `${operation}: Authentication failed (401)`,
        this.supplierId,
        operation,
        true,
      );
    }

    if (!response.ok) {
      throw new ConnectError(
        `${operation} failed: ${response.status} ${response.statusText}`,
        this.supplierId,
        operation,
        response.status >= 500,
      );
    }

    return (await response.json()) as T;
  }
}
