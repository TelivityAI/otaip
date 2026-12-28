/**
 * Kyte API v3 (`v3.1.28`) ConnectAdapter.
 *
 * Verified live OpenAPI 3.0.3 spec embedded in:
 *   https://docs.gokyte.com/v3/index.html
 *
 * Authentication: `x-api-key` header plus per-request `x-request-id` UUID
 * (and optional `x-transaction-id` correlation UUID).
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
import { buildKyteHeaders } from './auth.js';
import { getKyteBaseUrl, validateKyteConfig, type KyteConfig } from './config.js';
import {
  buildKyteBookRequest,
  buildKyteShopRequest,
  mapKyteBookResponse,
  mapKyteBookingStatus,
  mapKyteOfferDetails,
  mapKyteShopResponse,
} from './mapper.js';
import type {
  KyteBaseResponse,
  KyteBookFlightResponse,
  KyteConfirmChangeResponse,
  KyteEstimateCancelRequest,
  KyteEstimateCancelResponse,
  KyteOfferDetailsRequest,
  KyteOfferDetailsResponse,
  KyteRetrieveBookingRequest,
  KyteRetrieveBookingResponse,
  KyteShopFlightResponse,
} from './types.js';

export class KyteAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'kyte';
  readonly supplierName = 'Kyte API v3';
  private readonly config: KyteConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateKyteConfig(config);
    this.baseUrl = getKyteBaseUrl(this.config);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const req = buildKyteShopRequest(input);
      const query =
        input.preferredAirlines && input.preferredAirlines.length > 0
          ? `?airlines=${encodeURIComponent(input.preferredAirlines.join(','))}`
          : '';
      const data = await this.post<KyteShopFlightResponse>(
        `/api/v3/flights/shop${query}`,
        req,
        'searchFlights',
      );
      return mapKyteShopResponse(data, input.currency ?? this.config.defaultCurrency);
    });
  }

  async priceItinerary(
    offerId: string,
    passengers: PassengerCount,
  ): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const req: KyteOfferDetailsRequest = { offerIds: [offerId] };
      const data = await this.post<KyteOfferDetailsResponse>(
        '/api/v3/flights/shop/offer-details',
        req,
        'priceItinerary',
      );
      return mapKyteOfferDetails(
        data,
        offerId,
        passengers,
        this.config.defaultCurrency,
      );
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const req = buildKyteBookRequest(input, this.config);
      const data = await this.post<KyteBookFlightResponse>(
        '/api/v3/flights/book',
        req,
        'createBooking',
      );
      return mapKyteBookResponse(data, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const req: KyteRetrieveBookingRequest = {
        requestedInfo: ['PNR', 'passengerDetails', 'itinerary', 'ticketInfo'],
        forceRefresh: false,
      };
      const data = await this.post<KyteRetrieveBookingResponse>(
        `/api/v3/flights/book/retrieve/${encodeURIComponent(bookingId)}`,
        req,
        'getBookingStatus',
      );
      return mapKyteBookingStatus(
        data.booking,
        bookingId,
        this.config.defaultCurrency,
      );
    });
  }

  async cancelBooking(
    bookingId: string,
  ): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [LCC] Kyte cancellation is a two-step estimate+confirm flow requiring `refundTo` after ticketing; confirm per-carrier `possibleActions` gating and refundTo selection before live cancellations.
    return this.withRetry('cancelBooking', async () => {
      const estimateReq: KyteEstimateCancelRequest = {
        refundTo: 'originalFoP',
        retainItinerary: false,
      };
      const estimate = await this.post<KyteEstimateCancelResponse>(
        `/api/v3/booking/estimate/cancel/${encodeURIComponent(bookingId)}`,
        estimateReq,
        'cancelBooking:estimate',
      );
      if (estimate.status !== 'ok' || !estimate.estimationId) {
        return {
          success: false,
          message:
            estimate.errors?.map((e) => e.message).join('; ') ??
            'Cancel estimation failed',
        };
      }
      const confirm = await this.post<KyteConfirmChangeResponse>(
        `/api/v3/booking/change/confirm/${encodeURIComponent(estimate.estimationId)}`,
        {},
        'cancelBooking:confirm',
      );
      const ok = confirm.status === 'ok';
      return {
        success: ok,
        message: ok
          ? `Cancelled booking ${bookingId}`
          : (confirm.errors?.map((e) => e.message).join('; ') ?? 'Cancel confirmation failed'),
      };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/api/v3/flights/shop/offer-details`,
        {
          method: 'POST',
          headers: buildKyteHeaders(this.config),
          body: JSON.stringify({ offerIds: [] }),
        },
        5_000,
      );
      const healthy =
        response.status < 500 &&
        response.status !== 401 &&
        response.status !== 403;
      return { healthy, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async post<T extends KyteBaseResponse>(
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: buildKyteHeaders(this.config),
      body: JSON.stringify(body),
    });

    if (response.status === 401 || response.status === 403) {
      throw new ConnectError(
        `${operation}: Authentication failed (${response.status})`,
        this.supplierId,
        operation,
        false,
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

export { KyteOrderOperations } from './order-operations.js';
export { buildKyteHeaders } from './auth.js';
export { kyteCapabilities } from './capabilities.js';
export {
  KYTE_DOCS_URL,
  KYTE_SANDBOX_BASE_URL,
  KYTE_SPEC_VERSION,
  getKyteBaseUrl,
  kyteConfigSchema,
  validateKyteConfig,
} from './config.js';
export type { KyteConfig } from './config.js';
export { kyteMoney, minorUnitsToDecimal } from './mapper.js';
export type * from './types.js';
