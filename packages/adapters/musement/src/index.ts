/**
 * Musement (TUI) Partner API v3.5.0 ActivityAdapter implementation.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  ActivityAdapter,
  ActivityBookRequest,
  ActivityBookResponse,
  ActivityCancelResponse,
  ActivityOffer,
  ActivitySearchRequest,
  VerticalCancelOptions,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildMusementHeaders } from './auth.js';
import {
  getMusementBaseUrl,
  validateMusementConfig,
  type MusementConfig,
} from './config.js';
import {
  MUSEMENT_SUPPLIER_ID,
  decodeMusementModalityCode,
  mapMusementActivitiesToOffers,
  mapMusementCancelResponse,
  mapMusementOrder,
  parseMusementOrderRef,
} from './mapper.js';
import type {
  MusementActivity,
  MusementActivitySearchResponse,
  MusementCart,
  MusementCartCreateRequest,
  MusementCartItemInput,
  MusementErrorResponse,
  MusementOrder,
  MusementOrderCreateRequest,
} from './types.js';

export class MusementApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'MusementApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class MusementAdapter implements ActivityAdapter {
  readonly supplierId = MUSEMENT_SUPPLIER_ID;
  readonly supplierName = 'Musement';

  private readonly config: MusementConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: MusementConfig) {
    this.config = validateMusementConfig(config);
    this.baseUrl = getMusementBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildMusementHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `Musement ${method} ${path} failed`;
      try {
        const err = (await res.json()) as MusementErrorResponse;
        msg = err.message ?? err.error_description ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new MusementApiError(res.status, msg);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'EUR';
    const params = new URLSearchParams({
      text: request.destination,
      available_from: request.dateFrom,
      available_to: request.dateTo,
    });
    const res = await this.requestJson<MusementActivitySearchResponse | readonly MusementActivity[]>(
      'GET',
      `/activities?${params.toString()}`,
      undefined,
      request.signal,
    );
    const items = Array.isArray(res) ? res : ((res as MusementActivitySearchResponse).data ?? []);
    return mapMusementActivitiesToOffers(items, currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Musement no-payment vs payment flow authorization scope (`no-payment`) and extra_customer_data/participants-info dynamic schema fulfillment.
    const key = decodeMusementModalityCode(request.modalityCode);
    const email = this.config.defaultEmail ?? 'guest@example.com';

    return this.guard.runMutation({
      operation: 'bookActivity',
      idempotencyKey: request.idempotencyKey,
      request: {
        activityCode: request.activityCode,
        modalityCode: request.modalityCode,
        date: request.date,
        clientReference: request.clientReference,
      },
      fn: async () => {
        const cartPayload: MusementCartCreateRequest = {
          customer: {
            firstname: request.holder.name,
            lastname: request.holder.surname,
            email,
          },
        };
        const cart = await this.requestJson<MusementCart>(
          'POST',
          '/carts',
          cartPayload,
          request.signal,
        );

        const itemPayload: MusementCartItemInput[] = [
          {
            type: 'musement',
            product_identifier: key.productIdentifier,
            quantity: Math.max(1, request.paxes.length),
            ...(key.language ? { language: key.language } : {}),
            ...(key.pickup ? { pickup: key.pickup } : {}),
          },
        ];
        await this.requestJson<unknown>(
          'POST',
          `/carts/${encodeURIComponent(cart.uuid)}/items`,
          itemPayload,
          request.signal,
        );

        const orderPayload: MusementOrderCreateRequest = {
          cart_uuid: cart.uuid,
          email_notification: 'NONE',
          extra_data: JSON.stringify({ clientReferenceId: request.clientReference }),
        };
        const order = await this.requestJson<MusementOrder>(
          'POST',
          '/orders',
          orderPayload,
          request.signal,
        );
        return mapMusementOrder(order, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const { orderUuid } = parseMusementOrderRef(bookingReference);
    const order = await this.requestJson<MusementOrder>(
      'GET',
      `/orders/${encodeURIComponent(orderUuid)}`,
    );
    return mapMusementOrder(order);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Musement `cancellation_reason` taxonomy and partial multi-item order cancellation semantics.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const parsed = parseMusementOrderRef(bookingReference);
        let itemUuid = parsed.orderItemUuid;
        if (!itemUuid) {
          const order = await this.requestJson<MusementOrder>(
            'GET',
            `/orders/${encodeURIComponent(parsed.orderUuid)}`,
            undefined,
            options?.signal,
          );
          itemUuid = order.items?.[0]?.uuid;
        }
        if (!itemUuid) {
          throw new MusementApiError(404, `No order item found for order ${parsed.orderUuid}`);
        }
        await this.requestJson<void>(
          'DELETE',
          `/orders/${encodeURIComponent(parsed.orderUuid)}/items/${encodeURIComponent(itemUuid)}`,
          { cancellation_reason: 'CUSTOMER-REQUEST' },
          options?.signal,
        );
        return mapMusementCancelResponse(bookingReference);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', '/cities?limit=1');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  MUSEMENT_PROD_BASE_URL,
  MUSEMENT_SANDBOX_BASE_URL,
  MUSEMENT_SPEC_URL,
  MUSEMENT_SPEC_VERSION,
  getMusementBaseUrl,
  stripTrailingSlashes,
  validateMusementConfig,
} from './config.js';
export type { MusementConfig } from './config.js';
export { buildMusementHeaders } from './auth.js';
export { musementCapabilities } from './capabilities.js';
export {
  MUSEMENT_SUPPLIER_ID,
  decodeMusementModalityCode,
  encodeMusementModalityCode,
  mapMusementActivitiesToOffers,
  mapMusementCancelResponse,
  mapMusementOrder,
  mapMusementOrderStatus,
  parseMusementOrderRef,
} from './mapper.js';
export type * from './types.js';
