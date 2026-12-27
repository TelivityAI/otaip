/**
 * PKFARE REST/JSON air aggregator adapter for @otaip/connect.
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
import { buildPkfareAuthHeaders } from './auth.js';
import { getBaseUrl, validatePkfareConfig, type PkfareConfig } from './config.js';
import {
  mapBookingResponse,
  mapBookRequest,
  mapCancelResponse,
  mapOrderDetailResponse,
  mapPricingResponse,
  mapSearchRequest,
  mapSearchResponse,
} from './mapper.js';
import type {
  PkfareBookingResponse,
  PkfareCancelResponse,
  PkfareEnvelope,
  PkfarePricingResponse,
  PkfareShoppingResponse,
} from './types.js';

export class PkfareAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'pkfare';
  readonly supplierName = 'PKFARE';
  private readonly config: PkfareConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validatePkfareConfig(config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.config.partnerId);
      const data = await this.pkfarePost<PkfareShoppingResponse>(
        '/shoppingV2',
        body,
        'searchFlights',
      );
      return mapSearchResponse(data, this.config.defaultCurrency, input.passengers);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const data = await this.pkfarePost<PkfarePricingResponse>(
        '/precisePricing_V4',
        {
          authentication: { partnerId: this.config.partnerId },
          pricing: { solutionId: offerId },
        },
        'priceItinerary',
      );
      return mapPricingResponse(data, offerId, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const body = mapBookRequest(input, this.config.partnerId);
      const data = await this.pkfarePost<PkfareBookingResponse>(
        '/preciseBooking_V2',
        body,
        'createBooking',
      );
      return mapBookingResponse(data, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const data = await this.pkfarePost<PkfareBookingResponse>(
        '/orderDetail',
        {
          authentication: { partnerId: this.config.partnerId },
          orderNum: bookingId,
        },
        'getBookingStatus',
      );
      return mapOrderDetailResponse(data, bookingId, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    // TODO: DOMAIN_QUESTION: [GDS] Confirm PKFARE ticketing TTL, payment/deposit settlement, and endorsement requirements before live issuance.
    return this.withRetry('requestTicketing', async () => {
      const data = await this.pkfarePost<PkfareBookingResponse>(
        '/ticketing',
        {
          authentication: { partnerId: this.config.partnerId },
          orderNum: bookingId,
        },
        'requestTicketing',
      );
      return mapOrderDetailResponse(data, bookingId, this.config.defaultCurrency);
    });
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [Other] Confirm PKFARE cancel vs void vs refund routing and supplier-specific cancellation penalty rules.
    return this.withRetry('cancelBooking', async () => {
      const data = await this.pkfarePost<PkfareCancelResponse>(
        '/cancel',
        {
          authentication: { partnerId: this.config.partnerId },
          orderNum: bookingId,
        },
        'cancelBooking',
      );
      return mapCancelResponse(data, bookingId);
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const payload = JSON.stringify({
        authentication: { partnerId: this.config.partnerId },
        orderNum: 'HEALTH',
      });
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/orderDetail`,
        {
          method: 'POST',
          headers: {
            ...buildPkfareAuthHeaders(this.config, payload),
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: payload,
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

  private async pkfarePost<T>(path: string, body: unknown, operation: string): Promise<T> {
    const payload = JSON.stringify(body);
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        ...buildPkfareAuthHeaders(this.config, payload),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: payload,
    });

    if (response.status === 401) {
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

    const envelope = (await response.json()) as PkfareEnvelope<T>;
    if (envelope.errorCode !== '0') {
      throw new ConnectError(
        `${operation} error ${envelope.errorCode}: ${envelope.errorMsg ?? 'Unknown'}`,
        this.supplierId,
        operation,
        false,
      );
    }

    return envelope.data as T;
  }
}
