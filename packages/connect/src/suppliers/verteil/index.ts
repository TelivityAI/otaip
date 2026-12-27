/**
 * Verteil NDC REST adapter for @otaip/connect.
 *
 * Implements both ConnectAdapter and OrderOperations (via OrderCreate /
 * OrderRetrieve / OrderChange / OrderCancel).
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
import { VerteilAuth } from './auth.js';
import { getBaseUrl, validateVerteilConfig, type VerteilConfig } from './config.js';
import {
  mapOrderToBookingResult,
  mapOrderToStatusResult,
  mapPriceResponse,
  mapSearchRequest,
  mapSearchResponse,
  mapVerteilOrderToAidmOrder,
} from './mapper.js';
import { VerteilOrderOperations } from './order-operations.js';
import type {
  VerteilAirShoppingResponse,
  VerteilOfferPriceResponse,
  VerteilOrderResponse,
} from './types.js';

export class VerteilAdapter extends BaseAdapter implements ConnectAdapter, OrderOperations {
  readonly supplierId = 'verteil';
  readonly supplierName = 'Verteil NDC';
  private readonly config: VerteilConfig;
  private readonly auth: VerteilAuth;
  private readonly baseUrl: string;
  private readonly orders: VerteilOrderOperations;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateVerteilConfig(config);
    this.auth = new VerteilAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
    this.orders = new VerteilOrderOperations(this.config, this.auth, resilience);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.config.officeId);
      const response = await this.ndcPost<VerteilAirShoppingResponse>(
        'AirShopping',
        body,
        'searchFlights',
      );
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const response = await this.ndcPost<VerteilOfferPriceResponse>(
        'OfferPrice',
        { officeId: this.config.officeId, offerId, passengers },
        'priceItinerary',
      );
      return mapPriceResponse(response, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderCreate',
        {
          officeId: this.config.officeId,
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
        mapVerteilOrderToAidmOrder(response, this.config.defaultCurrency),
      );
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    const order = await this.orderRetrieve(bookingId);
    return mapOrderToStatusResult(order, bookingId);
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    return this.withRetry('cancelBooking', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderCancel',
        { officeId: this.config.officeId, orderId: bookingId },
        'cancelBooking',
      );
      const cancelled = response.status === 'cancelled';
      return {
        success: cancelled,
        message: cancelled
          ? `Verteil order ${bookingId} cancelled`
          : `Verteil order ${bookingId} returned status ${response.status}`,
      };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const token = await this.auth.getToken();
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}OrderRetrieve`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ officeId: this.config.officeId, orderId: 'HEALTH' }),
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

  // OrderOperations delegation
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

  private async ndcPost<T>(action: string, body: unknown, operation: string): Promise<T> {
    const token = await this.auth.getToken();
    const response = await this.fetchWithTimeout(`${this.baseUrl}${action}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        OfficeId: this.config.officeId,
        ...(this.config.ndcVersion ? { 'X-NDC-Version': this.config.ndcVersion } : {}),
      },
      body: JSON.stringify(body),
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
