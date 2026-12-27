/**
 * KyteOrderOperations — NDC & LCC Order lifecycle conforming to `@otaip/core`
 * `OrderOperations` (AIDM 24.1 naming).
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
import { KyteAuth } from './auth.js';
import { getBaseUrl, validateKyteConfig, type KyteConfig } from './config.js';
import { mapKyteOrderToAidmOrder } from './mapper.js';
import type { KyteOrderResponse } from './types.js';

export class KyteOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'kyte';
  private readonly config: KyteConfig;
  private readonly auth: KyteAuth;
  private readonly baseUrl: string;

  constructor(config: unknown, auth?: KyteAuth, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateKyteConfig(config);
    this.auth = auth ?? new KyteAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.withRetry('createBooking', async () => {
      const response = await this.kyteRequest<KyteOrderResponse>(
        'POST',
        '/v1/orders',
        {
          ...(this.config.ndcVersion ? { ndcVersion: this.config.ndcVersion } : {}),
          offerId: offer.offerId,
          carrier: offer.owner,
          offerItems: offer.offerItems,
          passengers,
          payment,
        },
        'orderCreate',
      );
      return mapKyteOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.kyteRequest<KyteOrderResponse>(
        'GET',
        `/v1/orders/${encodeURIComponent(orderId)}`,
        undefined,
        'orderRetrieve',
      );
      return mapKyteOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm Kyte orderChange reshop/reprice behavior across LCC direct-connect vs NDC carriers and Cat 31/33 penalty rules.
    return this.withRetry('createBooking', async () => {
      const response = await this.kyteRequest<KyteOrderResponse>(
        'POST',
        `/v1/orders/${encodeURIComponent(change.orderId)}/change`,
        { changes: change.changes },
        'orderChange',
      );
      return mapKyteOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, reason?: string): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm whether Kyte orderCancel performs void, refund, or LCC credit-shell retention per carrier.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.kyteRequest<KyteOrderResponse>(
        'POST',
        `/v1/orders/${encodeURIComponent(orderId)}/cancel`,
        { ...(reason ? { reason } : {}) },
        'orderCancel',
      );
      return mapKyteOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  private async kyteRequest<T>(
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
        ...(this.config.apiKey ? { 'x-api-key': this.config.apiKey } : {}),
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
