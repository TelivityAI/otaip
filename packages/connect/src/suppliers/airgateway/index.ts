/**
 * AirGateway pure NDC REST/JSON adapter for @otaip/connect.
 */

import type {
  Offer,
  Order,
  OrderChangeRequest,
  OrderOperations,
  OrderPassenger,
  OrderPayment,
} from '@otaip/core';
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
import { getBaseUrl, validateAirGatewayConfig, type AirGatewayConfig } from './config.js';
import {
  mapAirGatewayOrderToAidmOrder,
  mapOrderToBookingResult,
  mapOrderToStatusResult,
  mapPriceResponse,
  mapSearchRequest,
  mapSearchResponse,
} from './mapper.js';
import { AirGatewayOrderOperations } from './order-operations.js';
import type {
  AirGatewayAirShoppingResponse,
  AirGatewayOfferPriceResponse,
  AirGatewayOrderResponse,
} from './types.js';

export class AirGatewayAdapter extends BaseAdapter implements ConnectAdapter, OrderOperations {
  readonly supplierId = 'airgateway';
  readonly supplierName = 'AirGateway NDC';
  private readonly config: AirGatewayConfig;
  private readonly baseUrl: string;
  private readonly orders: AirGatewayOrderOperations;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAirGatewayConfig(config);
    this.baseUrl = getBaseUrl(this.config.environment);
    this.orders = new AirGatewayOrderOperations(this.config, resilience);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input);
      const response = await this.agPost<AirGatewayAirShoppingResponse>(
        '/AirShopping',
        body,
        'searchFlights',
      );
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const response = await this.agPost<AirGatewayOfferPriceResponse>(
        '/OfferPrice',
        { offerID: offerId, passengers },
        'priceItinerary',
      );
      return mapPriceResponse(response, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const response = await this.agPost<AirGatewayOrderResponse>(
        '/OrderCreate',
        {
          offerID: input.offerId,
          passengers: input.passengers,
          contact: input.contact,
        },
        'createBooking',
      );
      if (response.errors?.length) {
        throw new ConnectError(
          `OrderCreate error: ${response.errors.map((e) => e.detail ?? e.code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'createBooking',
          false,
        );
      }
      return mapOrderToBookingResult(
        mapAirGatewayOrderToAidmOrder(response, this.config.defaultCurrency),
      );
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    const order = await this.orderRetrieve(bookingId);
    return mapOrderToStatusResult(order, bookingId);
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    const order = await this.orderCancel(bookingId);
    const cancelled = order.status === 'cancelled';
    return {
      success: cancelled,
      message: cancelled
        ? `AirGateway order ${bookingId} cancelled`
        : `AirGateway order ${bookingId} returned status ${order.status}`,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/OrderRetrieve`,
        {
          method: 'POST',
          headers: {
            Authorization: `Token ${this.config.apiToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ id: 'HEALTH' }),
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

  orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.orders.orderCreate(offer, passengers, payment);
  }

  orderRetrieve(orderId: string): Promise<Order> {
    return this.orders.orderRetrieve(orderId);
  }

  orderChange(change: OrderChangeRequest): Promise<Order> {
    return this.orders.orderChange(change);
  }

  orderCancel(orderId: string, reason?: string): Promise<Order> {
    return this.orders.orderCancel(orderId, reason);
  }

  private async agPost<T>(path: string, body: unknown, operation: string): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${this.config.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(this.config.providers?.length ? { 'AG-Providers': this.config.providers.join(',') } : {}),
        ...(this.config.ndcVersion ? { 'X-NDC-Version': this.config.ndcVersion } : {}),
      },
      body: JSON.stringify(body),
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

    return (await response.json()) as T;
  }
}
