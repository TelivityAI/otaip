/**
 * Accelya (FLX) NDC adapter for @otaip/connect.
 *
 * Implements both ConnectAdapter and OrderOperations over Accelya's FLX NDC
 * REST Offer/Order endpoints. Carrier-specific quirks (schema version,
 * servicing parity, endorsements, mixed-content PNRs) are flagged with
 * `TODO: DOMAIN_QUESTION` rather than invented.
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
import { getBaseUrl, validateAccelyaConfig, type AccelyaConfig } from './config.js';
import {
  mapAccelyaOrderToAidmOrder,
  mapOrderToBookingResult,
  mapOrderToStatusResult,
  mapPriceResponse,
  mapSearchRequest,
  mapSearchResponse,
} from './mapper.js';
import { AccelyaOrderOperations } from './order-operations.js';
import type {
  AccelyaOrderResponse,
  AccelyaPriceResponse,
  AccelyaShopResponse,
} from './types.js';

export class AccelyaAdapter extends BaseAdapter implements ConnectAdapter, OrderOperations {
  readonly supplierId = 'accelya';
  readonly supplierName = 'Accelya (FLX) NDC';
  private readonly config: AccelyaConfig;
  private readonly baseUrl: string;
  private readonly orders: AccelyaOrderOperations;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAccelyaConfig(config);
    this.baseUrl = getBaseUrl(this.config.environment);
    this.orders = new AccelyaOrderOperations(this.config, resilience);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = mapSearchRequest(input, this.config.sellerId, this.config.airlineCode);
      const response = await this.flxRequest<AccelyaShopResponse>(
        'POST',
        '/offers/shop',
        body,
        'searchFlights',
      );
      return mapSearchResponse(response, this.config.defaultCurrency);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const response = await this.flxRequest<AccelyaPriceResponse>(
        'POST',
        '/offers/price',
        { sellerId: this.config.sellerId, offerId, passengers },
        'priceItinerary',
      );
      return mapPriceResponse(response, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'POST',
        '/orders',
        {
          sellerId: this.config.sellerId,
          offerId: input.offerId,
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
        mapAccelyaOrderToAidmOrder(response, this.config.defaultCurrency),
      );
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    const order = await this.orderRetrieve(bookingId);
    return mapOrderToStatusResult(order, bookingId);
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    return this.withRetry('cancelBooking', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'POST',
        `/orders/${encodeURIComponent(bookingId)}/cancel`,
        { sellerId: this.config.sellerId },
        'cancelBooking',
      );
      const cancelled = response.status === 'cancelled';
      return {
        success: cancelled,
        message: cancelled
          ? `Accelya order ${bookingId} cancelled`
          : `Accelya order ${bookingId} returned status ${response.status}`,
      };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/health`,
        {
          method: 'GET',
          headers: {
            'Ocp-Apim-Subscription-Key': this.config.subscriptionKey,
            Accept: 'application/json',
          },
        },
        5_000,
      );
      return {
        healthy: response.ok,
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

  private async flxRequest<T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method,
      headers: {
        'Ocp-Apim-Subscription-Key': this.config.subscriptionKey,
        'X-API-Key': this.config.apiKey,
        'X-Seller-Id': this.config.sellerId,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(this.config.ndcVersion ? { 'X-NDC-Version': this.config.ndcVersion } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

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
