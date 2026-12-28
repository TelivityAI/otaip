/**
 * AirGatewayOrderOperations — AIDM 24.1 `OrderOperations` backed by the
 * AirGateway NDC JSON API v1.2 Swagger 2.0 endpoints:
 *   - POST /OrderCreate
 *   - POST /OrderRetrieve
 *   - POST /OrderChange
 *   - POST /OrderCancel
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
import { buildAirGatewayHeaders } from './auth.js';
import {
  getAirGatewayBaseUrl,
  validateAirGatewayConfig,
  type AirGatewayConfig,
} from './config.js';
import { mapOrderToAidmOrder } from './mapper.js';
import type {
  AirGatewayOrderCancelMedia,
  AirGatewayOrderCancelPayload,
  AirGatewayOrderChangePayload,
  AirGatewayOrderCreateMedia,
  AirGatewayOrderCreatePayload,
  AirGatewayOrderRetrievePayload,
  AirGatewayPassenger,
} from './types.js';

function mapOrderPassengersToWire(passengers: readonly OrderPassenger[]): AirGatewayPassenger[] {
  return passengers.map((pax) => ({
    travelerReference: pax.passengerId,
    passengerType: pax.passengerType,
    data: {
      name: pax.givenName,
      surname: pax.surname,
      ...(pax.dateOfBirth ? { birthdate: pax.dateOfBirth } : {}),
      ...(pax.gender === 'Male' || pax.gender === 'Female' ? { gender: pax.gender } : {}),
      ...(pax.email ? { email: pax.email } : {}),
      ...(pax.phone ? { phone: pax.phone } : {}),
    },
  })) as AirGatewayPassenger[];
}

export class AirGatewayOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'airgateway';
  private readonly config: AirGatewayConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateAirGatewayConfig(config);
    this.baseUrl = getAirGatewayBaseUrl(this.config);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    payment: OrderPayment,
  ): Promise<Order> {
    return this.withRetry('createBooking', async () => {
      const payload: AirGatewayOrderCreatePayload = {
        shoppingResponseID: offer.offerId,
        passengers: mapOrderPassengersToWire(passengers),
        payment: {
          method:
            payment.method === 'credit_card'
              ? 'agencyCard'
              : (this.config.defaultPaymentMethod ?? 'agencyCash'),
        },
      };
      const response = await this.post<AirGatewayOrderCreateMedia>(
        '/OrderCreate',
        payload,
        'orderCreate',
      );
      return mapOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const payload: AirGatewayOrderRetrievePayload = { id: orderId };
      const response = await this.post<AirGatewayOrderCreateMedia>(
        '/OrderRetrieve',
        payload,
        'orderRetrieve',
      );
      return mapOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [NDC] Confirm AirGateway OrderChange reshopOfferID requirement and Cat 31/33 exchange penalty handling per provider before live order changes.
    return this.withRetry('createBooking', async () => {
      const services = change.changes.flatMap((c) =>
        (c.newServices ?? []).map((svc) => ({
          serviceID: svc.serviceId,
          ...(svc.description ? { text: svc.description } : {}),
        })),
      );
      const payload: AirGatewayOrderChangePayload = {
        id: change.orderId,
        ...(services.length > 0 ? { services } : {}),
      };
      const response = await this.post<AirGatewayOrderCreateMedia>(
        '/OrderChange',
        payload,
        'orderChange',
      );
      return mapOrderToAidmOrder(response, this.config.defaultCurrency);
    });
  }

  async orderCancel(orderId: string, _reason?: string): Promise<Order> {
    void _reason;
    // TODO: DOMAIN_QUESTION: [NDC] Confirm whether AirGateway OrderCancel should pass type="void", "refund", or "" based on coupon status and carrier void window.
    return this.withRetry('cancelBooking', async () => {
      const payload: AirGatewayOrderCancelPayload = {
        id: orderId,
        type: '',
      };
      const cancelResponse = await this.post<AirGatewayOrderCancelMedia>(
        '/OrderCancel',
        payload,
        'orderCancel',
      );
      const now = new Date().toISOString();
      return {
        orderId: cancelResponse.orderID ?? orderId,
        owner: '',
        orderItems: [],
        passengers: [],
        payments: [],
        status: 'cancelled',
        ticketDocuments: [],
        createdAt: now,
        updatedAt: now,
        source: 'airgateway',
      };
    });
  }

  private async post<T>(path: string, body: unknown, operation: string): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: buildAirGatewayHeaders(this.config),
      body: JSON.stringify(body),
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
