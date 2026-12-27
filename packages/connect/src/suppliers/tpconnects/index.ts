/**
 * TPConnects (Iris) NDC REST/JSON adapter for @otaip/connect.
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
import { TpconnectsAuth } from './auth.js';
import { getBaseUrl, validateTpconnectsConfig, type TpconnectsConfig } from './config.js';
import {
  mapOrderToBookingResult,
  mapOrderToStatusResult,
  mapPriceResponse,
  mapSearchRequest,
  mapSearchResponse,
  mapTpconnectsOrderToAidmOrder,
} from './mapper.js';
import { TpconnectsOrderOperations } from './order-operations.js';
import type {
  TpconnectsOrderResponse,
  TpconnectsPriceResponse,
  TpconnectsShopResponse,
} from './types.js';

export class TpconnectsAdapter extends BaseAdapter implements ConnectAdapter, OrderOperations {
  readonly supplierId = 'tpconnects';
  readonly supplierName = 'TPConnects (Iris) NDC';
  private readonly config: TpconnectsConfig;
  private readonly auth: TpconnectsAuth;
  private readonly baseUrl: string;
  private readonly orders: TpconnectsOrderOperations;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateTpconnectsConfig(config);
    this.auth = new TpconnectsAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
    this.orders = new TpconnectsOrderOperations(this.config, this.auth, resilience);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.config.agencyId);
      const response = await this.irisRequest<TpconnectsShopResponse>(
        'POST',
        '/iris/v1/offers/shop',
        body,
        'searchFlights',
      );
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const response = await this.irisRequest<TpconnectsPriceResponse>(
        'POST',
        '/iris/v1/offers/price',
        { agencyId: this.config.agencyId, offerId, passengers },
        'priceItinerary',
      );
      return mapPriceResponse(response, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const response = await this.irisRequest<TpconnectsOrderResponse>(
        'POST',
        '/iris/v1/orders',
        {
          agencyId: this.config.agencyId,
          offerId: input.offerId,
          passengers: input.passengers,
          contact: input.contact,
        },
        'createBooking',
      );
      if (response.errors?.length) {
        throw new ConnectError(
          `OrderCreate error: ${response.errors.map((e) => e.message ?? e.code ?? 'Unknown').join('; ')}`,
          this.supplierId,
          'createBooking',
          false,
        );
      }
      return mapOrderToBookingResult(
        mapTpconnectsOrderToAidmOrder(response, this.config.defaultCurrency),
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
        ? `TPConnects order ${bookingId} cancelled`
        : `TPConnects order ${bookingId} returned status ${order.status}`,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const token = await this.auth.getToken();
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/iris/v1/health`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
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

  private async irisRequest<T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const token = await this.auth.getToken();
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Agency-Id': this.config.agencyId,
        ...(this.config.ndcVersion ? { 'X-NDC-Version': this.config.ndcVersion } : {}),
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
