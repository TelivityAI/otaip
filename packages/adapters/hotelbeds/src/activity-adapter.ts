/**
 * `@otaip/core` `ActivityAdapter` wrapper around `HotelbedsAdapter`.
 *
 * Translates positional `HotelbedsAdapter.cancelActivity(ref, flag, opts)` into
 * the canonical `cancelActivity(ref, options?: VerticalCancelOptions)` contract
 * and exposes `healthCheck()`, `getActivityDetails()`, `preconfirmActivity()`,
 * `reconfirmActivity()`, and `getActivityBooking()`.
 */

import type {
  ActivityAdapter,
  ActivityBookRequest as CoreActivityBookRequest,
  ActivityBookResponse as CoreActivityBookResponse,
  ActivityCancelResponse as CoreActivityCancelResponse,
  ActivityOffer as CoreActivityOffer,
  ActivitySearchRequest as CoreActivitySearchRequest,
  VerticalCancelOptions,
  VerticalHealthStatus,
} from '@otaip/core';

import { HotelbedsAdapter } from './hotelbeds-adapter.js';
import type { HotelbedsAdapterConfig } from './types.js';
import type {
  ActivityDetailRequest,
  ActivityDetailResult,
  ActivityGetBookingOptions,
  ActivityReconfirmOptions,
} from './activities-types.js';

export class HotelbedsActivityAdapter implements ActivityAdapter {
  readonly supplierId = 'hotelbeds-activities';
  readonly supplierName = 'Hotelbeds APItude Activities';

  private readonly inner: HotelbedsAdapter;

  constructor(configOrAdapter: HotelbedsAdapterConfig | HotelbedsAdapter = {}) {
    this.inner =
      configOrAdapter instanceof HotelbedsAdapter
        ? configOrAdapter
        : new HotelbedsAdapter(configOrAdapter);
  }

  get hotelbedsAdapter(): HotelbedsAdapter {
    return this.inner;
  }

  async searchActivities(request: CoreActivitySearchRequest): Promise<CoreActivityOffer[]> {
    return this.inner.searchActivities(request);
  }

  async getActivityDetails(request: ActivityDetailRequest): Promise<ActivityDetailResult> {
    return this.inner.getActivityDetails(request);
  }

  async preconfirmActivity(request: CoreActivityBookRequest): Promise<CoreActivityBookResponse> {
    return this.inner.preconfirmActivity(request);
  }

  async bookActivity(request: CoreActivityBookRequest): Promise<CoreActivityBookResponse> {
    return this.inner.bookActivity(request);
  }

  async reconfirmActivity(
    bookingReference: string,
    options?: ActivityReconfirmOptions,
  ): Promise<CoreActivityBookResponse> {
    return this.inner.reconfirmActivity(bookingReference, options);
  }

  async getActivityBooking(
    bookingReference: string,
    options?: ActivityGetBookingOptions,
  ): Promise<CoreActivityBookResponse> {
    return this.inner.getActivityBooking(bookingReference, options);
  }

  async cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<CoreActivityCancelResponse> {
    return this.inner.cancelActivity(bookingReference, 'CANCELLATION', {
      ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    const healthy = await this.inner.isAvailable();
    return { healthy, latencyMs: Date.now() - start };
  }
}
