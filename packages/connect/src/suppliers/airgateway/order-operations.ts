/**
 * AirGatewayOrderOperations — AirGateway NDC Order lifecycle conforming to
 * `@otaip/core` `OrderOperations` (AIDM 24.1 naming).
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
import { getBaseUrl, validateAirGatewayConfig, type AirGatewayConfig } from './config.js';
import { mapAirGatewayOrderToAidmOrder } from './mapper.js';
import type { AirGatewayOrderResponse } from './types.js';

export class AirGatewayOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'airgateway';
  private readonly config: AirGatewayConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAirGatewayConfig(config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.withRetry('createBooking', async () => {
      const response = await this.agPost<AirGatewayOrderResponse>(
        '/OrderCreate',
        {
          ...(this.config.ndcVersion ? { ndcVersion: this.config.ndcVersion } : {}),
          offerID: offer.offerId,
          owner: offer.owner,
          offerItems: offer.offerItems,
          passengers,
          payment,
        },
        'orderCreate',
      );
      return mapAirGatewayOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.agPost<AirGatewayOrderResponse>(
        '/OrderRetrieve',
        { id: orderId },
        'orderRetrieve',
      );
      return mapAirGatewayOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm AirGateway OrderReshop/OrderChange workflow and Cat 31/33 penalty settlement rules per carrier.
    return this.withRetry('createBooking', async () => {
      const response = await this.agPost<AirGatewayOrderResponse>(
        '/OrderChange',
        { id: change.orderId, changes: change.changes },
        'orderChange',
      );
      return mapAirGatewayOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, reason?: string): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm whether AirGateway OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.agPost<AirGatewayOrderResponse>(
        '/OrderCancel',
        { id: orderId, ...(reason ? { reason } : {}) },
        'orderCancel',
      );
      return mapAirGatewayOrderToAidmOrder(response, this.config.defaultCurrency);
    });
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
