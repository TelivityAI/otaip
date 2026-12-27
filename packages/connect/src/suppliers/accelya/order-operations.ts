/**
 * AccelyaOrderOperations — Farelogix (FLX) NDC Order lifecycle implementation
 * conforming to `@otaip/core` `OrderOperations` (AIDM 24.1 naming).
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
import { getBaseUrl, validateAccelyaConfig, type AccelyaConfig } from './config.js';
import { mapAccelyaOrderToAidmOrder } from './mapper.js';
import type { AccelyaOrderResponse } from './types.js';

export class AccelyaOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'accelya';
  private readonly config: AccelyaConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAccelyaConfig(config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm Accelya FLX carrier-specific endorsement, waiver, and corporate/account-code payload requirements during OrderCreate.
    return this.withRetry('createBooking', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'POST',
        '/orders',
        {
          sellerId: this.config.sellerId,
          offerId: offer.offerId,
          ownerCode: offer.owner,
          offerItems: offer.offerItems,
          passengers,
          payment,
        },
        'orderCreate',
      );
      return mapAccelyaOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'GET',
        `/orders/${encodeURIComponent(orderId)}`,
        undefined,
        'orderRetrieve',
      );
      return mapAccelyaOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm carrier-specific Accelya FLX OrderReshop vs OrderChange sequencing and partial-exchange residual handling.
    return this.withRetry('createBooking', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'PATCH',
        `/orders/${encodeURIComponent(change.orderId)}`,
        {
          sellerId: this.config.sellerId,
          changes: change.changes,
        },
        'orderChange',
      );
      return mapAccelyaOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, reason?: string): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm Accelya FLX OrderCancel void-window vs refund-quote behavior for ticketed orders per carrier.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.flxRequest<AccelyaOrderResponse>(
        'POST',
        `/orders/${encodeURIComponent(orderId)}/cancel`,
        {
          sellerId: this.config.sellerId,
          ...(reason ? { reason } : {}),
        },
        'orderCancel',
      );
      return mapAccelyaOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  private async flxRequest<T>(
    method: 'GET' | 'POST' | 'PATCH',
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
