/**
 * RateHawk / ETG B2B API v3 LodgingAdapter implementation.
 *
 * Binds strictly the typed core operations from https://api.ratehawk.com/openapi.json.
 * Untyped `proxy.JSONBody` endpoints are intentionally omitted.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  LodgingAdapter,
  LodgingBookRequest,
  LodgingBookResult,
  LodgingCancelResult,
  LodgingCheckRateRequest,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingSearchRequest,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildRateHawkHeaders } from './auth.js';
import {
  getRateHawkBaseUrl,
  validateRateHawkConfig,
  type RateHawkConfig,
} from './config.js';
import {
  RATEHAWK_SUPPLIER_ID,
  buildBookingFinishRequest,
  buildSerpRequest,
  mapPrebookResponse,
  mapRateHawkHotel,
  mapRateHawkOrder,
} from './mapper.js';
import type {
  RateHawkBookingFormData,
  RateHawkBookingFormRequest,
  RateHawkEnvelope,
  RateHawkOrderCancelData,
  RateHawkOrderCancelRequest,
  RateHawkOrderInfoData,
  RateHawkOrderInfoRequest,
  RateHawkPrebookData,
  RateHawkPrebookRequest,
  RateHawkSerpData,
} from './types.js';

export class RateHawkApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly apiError?: string | null;

  constructor(status: number, message: string, apiError?: string | null) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'RateHawkApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
    this.apiError = apiError;
  }
}

export class RateHawkAdapter implements LodgingAdapter {
  readonly supplierId = RATEHAWK_SUPPLIER_ID;
  readonly supplierName = 'RateHawk / ETG';

  private readonly config: RateHawkConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: RateHawkConfig) {
    this.config = validateRateHawkConfig(config);
    this.baseUrl = getRateHawkBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildRateHawkHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    let envelope: RateHawkEnvelope<T> | undefined;
    try {
      envelope = (await res.json()) as RateHawkEnvelope<T>;
    } catch {
      // Non-JSON response
    }

    if (!res.ok) {
      throw new RateHawkApiError(
        res.status,
        envelope?.error ?? `RateHawk ${method} ${path} failed with HTTP ${res.status}`,
        envelope?.error,
      );
    }

    if (!envelope || envelope.status === 'error') {
      throw new RateHawkApiError(
        res.status,
        envelope?.error ?? `RateHawk ${method} ${path} returned error status`,
        envelope?.error,
      );
    }

    return envelope.data as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const { path, body } = buildSerpRequest(request, this.config);
    const data = await this.requestJson<RateHawkSerpData>('POST', path, body, request.signal);
    const offers: LodgingPropertyOffer[] = [];
    for (const hotel of data?.hotels ?? []) {
      const offer = mapRateHawkHotel(hotel, currency);
      if (offer) offers.push(offer);
    }
    return offers;
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const body: RateHawkPrebookRequest = { hash: request.rateKey };
    const data = await this.requestJson<RateHawkPrebookData>(
      'POST',
      '/api/b2b/v3/hotel/prebook',
      body,
      request.signal,
    );
    return mapPrebookResponse(request.rateKey, data ?? {}, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const language = this.config.language ?? 'en';
    const currency = this.config.defaultCurrency ?? 'USD';
    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const formReq: RateHawkBookingFormRequest = {
          partner_order_id: request.clientReference,
          book_hash: request.rateKey,
          language,
          user_ip: this.config.defaultUserIp ?? '127.0.0.1',
        };
        const form = await this.requestJson<RateHawkBookingFormData>(
          'POST',
          '/api/b2b/v3/hotel/order/booking/form',
          formReq,
          request.signal,
        );
        const finishReq = buildBookingFinishRequest(form, request, language, currency);
        await this.requestJson<unknown>(
          'POST',
          '/api/b2b/v3/hotel/order/booking/finish',
          finishReq,
          request.signal,
        );
        return {
          bookingReference: form.partner_order_id || request.clientReference,
          supplierId: this.supplierId,
          status: 'confirmed',
          clientReference: request.clientReference,
          crsConfirmation: String(form.order_id),
        };
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const orderId = /^\d+$/.test(bookingReference) ? Number(bookingReference) : undefined;
    const req: RateHawkOrderInfoRequest = {
      language: this.config.language ?? 'en',
      ...(orderId !== undefined ? { search: { order_ids: [orderId] } } : {}),
      pagination: { page_number: 1, page_size: 20 },
    };
    const data = await this.requestJson<RateHawkOrderInfoData>(
      'POST',
      '/api/b2b/v3/hotel/order/info',
      req,
    );
    const match = (data?.orders ?? []).find(
      (o) => String(o.order_id) === bookingReference || o.partner_data?.order_id === bookingReference,
    );
    if (!match) {
      throw new RateHawkApiError(404, `Order ${bookingReference} not found`);
    }
    return mapRateHawkOrder(match);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm RateHawk cancellation penalty reporting (amount_payable vs amount_refunded vs amount_sell) and commission adjustment handling.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const body: RateHawkOrderCancelRequest = { partner_order_id: bookingReference };
        const data = await this.requestJson<RateHawkOrderCancelData>(
          'POST',
          '/api/b2b/v3/hotel/order/cancel',
          body,
        );
        return {
          bookingReference,
          status: 'cancelled',
          ...(data?.amount_payable
            ? {
                penaltyAmount: {
                  amount: data.amount_payable.amount,
                  currency: data.amount_payable.currency_code,
                },
              }
            : {}),
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<unknown>('GET', '/api/b2b/v3/overview');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  RATEHAWK_PROD_BASE_URL,
  RATEHAWK_SANDBOX_BASE_URL,
  RATEHAWK_SPEC_URL,
  RATEHAWK_SPEC_VERSION,
  getRateHawkBaseUrl,
  validateRateHawkConfig,
} from './config.js';
export type { RateHawkConfig } from './config.js';
export { buildRateHawkHeaders } from './auth.js';
export { rateHawkCapabilities } from './capabilities.js';
export {
  RATEHAWK_SUPPLIER_ID,
  buildBookingFinishRequest,
  buildSerpRequest,
  mapPrebookResponse,
  mapRateHawkHotel,
  mapRateHawkOrder,
} from './mapper.js';
export type * from './types.js';
