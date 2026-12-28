/**
 * AirGateway NDC JSON API v1.2 ConnectAdapter.
 *
 * Verified live specification: https://api.airgateway.net/v1.2/swagger.json
 * (Swagger 2.0, info.version "1.2", 34 paths).
 *
 * Auth headers: `Authorization` (API key), `Ag-Agency`, and `Ag-Providers`.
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
import { buildAirGatewayHeaders } from './auth.js';
import {
  getAirGatewayBaseUrl,
  validateAirGatewayConfig,
  type AirGatewayConfig,
} from './config.js';
import {
  buildAirGatewayPassengerCounts,
  buildAirGatewayPassengers,
  buildAirShoppingRequest,
  mapAirShoppingOffer,
  mapOfferPriceResponse,
  mapOrderToBookingResult,
  mapOrderToBookingStatus,
} from './mapper.js';
import type {
  AirGatewayAirDocIssuePayload,
  AirGatewayAirShoppingMedia,
  AirGatewayOfferPriceMedia,
  AirGatewayOfferPricePayload,
  AirGatewayOrderCancelMedia,
  AirGatewayOrderCancelPayload,
  AirGatewayOrderCreateMedia,
  AirGatewayOrderCreatePayload,
  AirGatewayOrderRetrievePayload,
} from './types.js';

export class AirGatewayAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'airgateway';
  readonly supplierName = 'AirGateway NDC';
  private readonly config: AirGatewayConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAirGatewayConfig(config);
    this.baseUrl = getAirGatewayBaseUrl(this.config);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const payload = buildAirShoppingRequest(input);
      const data = await this.post<AirGatewayAirShoppingMedia>(
        '/AirShopping',
        payload,
        'searchFlights',
      );
      const offers: FlightOffer[] = [];
      for (const item of data.result ?? []) {
        const mapped = mapAirShoppingOffer(
          item,
          input.currency ?? this.config.defaultCurrency,
        );
        if (mapped) offers.push(mapped);
      }
      return offers;
    });
  }

  async priceItinerary(
    offerId: string,
    passengers: PassengerCount,
  ): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const payload: AirGatewayOfferPricePayload = {
        offerID: offerId,
        passengers: buildAirGatewayPassengerCounts(passengers),
      };
      const data = await this.post<AirGatewayOfferPriceMedia>(
        '/OfferPrice',
        payload,
        'priceItinerary',
      );
      return mapOfferPriceResponse(data, this.config.defaultCurrency);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const payload: AirGatewayOrderCreatePayload = {
        shoppingResponseID: input.offerId,
        passengers: buildAirGatewayPassengers(input),
      };
      const data = await this.post<AirGatewayOrderCreateMedia>(
        '/OrderCreate',
        payload,
        'createBooking',
      );
      return mapOrderToBookingResult(
        data,
        this.config.defaultCurrency,
        input.passengers,
      );
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const payload: AirGatewayOrderRetrievePayload = { id: bookingId };
      const data = await this.post<AirGatewayOrderCreateMedia>(
        '/OrderRetrieve',
        payload,
        'getBookingStatus',
      );
      return mapOrderToBookingStatus(data, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm AirGateway AirDocIssue payment method (agencyCash vs agencyCard vs 3DS session) and ticketing time-limit enforcement per provider.
    return this.withRetry('requestTicketing', async () => {
      const payload: AirGatewayAirDocIssuePayload = {
        id: bookingId,
        payment: {
          method: this.config.defaultPaymentMethod ?? 'agencyCash',
        },
      };
      const data = await this.post<AirGatewayOrderCreateMedia>(
        '/AirDocIssue',
        payload,
        'requestTicketing',
      );
      return mapOrderToBookingStatus(data, this.config.defaultCurrency);
    });
  }

  async cancelBooking(
    bookingId: string,
  ): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm void vs refund vs pre-ticket release selection for AirGateway OrderCancel `type` field per carrier and coupon status.
    return this.withRetry('cancelBooking', async () => {
      const payload: AirGatewayOrderCancelPayload = {
        id: bookingId,
        type: '',
      };
      const data = await this.post<AirGatewayOrderCancelMedia>(
        '/OrderCancel',
        payload,
        'cancelBooking',
      );
      return {
        success: true,
        message: `Cancelled order ${data.orderID ?? bookingId}`,
      };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/status`,
        {
          method: 'GET',
          headers: buildAirGatewayHeaders(this.config, { includeProviders: false }),
        },
        5_000,
      );
      return { healthy: response.ok, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async post<T>(
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: buildAirGatewayHeaders(this.config),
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

export { AirGatewayOrderOperations } from './order-operations.js';
export { airGatewayCapabilities } from './capabilities.js';
export {
  AIRGATEWAY_PROD_BASE_URL,
  AIRGATEWAY_SANDBOX_BASE_URL,
  AIRGATEWAY_SPEC_URL,
  AIRGATEWAY_SPEC_VERSION,
  airGatewayConfigSchema,
  getAirGatewayBaseUrl,
  validateAirGatewayConfig,
} from './config.js';
export type { AirGatewayConfig } from './config.js';
export { buildAirGatewayHeaders } from './auth.js';
export type * from './types.js';
