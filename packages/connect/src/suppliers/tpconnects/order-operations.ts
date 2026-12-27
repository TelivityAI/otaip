/**
 * TpconnectsOrderOperations — TPConnects (Iris) NDC Order lifecycle conforming
 * to `@otaip/core` `OrderOperations` (AIDM 24.1 naming).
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
import { TpconnectsAuth } from './auth.js';
import { getBaseUrl, validateTpconnectsConfig, type TpconnectsConfig } from './config.js';
import { mapTpconnectsOrderToAidmOrder } from './mapper.js';
import type { TpconnectsOrderResponse } from './types.js';

export class TpconnectsOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'tpconnects';
  private readonly config: TpconnectsConfig;
  private readonly auth: TpconnectsAuth;
  private readonly baseUrl: string;

  constructor(config: unknown, auth?: TpconnectsAuth, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateTpconnectsConfig(config);
    this.auth = auth ?? new TpconnectsAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.withRetry('createBooking', async () => {
      const response = await this.irisRequest<TpconnectsOrderResponse>(
        'POST',
        '/iris/v1/orders',
        {
          agencyId: this.config.agencyId,
          ...(this.config.ndcVersion ? { ndcVersion: this.config.ndcVersion } : {}),
          offerId: offer.offerId,
          owner: offer.owner,
          offerItems: offer.offerItems,
          passengers,
          payment,
        },
        'orderCreate',
      );
      return mapTpconnectsOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.irisRequest<TpconnectsOrderResponse>(
        'GET',
        `/iris/v1/orders/${encodeURIComponent(orderId)}`,
        undefined,
        'orderRetrieve',
      );
      return mapTpconnectsOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm TPConnects Iris OrderChange reshop/reprice workflow and Cat 31/33 penalty settlement rules per carrier.
    return this.withRetry('createBooking', async () => {
      const response = await this.irisRequest<TpconnectsOrderResponse>(
        'POST',
        `/iris/v1/orders/${encodeURIComponent(change.orderId)}/change`,
        {
          agencyId: this.config.agencyId,
          changes: change.changes,
        },
        'orderChange',
      );
      return mapTpconnectsOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, reason?: string): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm whether TPConnects Iris OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.irisRequest<TpconnectsOrderResponse>(
        'POST',
        `/iris/v1/orders/${encodeURIComponent(orderId)}/cancel`,
        {
          agencyId: this.config.agencyId,
          ...(reason ? { reason } : {}),
        },
        'orderCancel',
      );
      return mapTpconnectsOrderToAidmOrder(response, this.config.defaultCurrency);
    });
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
