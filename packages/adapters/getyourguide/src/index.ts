/**
 * GetYourGuide Partner API v1.0.0 ActivityAdapter implementation.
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
import { buildGetYourGuideHeaders } from './auth.js';
import {
  getGetYourGuideBaseUrl,
  validateGetYourGuideConfig,
  type GetYourGuideConfig,
} from './config.js';
import {
  GYG_SUPPLIER_ID,
  buildGygBookingCreateRequest,
  decodeGygModalityCode,
  mapGygBookingRecord,
  mapGygDeleteResponse,
  mapGygToursToOffers,
} from './mapper.js';
import type {
  GygBookingCreateResponse,
  GygBookingDeleteResponse,
  GygBookingGetResponse,
  GygCartConfirmRequest,
  GygCartConfirmResponse,
  GygEnvelope,
  GygErrorResponse,
  GygTour,
} from './types.js';

export class GetYourGuideApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'GetYourGuideApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class GetYourGuideAdapter implements ActivityAdapter {
  readonly supplierId = GYG_SUPPLIER_ID;
  readonly supplierName = 'GetYourGuide';

  private readonly config: GetYourGuideConfig;
  private readonly baseUrl: string;
  private readonly apiVersion: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: GetYourGuideConfig) {
    this.config = validateGetYourGuideConfig(config);
    this.baseUrl = getGetYourGuideBaseUrl(this.config);
    this.apiVersion = this.config.apiVersion ?? '1';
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
      headers: buildGetYourGuideHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `GetYourGuide ${method} ${path} failed`;
      try {
        const err = (await res.json()) as GygErrorResponse;
        msg = err.errors?.[0]?.errorMessage ?? err.descriptor ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new GetYourGuideApiError(res.status, msg);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const currency = this.config.defaultCurrency ?? 'EUR';
    const language = this.config.language ?? 'en';
    const params = new URLSearchParams({
      q: request.destination,
      currency,
      cnt_language: language,
      'date[]': `${request.dateFrom},${request.dateTo}`,
    });
    const res = await this.requestJson<GygEnvelope<{ tours?: readonly GygTour[] }>>(
      'GET',
      `/${this.apiVersion}/tours?${params.toString()}`,
      undefined,
      request.signal,
    );
    return mapGygToursToOffers(res.data.tours ?? [], res._metadata?.currency ?? currency);
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm GetYourGuide Masterbill contract eligibility and required billing/salutation/address fields for POST /{version}/carts confirmation.
    const key = decodeGygModalityCode(request.modalityCode);
    const currency = this.config.defaultCurrency ?? 'EUR';
    const language = this.config.language ?? 'en';
    const email = this.config.defaultEmail ?? 'guest@example.com';
    const countryCode = this.config.defaultCountryCode ?? 'US';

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
        const createPayload = buildGygBookingCreateRequest(request, key, language, currency);
        const created = await this.requestJson<GygEnvelope<GygBookingCreateResponse>>(
          'POST',
          `/${this.apiVersion}/bookings`,
          createPayload,
          request.signal,
        );

        const confirmPayload: GygCartConfirmRequest = {
          base_data: { cnt_language: language, currency },
          data: {
            shopping_cart: {
              shopping_cart_hash: created.data.bookings.shopping_cart_hash,
              billing: {
                first_name: request.holder.name,
                last_name: request.holder.surname,
                email,
                country_code: countryCode,
              },
              traveler: {
                first_name: request.holder.name,
                last_name: request.holder.surname,
                email,
              },
              payment: { master_bill: {} },
            },
          },
        };
        const confirmed = await this.requestJson<GygEnvelope<GygCartConfirmResponse>>(
          'POST',
          `/${this.apiVersion}/carts`,
          confirmPayload,
          request.signal,
        );

        const booked = confirmed.data.bookings?.[0];
        if (booked) {
          return mapGygBookingRecord(booked, request.clientReference);
        }
        return {
          bookingReference: created.data.bookings.booking_hash,
          status: 'CONFIRMED',
          clientReference: request.clientReference,
        };
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const res = await this.requestJson<GygBookingGetResponse>(
      'GET',
      `/${this.apiVersion}/bookings/${encodeURIComponent(bookingReference)}`,
    );
    return mapGygBookingRecord(res.booking);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm GetYourGuide cancellation cutoff enforcement and non-refundable fee handling on DELETE /{version}/bookings/{booking_hash}.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const res = await this.requestJson<GygEnvelope<GygBookingDeleteResponse>>(
          'DELETE',
          `/${this.apiVersion}/bookings/${encodeURIComponent(bookingReference)}`,
          undefined,
          options?.signal,
        );
        return mapGygDeleteResponse(res.data);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', `/configuration/${this.apiVersion}`);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  GYG_PROD_BASE_URL,
  GYG_SPEC_URL,
  GYG_SPEC_VERSION,
  GYG_TEST_BASE_URL,
  getGetYourGuideBaseUrl,
  stripTrailingSlashes,
  validateGetYourGuideConfig,
} from './config.js';
export type { GetYourGuideConfig } from './config.js';
export { buildGetYourGuideHeaders } from './auth.js';
export { getYourGuideCapabilities } from './capabilities.js';
export {
  GYG_SUPPLIER_ID,
  buildGygBookingCreateRequest,
  decodeGygModalityCode,
  encodeGygModalityCode,
  mapGygBookingRecord,
  mapGygBookingStatus,
  mapGygDeleteResponse,
  mapGygToursToOffers,
} from './mapper.js';
export type * from './types.js';
