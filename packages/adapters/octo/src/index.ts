/**
 * OCTO Open Standard API (`OCTO-API.yaml` v1.0) ActivityAdapter implementation.
 *
 * Reusable across any OCTO-compliant supplier (e.g. Ventrata, Bókun OCTO,
 * Peek, Xola, Zaui). Suppliers extend or compose `OctoAdapter` by supplying
 * `baseUrl`, `supplierId`, `supplierName`, and optional `extraHeaders`.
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
import { buildOctoHeaders } from './auth.js';
import {
  getOctoBaseUrl,
  validateOctoConfig,
  type OctoConfig,
} from './config.js';
import {
  OCTO_SUPPLIER_ID,
  buildOctoUnitItems,
  decodeOctoModalityCode,
  deriveOctoBookingUuid,
  mapOctoBookingResponse,
  mapOctoCancelResponse,
  mapOctoProductOffer,
} from './mapper.js';
import type {
  OctoAvailability,
  OctoAvailabilityRequest,
  OctoBooking,
  OctoBookingCancelRequest,
  OctoBookingConfirmRequest,
  OctoBookingReservationRequest,
  OctoErrorResponse,
  OctoProduct,
  OctoSupplier,
} from './types.js';

export class OctoApiError extends Error {
  readonly status: number;
  readonly errorCode: string | undefined;
  readonly retryable: boolean;

  constructor(status: number, message: string, errorCode?: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'OctoApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryable = status === 429 || status >= 500;
  }
}

export class OctoAdapter implements ActivityAdapter {
  readonly supplierId: string;
  readonly supplierName: string;

  protected readonly config: OctoConfig;
  protected readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: OctoConfig) {
    this.config = validateOctoConfig(config);
    this.baseUrl = getOctoBaseUrl(this.config);
    this.supplierId = this.config.supplierId ?? OCTO_SUPPLIER_ID;
    this.supplierName = this.config.supplierName ?? 'OCTO Standard';
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.octoEnv === 'live',
    });
  }

  protected async requestJson<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: buildOctoHeaders(this.config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      let msg = `OCTO ${method} ${path} failed`;
      let code: string | undefined;
      try {
        const err = (await res.json()) as OctoErrorResponse;
        code = err.errorCode ?? err.error;
        msg = err.errorMessage ?? err.error ?? msg;
      } catch {
        // Non-JSON error body
      }
      throw new OctoApiError(res.status, msg, code);
    }

    return (await res.json()) as T;
  }

  async searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]> {
    const products = await this.requestJson<OctoProduct[]>(
      'GET',
      '/products',
      undefined,
      request.signal,
    );

    const dest = request.destination.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!dest) return true;
      const haystack = `${p.id} ${p.internalName} ${p.title ?? ''} ${p.reference ?? ''}`.toLowerCase();
      return haystack.includes(dest) || p.id.toLowerCase() === dest;
    });
    const candidates = filtered.length > 0 ? filtered : products;

    const offers: ActivityOffer[] = [];
    const currency = this.config.defaultCurrency ?? 'USD';

    for (const product of candidates) {
      const availByOption = new Map<string, OctoAvailability[]>();
      if (product.availabilityRequired) {
        for (const option of product.options) {
          const payload: OctoAvailabilityRequest = {
            productId: product.id,
            optionId: option.id,
            localDateStart: request.dateFrom,
            localDateEnd: request.dateTo,
          };
          const slots = await this.requestJson<OctoAvailability[]>(
            'POST',
            '/availability',
            payload,
            request.signal,
          );
          availByOption.set(option.id, slots);
        }
      }
      const offer = mapOctoProductOffer(product, availByOption, currency);
      if (offer) offers.push(offer);
    }

    return offers;
  }

  async bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm OCTO two-step hold-then-confirm expiry handling and whether ON_HOLD reservations should be auto-confirmed when requiredContactFields or waivers are incomplete.
    const key = decodeOctoModalityCode(request.modalityCode);
    const unitItems = buildOctoUnitItems(request, key);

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
        const bookingUuid = deriveOctoBookingUuid(
          request.idempotencyKey ?? request.clientReference,
        );
        const reservationPayload: OctoBookingReservationRequest = {
          uuid: bookingUuid,
          productId: request.activityCode,
          optionId: key.optionId,
          ...(key.availabilityId ? { availabilityId: key.availabilityId } : {}),
          ...(this.config.expirationMinutes !== undefined
            ? { expirationMinutes: this.config.expirationMinutes }
            : {}),
          unitItems,
        };
        const held = await this.requestJson<OctoBooking>(
          'POST',
          '/bookings',
          reservationPayload,
          request.signal,
        );

        const confirmPayload: OctoBookingConfirmRequest = {
          resellerReference: request.clientReference,
          contact: {
            firstName: request.holder.name,
            lastName: request.holder.surname,
            fullName: `${request.holder.name} ${request.holder.surname}`.trim(),
          },
        };
        const confirmed = await this.requestJson<OctoBooking>(
          'POST',
          `/bookings/${encodeURIComponent(held.uuid)}/confirm`,
          confirmPayload,
          request.signal,
        );
        return mapOctoBookingResponse(confirmed, request.clientReference);
      },
    });
  }

  async getActivityBooking(bookingReference: string): Promise<ActivityBookResponse> {
    const booking = await this.requestJson<OctoBooking>(
      'GET',
      `/bookings/${encodeURIComponent(bookingReference)}`,
    );
    return mapOctoBookingResponse(booking);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse> {
    // TODO: DOMAIN_QUESTION: [Activities] Confirm OCTO cancellation force flag policy and refund eligibility rules after option.cancellationCutoff has elapsed.
    return this.guard.runMutation({
      operation: 'cancelActivity',
      idempotencyKey: options?.idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const payload: OctoBookingCancelRequest = {
          reason: 'Customer requested cancellation',
        };
        const cancelled = await this.requestJson<OctoBooking>(
          'POST',
          `/bookings/${encodeURIComponent(bookingReference)}/cancel`,
          payload,
          options?.signal,
        );
        return mapOctoCancelResponse(cancelled);
      },
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.requestJson<OctoSupplier>('GET', '/supplier');
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export {
  OCTO_DEFAULT_CAPABILITIES,
  OCTO_SPEC_URL,
  OCTO_SPEC_VERSION,
  getOctoBaseUrl,
  stripTrailingSlashes,
  validateOctoConfig,
} from './config.js';
export type { OctoConfig } from './config.js';
export { buildOctoHeaders } from './auth.js';
export { octoCapabilities } from './capabilities.js';
export {
  OCTO_SUPPLIER_ID,
  buildOctoUnitItems,
  decodeOctoModalityCode,
  deriveOctoBookingUuid,
  encodeOctoModalityCode,
  formatOctoMinorUnits,
  mapOctoBookingResponse,
  mapOctoBookingStatus,
  mapOctoCancelResponse,
  mapOctoProductOffer,
} from './mapper.js';
export type * from './types.js';
