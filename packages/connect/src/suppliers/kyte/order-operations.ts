/**
 * KyteOrderOperations — AIDM 24.1 `OrderOperations` backed by Kyte API v3:
 *   - POST /api/v3/flights/book
 *   - POST /api/v3/flights/book/retrieve/{bookingId}
 *   - POST /api/v3/booking/reshop/confirm/{reshopOfferId} (via orderChange)
 *   - POST /api/v3/booking/estimate/cancel/{bookingId} + /api/v3/booking/change/confirm/{estimationId}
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
import { buildKyteHeaders } from './auth.js';
import { getKyteBaseUrl, validateKyteConfig, type KyteConfig } from './config.js';
import { kyteMoney, mapKyteBookingToAidmOrder } from './mapper.js';
import type {
  KyteBaseResponse,
  KyteBookFlightRequest,
  KyteBookFlightResponse,
  KyteConfirmChangeResponse,
  KyteEstimateCancelRequest,
  KyteEstimateCancelResponse,
  KyteRetrieveBookingRequest,
  KyteRetrieveBookingResponse,
} from './types.js';

export class KyteOrderOperations extends BaseAdapter implements OrderOperations {
  protected readonly supplierId = 'kyte';
  private readonly config: KyteConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateKyteConfig(config);
    this.baseUrl = getKyteBaseUrl(this.config);
  }

  async orderCreate(
    offer: Offer,
    passengers: readonly OrderPassenger[],
    _payment: OrderPayment,
  ): Promise<Order> {
    void _payment;
    return this.withRetry('createBooking', async () => {
      const req: KyteBookFlightRequest = {
        offerIds: [offer.offerId],
        passengers: passengers.map((pax) => ({
          id: pax.passengerId,
          firstName: pax.givenName,
          lastName: pax.surname,
          ...(pax.dateOfBirth ? { dateOfBirth: pax.dateOfBirth } : {}),
          gender: pax.gender === 'Female' ? 'female' : 'male',
          title: pax.gender === 'Female' ? 'ms' : 'mr',
          type:
            pax.passengerType === 'CHD'
              ? 'child'
              : pax.passengerType === 'INF'
                ? 'infant'
                : 'adult',
        })),
      };
      const res = await this.post<KyteBookFlightResponse>(
        '/api/v3/flights/book',
        req,
        'orderCreate',
      );
      const now = new Date().toISOString();
      const money = kyteMoney(res.totalCost, res.currency, this.config.defaultCurrency);
      return {
        orderId: res.id,
        owner: offer.owner,
        orderItems: [
          {
            orderItemId: `${res.id}-item-1`,
            offerItemRef: offer.offerId,
            services: [],
            status: res.ticketStatus === 'ticketed' ? 'ticketed' : 'confirmed',
            price: { amount: money.amount, currencyCode: money.currency },
          },
        ],
        passengers: [...passengers],
        payments: [],
        status: res.ticketStatus === 'ticketed' ? 'ticketed' : 'pending',
        ticketDocuments: [],
        createdAt: now,
        updatedAt: now,
        source: 'kyte',
      };
    });
  }

  async orderRetrieve(orderId: string): Promise<Order> {
    return this.withRetry('getBookingStatus', async () => {
      const req: KyteRetrieveBookingRequest = {
        requestedInfo: ['PNR', 'passengerDetails', 'itinerary', 'ticketInfo'],
        forceRefresh: false,
      };
      const res = await this.post<KyteRetrieveBookingResponse>(
        `/api/v3/flights/book/retrieve/${encodeURIComponent(orderId)}`,
        req,
        'orderRetrieve',
      );
      return mapKyteBookingToAidmOrder(res.booking, orderId, this.config.defaultCurrency);
    });
  }

  async orderChange(change: OrderChangeRequest): Promise<Order> {
    // TODO: DOMAIN_QUESTION: [LCC] Confirm Kyte reshopOfferId handoff and payment settlement rules on POST /api/v3/booking/reshop/confirm/{reshopOfferId} per carrier.
    return this.withRetry('createBooking', async () => {
      const res = await this.post<KyteConfirmChangeResponse>(
        `/api/v3/booking/reshop/confirm/${encodeURIComponent(change.orderId)}`,
        {},
        'orderChange',
      );
      if (res.status === 'failed') {
        throw new ConnectError(
          `orderChange failed: ${res.errors?.map((e) => e.message).join('; ') ?? 'rejected'}`,
          this.supplierId,
          'orderChange',
          false,
        );
      }
      return mapKyteBookingToAidmOrder(
        res.bookings?.[0],
        change.orderId,
        this.config.defaultCurrency,
      );
    });
  }

  async orderCancel(orderId: string, _reason?: string): Promise<Order> {
    void _reason;
    // TODO: DOMAIN_QUESTION: [LCC] Confirm Kyte `refundTo` target (originalFoP vs voucher vs retainTicket vs points) and `retainItinerary` behavior per carrier and ticketStatus.
    return this.withRetry('cancelBooking', async () => {
      const estimateReq: KyteEstimateCancelRequest = {
        refundTo: 'originalFoP',
        retainItinerary: false,
      };
      const estimate = await this.post<KyteEstimateCancelResponse>(
        `/api/v3/booking/estimate/cancel/${encodeURIComponent(orderId)}`,
        estimateReq,
        'orderCancel:estimate',
      );
      if (estimate.status !== 'ok' || !estimate.estimationId) {
        throw new ConnectError(
          `orderCancel estimate rejected: ${estimate.errors?.map((e) => e.message).join('; ') ?? 'missing estimationId'}`,
          this.supplierId,
          'orderCancel',
          false,
        );
      }
      const confirmed = await this.post<KyteConfirmChangeResponse>(
        `/api/v3/booking/change/confirm/${encodeURIComponent(estimate.estimationId)}`,
        {},
        'orderCancel:confirm',
      );
      if (confirmed.status !== 'ok') {
        throw new ConnectError(
          `orderCancel confirm rejected: ${confirmed.errors?.map((e) => e.message).join('; ') ?? 'failed'}`,
          this.supplierId,
          'orderCancel',
          false,
        );
      }
      const now = new Date().toISOString();
      return {
        orderId,
        owner: '',
        orderItems: [],
        passengers: [],
        payments: [],
        status: 'cancelled',
        ticketDocuments: [],
        createdAt: now,
        updatedAt: now,
        source: 'kyte',
      };
    });
  }

  private async post<T extends KyteBaseResponse>(
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: buildKyteHeaders(this.config),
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
