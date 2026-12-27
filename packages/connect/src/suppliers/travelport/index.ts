/**
 * Travelport+ REST Air supplier adapter for @otaip/connect.
 *
 * Implements ConnectAdapter over Travelport+ JSON Air API v11 with OAuth2
 * token caching, BaseAdapter resilience (RL + CB + unsafe auto-retry disabled),
 * and full GuardedConnectAdapter compatibility.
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
import { TravelportAuth } from './auth.js';
import { getBaseUrl, validateTravelportConfig, type TravelportConfig } from './config.js';
import {
  mapCancelResponse,
  mapCreateBookingRequest,
  mapPriceResponse,
  mapReservationToBookingResult,
  mapReservationToStatusResult,
  mapSearchRequest,
  mapSearchResponse,
} from './mapper.js';
import type {
  TravelportCancelResponse,
  TravelportPriceResponse,
  TravelportReservationResponse,
  TravelportSearchResponse,
} from './types.js';

export class TravelportAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'travelport';
  readonly supplierName = 'Travelport+ GDS';
  private readonly config: TravelportConfig;
  private readonly auth: TravelportAuth;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateTravelportConfig(config);
    this.auth = new TravelportAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.config);
      const response = await this.travelportRequest<TravelportSearchResponse>(
        'POST',
        `${this.baseUrl}/air/catalog/search/catalogproductofferings`,
        body,
        'searchFlights',
      );
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const body = {
        OfferQueryBuildFromCatalogProductOfferings: {
          BuildFromCatalogProductOfferingsRequest: {
            offerIdentifier: { value: offerId },
          },
        },
      };
      const response = await this.travelportRequest<TravelportPriceResponse>(
        'POST',
        `${this.baseUrl}/air/price/offers/buildfromcatalogproductofferings`,
        body,
        'priceItinerary',
      );
      return mapPriceResponse(response, offerId, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const body = mapCreateBookingRequest(input);
      const response = await this.travelportRequest<TravelportReservationResponse>(
        'POST',
        `${this.baseUrl}/air/book/reservation/reservations`,
        body,
        'createBooking',
      );
      if (response.Result?.Error?.length) {
        throw new ConnectError(
          `Booking error: ${response.Result.Error.map((e) => e.Message ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'createBooking',
          false,
        );
      }
      return mapReservationToBookingResult(response, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.travelportRequest<TravelportReservationResponse>(
        'GET',
        `${this.baseUrl}/air/book/reservation/reservations/${encodeURIComponent(bookingId)}`,
        undefined,
        'getBookingStatus',
      );
      return mapReservationToStatusResult(response, bookingId, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('requestTicketing', async () => {
      // TODO: DOMAIN_QUESTION: [GDS] Confirm Travelport+ ticketing form-of-payment and commission/endorsement requirements prior to live issuance.
      const body = {
        TicketQueryBuildFromReservation: {
          reservationId: bookingId,
        },
      };
      const response = await this.travelportRequest<TravelportReservationResponse>(
        'POST',
        `${this.baseUrl}/air/ticket/tickets`,
        body,
        'requestTicketing',
      );
      if (response.Result?.Error?.length) {
        throw new ConnectError(
          `Ticketing error: ${response.Result.Error.map((e) => e.Message ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'requestTicketing',
          false,
        );
      }
      return mapReservationToStatusResult(response, bookingId, this.config.defaultCurrency);
    });
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    return this.withRetry('cancelBooking', async () => {
      const response = await this.travelportRequest<TravelportCancelResponse>(
        'DELETE',
        `${this.baseUrl}/air/book/reservation/reservations/${encodeURIComponent(bookingId)}`,
        undefined,
        'cancelBooking',
      );
      return mapCancelResponse(response, bookingId);
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const token = await this.auth.getToken();
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/air/book/reservation/reservations/HEALTH`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'XAUTH_TRAVELPORT_ACCESSGROUP': this.config.accessGroup,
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

  private async travelportRequest<T>(
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const token = await this.auth.getToken();
    const response = await this.fetchWithTimeout(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'XAUTH_TRAVELPORT_ACCESSGROUP': this.config.accessGroup,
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
