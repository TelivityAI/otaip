/**
 * FareHarbor External API v1 ActivityAdapter implementation.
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
import { buildFareHarborHeaders } from './auth.js';
import {
  getFareHarborBaseUrl,
  validateFareHarborConfig,
  type FareHarborConfig,
} from './config.js';
import {
  FAREHARBOR_SUPPLIER_ID,
  decodeFareHarborModalityCode,
  mapFareHarborBooking,
  mapFareHarborCancelResponse,
  mapFareHarborItemsToOffers,
  parseFareHarborBookingRef,
} from './mapper.js';
import type {
  FareHarborBookingCreateRequest,
  FareHarborBookingResponse,
  FareHarborCompaniesResponse,
  FareHarborItemsResponse,
} from './types.js';

export class FareHarborApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'FareHarborApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class FareHarborAdapter implements ActivityAdapter {
  readonly supplierId = FAREHARBOR_SUPPLIER_ID;
  readonly supplierName = 'FareHarbor';

  private readonly config: FareHarborConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: FareHarborConfig) {
    this.config = validateFareHarborConfig(config);
    this.baseUrl = getFareHarborBaseUrl(this.config);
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
      headers: buildFareHarborHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let message = `FareHarbor ${method} ${path} failed`;
      try {
        const err = (await res.json()) as { error?: string; message?: string };
        message = err.error ?? err.message ?? message;
      } catch {
        // Non-JSON error body
      }
      throw new FareHarborApiError(res.status, message);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const shortname = this.config.defaultCompanyShortname ?? request.destination;
    const currency = this.config.defaultCurrency ?? 'USD';
    const data = await this.requestJson<FareHarborItemsResponse>(
      'GET',
      `/companies/${encodeURIComponent(shortname)}/items/`,
      undefined,
      request.signal,
    );
    return mapFareHarborItemsToOffers(data.items ?? [], shortname, currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm FareHarbor live availability `customer_type_rate` resolution, `custom_field_values` collection, and `amount_paid` / invoicing permissions.
    const key = decodeFareHarborModalityCode(
      request.modalityCode,
      this.config.defaultCompanyShortname,
    );
    const payload: FareHarborBookingCreateRequest = {
      contact: {
        name: `${request.holder.name} ${request.holder.surname}`.trim(),
        email: this.config.defaultEmail ?? 'guest@example.com',
        phone: this.config.defaultPhone ?? '+10000000000',
      },
      customers: Array.from({ length: Math.max(1, request.paxes.length) }, () => ({
        customer_type_rate: key.customerTypeRatePk,
      })),
      external_id: request.clientReference.slice(0, 128),
    };

    return this.guard.runMutation({
      operation: 'bookActivity',
      idempotencyKey: request.idempotencyKey,
      request: { key, payload },
      fn: async () => {
        const data = await this.requestJson<FareHarborBookingResponse>(
          'POST',
          `/companies/${encodeURIComponent(key.companyShortname)}/availabilities/${key.availabilityPk}/bookings/`,
          payload,
          request.signal,
        );
        return mapFareHarborBooking(data.booking, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const { companyShortname, bookingUuid } = parseFareHarborBookingRef(
      bookingReference,
      this.config.defaultCompanyShortname,
    );
    const data = await this.requestJson<FareHarborBookingResponse>(
      'GET',
      `/companies/${encodeURIComponent(companyShortname)}/bookings/${encodeURIComponent(bookingUuid)}/`,
    );
    return mapFareHarborBooking(data.booking);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const { companyShortname, bookingUuid } = parseFareHarborBookingRef(
          bookingReference,
          this.config.defaultCompanyShortname,
        );
        const data = await this.requestJson<FareHarborBookingResponse>(
          'DELETE',
          `/companies/${encodeURIComponent(companyShortname)}/bookings/${encodeURIComponent(bookingUuid)}/`,
          undefined,
          options?.signal,
        );
        return mapFareHarborCancelResponse(data.booking);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<FareHarborCompaniesResponse>('GET', '/companies/');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  FAREHARBOR_DEMO_BASE_URL,
  FAREHARBOR_PROD_BASE_URL,
  FAREHARBOR_SPEC_URL,
  getFareHarborBaseUrl,
  stripTrailingSlashes,
  validateFareHarborConfig,
} from './config.js';
export type { FareHarborConfig } from './config.js';
export { buildFareHarborHeaders } from './auth.js';
export { fareHarborCapabilities } from './capabilities.js';
export {
  FAREHARBOR_SUPPLIER_ID,
  decodeFareHarborModalityCode,
  encodeFareHarborModalityCode,
  mapFareHarborBooking,
  mapFareHarborCancelResponse,
  mapFareHarborItemsToOffers,
  mapFareHarborStatus,
  parseFareHarborBookingRef,
} from './mapper.js';
export type * from './types.js';
