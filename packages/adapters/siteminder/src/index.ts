/**
 * SiteMinder Channels Plus Channel API LodgingAdapter implementation.
 *
 * Scoped strictly to the embedded OpenAPI 3.0.0 Channels Plus Channel API endpoints
 * in https://developer.siteminder.com/llms-full.txt.
 *
 * // TODO: DOMAIN_QUESTION: [Lodging] SiteMinder pmsXchange and SiteConnect SOAP WSDLs require a partner-issued `{RequestorID}` (and `PMSXTEST` covers Rooms/Rates only). Confirm whether partner WSDLs will be provided for PMS push/pull ARI workflows.
 * // TODO: DOMAIN_QUESTION: [Lodging] SiteMinder `POST /reservations/{bookingReferenceId}/confirmation` specifies raw card fields (`cardNumber`, `cardExpiry`, `cardCvv`) in the public OAS. Confirm partner tokenization or VCC proxy contract before enabling automated confirmation; `bookHotel` currently stops at `createPendingReservation` to remain strictly token-only / PCI-safe.
 */

import { BaseVerticalGuard } from '@otaip/connect';
import type {
  LodgingAdapter,
  LodgingBookRequest,
  LodgingBookResult,
  LodgingCancelResult,
  LodgingModifyRequest,
  LodgingPropertyOffer,
  LodgingSearchRequest,
  VerticalHealthStatus,
} from '@otaip/core';
import { buildSiteMinderHeaders } from './auth.js';
import {
  getSiteMinderBaseUrl,
  validateSiteMinderConfig,
  type SiteMinderConfig,
} from './config.js';
import {
  SITEMINDER_SUPPLIER_ID,
  buildSiteMinderModifyReservation,
  buildSiteMinderPendingReservation,
  decodeSiteMinderRateKey,
  mapSiteMinderPendingReservation,
  mapSiteMinderProperties,
  mapSiteMinderReservationSummary,
  parseCoordinates,
} from './mapper.js';
import type {
  SiteMinderErrorResponse,
  SiteMinderPendingReservationResponse,
  SiteMinderProperty,
  SiteMinderReservationSummary,
} from './types.js';

export class SiteMinderApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'SiteMinderApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class SiteMinderAdapter implements LodgingAdapter {
  readonly supplierId = SITEMINDER_SUPPLIER_ID;
  readonly supplierName = 'SiteMinder Channels Plus';

  private readonly config: SiteMinderConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: SiteMinderConfig) {
    this.config = validateSiteMinderConfig(config);
    this.baseUrl = getSiteMinderBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T | undefined> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildSiteMinderHeaders(this.config, options.body !== undefined),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    if (!res.ok) {
      let msg = `SiteMinder ${method} ${path} failed`;
      try {
        const err = (await res.json()) as SiteMinderErrorResponse;
        msg = err.message ?? err.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new SiteMinderApiError(res.status, msg);
    }

    if (res.status === 204) return undefined;
    const text = await res.text();
    if (!text.trim()) return undefined;
    return JSON.parse(text) as T;
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const coords = parseCoordinates(
      request.destination,
      this.config.defaultLatitude,
      this.config.defaultLongitude,
    );
    const children = request.childrenAges?.length ?? 0;
    const params = new URLSearchParams({
      latitude: String(coords.latitude),
      longitude: String(coords.longitude),
      checkin: request.checkIn,
      checkout: request.checkOut,
      totalRooms: String(request.rooms),
      totalAdults: String(request.adults),
      totalChildren: String(children),
    });
    if (this.config.defaultRadiusKm !== undefined) {
      params.set('radius', String(this.config.defaultRadiusKm));
    }

    const res = await this.requestJson<SiteMinderProperty[]>(
      'GET',
      `/properties?${params.toString()}`,
      { signal: request.signal },
    );
    return mapSiteMinderProperties(res ?? [], request.checkIn, request.checkOut, request.adults, children);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parts = decodeSiteMinderRateKey(request.rateKey);
    const payload = buildSiteMinderPendingReservation(parts);

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.requestJson<SiteMinderPendingReservationResponse>(
          'POST',
          `/properties/${encodeURIComponent(parts.propertyUuid)}/reservations`,
          { body: payload, signal: request.signal },
        );
        if (!res) {
          throw new SiteMinderApiError(500, 'SiteMinder pending reservation returned empty body');
        }
        return mapSiteMinderPendingReservation(res, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const res = await this.requestJson<SiteMinderReservationSummary>(
      'GET',
      `/reservations/${encodeURIComponent(bookingReference)}`,
    );
    if (!res) {
      throw new SiteMinderApiError(404, `SiteMinder reservation ${bookingReference} not found`);
    }
    return mapSiteMinderReservationSummary(res);
  }

  async modifyHotelBooking(request: LodgingModifyRequest): Promise<LodgingBookResult> {
    const payload = buildSiteMinderModifyReservation(request);
    return this.guard.runMutation({
      operation: 'modifyHotelBooking',
      idempotencyKey: request.idempotencyKey,
      request: { bookingReference: request.bookingReference },
      fn: async () => {
        await this.requestJson<void>(
          'PATCH',
          `/reservations/${encodeURIComponent(request.bookingReference)}`,
          { body: payload, signal: request.signal },
        );
        return {
          bookingReference: request.bookingReference,
          supplierId: SITEMINDER_SUPPLIER_ID,
          status: 'modified',
          clientReference: '',
        };
      },
    });
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm SiteMinder cancellation refund/penalty reconciliation semantics (`POST /reservations/{id}/cancellation` does not return a penalty amount).
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        await this.requestJson<void>(
          'POST',
          `/reservations/${encodeURIComponent(bookingReference)}/cancellation`,
        );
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
      const today = new Date().toISOString().slice(0, 10);
      await this.requestJson<SiteMinderReservationSummary[]>(
        'GET',
        `/reservations?dateType=bookedOn&fromDate=${today}&toDate=${today}&perPage=1`,
      );
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  SITEMINDER_PREPROD_BASE_URL,
  SITEMINDER_SPEC_URL,
  SITEMINDER_SPEC_VERSION,
  getSiteMinderBaseUrl,
  validateSiteMinderConfig,
} from './config.js';
export type { SiteMinderConfig } from './config.js';
export { buildSiteMinderHeaders } from './auth.js';
export { siteminderCapabilities } from './capabilities.js';
export {
  SITEMINDER_SUPPLIER_ID,
  buildSiteMinderModifyReservation,
  buildSiteMinderPendingReservation,
  decodeSiteMinderRateKey,
  encodeSiteMinderRateKey,
  mapSiteMinderPendingReservation,
  mapSiteMinderProperties,
  mapSiteMinderReservationSummary,
  parseCoordinates,
} from './mapper.js';
export type * from './types.js';
