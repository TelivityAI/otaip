/**
 * Cloudbeds PMS API v1.3 LodgingAdapter implementation.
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
import { buildCloudbedsHeaders } from './auth.js';
import {
  getCloudbedsBaseUrl,
  validateCloudbedsConfig,
  type CloudbedsConfig,
} from './config.js';
import {
  CLOUDBEDS_SUPPLIER_ID,
  buildPostReservationForm,
  decodeCloudbedsRateKey,
  mapAvailableProperty,
  mapGetRateResponse,
  mapGetReservationResponse,
  mapPostReservationResponse,
} from './mapper.js';
import type {
  CloudbedsAvailableRoomTypesResponse,
  CloudbedsGetRateResponse,
  CloudbedsGetReservationResponse,
  CloudbedsPostReservationResponse,
  CloudbedsPutReservationResponse,
} from './types.js';

export class CloudbedsApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'CloudbedsApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class CloudbedsAdapter implements LodgingAdapter {
  readonly supplierId = CLOUDBEDS_SUPPLIER_ID;
  readonly supplierName = 'Cloudbeds';

  private readonly config: CloudbedsConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: CloudbedsConfig) {
    this.config = validateCloudbedsConfig(config);
    this.baseUrl = getCloudbedsBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T extends { success?: boolean; message?: string | null }>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { form?: URLSearchParams; signal?: AbortSignal } = {},
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildCloudbedsHeaders(this.config, options.form !== undefined),
      ...(options.form ? { body: options.form.toString() } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    let body: T | undefined;
    try {
      body = (await res.json()) as T;
    } catch {
      // Non-JSON error response
    }

    if (!res.ok) {
      throw new CloudbedsApiError(
        res.status,
        body?.message ?? `Cloudbeds ${method} ${path} failed`,
      );
    }

    if (!body || body.success === false) {
      throw new CloudbedsApiError(
        res.status,
        body?.message ?? `Cloudbeds ${method} ${path} returned success=false`,
      );
    }

    return body;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const children = request.childrenAges?.length ?? 0;
    const params = new URLSearchParams({
      startDate: request.checkIn,
      endDate: request.checkOut,
      rooms: String(request.rooms),
      adults: String(request.adults),
      children: String(children),
    });
    const propId = this.config.defaultPropertyId ?? request.destination;
    if (propId) {
      params.set('propertyIDs', propId);
    }
    if (request.childrenAges?.length) {
      params.set('ages', request.childrenAges.join(','));
    }

    const res = await this.requestJson<CloudbedsAvailableRoomTypesResponse>(
      'GET',
      `/getAvailableRoomTypes?${params.toString()}`,
      { signal: request.signal },
    );

    const offers: LodgingPropertyOffer[] = [];
    for (const prop of res.data ?? []) {
      const offer = mapAvailableProperty(
        prop,
        request.checkIn,
        request.checkOut,
        request.adults,
        children,
        currency,
      );
      if (offer) offers.push(offer);
    }
    return offers;
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parts = decodeCloudbedsRateKey(request.rateKey);
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({
      roomTypeID: parts.roomTypeId,
      startDate: parts.startDate,
      endDate: parts.endDate,
      adults: String(parts.adults),
      children: String(parts.children),
    });
    const res = await this.requestJson<CloudbedsGetRateResponse>(
      'GET',
      `/getRate?${params.toString()}`,
      { signal: request.signal },
    );
    return mapGetRateResponse(request.rateKey, res, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeCloudbedsRateKey(request.rateKey);
    const currency = this.config.defaultCurrency ?? 'USD';
    const form = buildPostReservationForm(parts, request, this.config.sourceId);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<CloudbedsPostReservationResponse>(
          'POST',
          '/postReservation',
          { form, signal: request.signal },
        );
        return mapPostReservationResponse(res, request.clientReference, currency);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({ reservationID: bookingReference });
    if (this.config.defaultPropertyId) {
      params.set('propertyID', this.config.defaultPropertyId);
    }
    const res = await this.requestJson<CloudbedsGetReservationResponse>(
      'GET',
      `/getReservation?${params.toString()}`,
    );
    return mapGetReservationResponse(res, bookingReference, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Cloudbeds cancellation penalty policy and smart-policies v2 reservation policy lookup requirements.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const form = new URLSearchParams({
          reservationID: bookingReference,
          status: 'canceled',
        });
        if (this.config.defaultPropertyId) {
          form.set('propertyID', this.config.defaultPropertyId);
        }
        await this.requestJson<CloudbedsPutReservationResponse>('PUT', '/putReservation', {
          form,
        });
        return {
          bookingReference,
          status: 'cancelled',
        };
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<{ success: boolean }>('GET', '/getHotels?pageSize=1');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  CLOUDBEDS_PROD_BASE_URL,
  CLOUDBEDS_SPEC_URL,
  CLOUDBEDS_SPEC_VERSION,
  CLOUDBEDS_STAGE_BASE_URL,
  CLOUDBEDS_V2_SPEC_URL,
  getCloudbedsBaseUrl,
  validateCloudbedsConfig,
} from './config.js';
export type { CloudbedsConfig } from './config.js';
export { buildCloudbedsHeaders } from './auth.js';
export { cloudbedsCapabilities } from './capabilities.js';
export {
  CLOUDBEDS_SUPPLIER_ID,
  buildPostReservationForm,
  decodeCloudbedsRateKey,
  encodeCloudbedsRateKey,
  mapAvailableProperty,
  mapGetRateResponse,
  mapGetReservationResponse,
  mapPostReservationResponse,
} from './mapper.js';
export type * from './types.js';
