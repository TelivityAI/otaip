/**
 * VerteilOrderOperations — pure NDC REST Order lifecycle implementation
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
import { VerteilAuth } from './auth.js';
import { getBaseUrl, validateVerteilConfig, type VerteilConfig } from './config.js';
import { mapVerteilOrderToAidmOrder } from './mapper.js';
import type { VerteilOrderResponse } from './types.js';

export class VerteilOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'verteil';
  private readonly config: VerteilConfig;
  private readonly auth: VerteilAuth;
  private readonly baseUrl: string;

  constructor(config: unknown, auth?: VerteilAuth, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateVerteilConfig(config);
    this.auth = auth ?? new VerteilAuth(this.config);
    this.baseUrl = getBaseUrl(this.config.environment);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.withRetry('createBooking', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderCreate',
        {
          officeId: this.config.officeId,
          ...(this.config.ndcVersion ? { ndcVersion: this.config.ndcVersion } : {}),
          offerId: offer.offerId,
          owner: offer.owner,
          offerItems: offer.offerItems,
          passengers,
          payment,
        },
        'orderCreate',
      );
      return mapVerteilOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderRetrieve',
        {
          officeId: this.config.officeId,
          orderId,
        },
        'orderRetrieve',
      );
      return mapVerteilOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm Verteil OrderChange reshop/reprice workflow and Cat 31/33 penalty settlement rules per carrier before live changes.
    return this.withRetry('createBooking', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderChange',
        {
          officeId: this.config.officeId,
          orderId: change.orderId,
          changes: change.changes,
        },
        'orderChange',
      );
      return mapVerteilOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, reason?: string): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm whether Verteil OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status.
    return this.withRetry('cancelBooking', async () => {
      const response = await this.ndcPost<VerteilOrderResponse>(
        'OrderCancel',
        {
          officeId: this.config.officeId,
          orderId,
          ...(reason ? { reason } : {}),
        },
        'orderCancel',
      );
      return mapVerteilOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  private async ndcPost<T>(
    action: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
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
