/**
 * `@otaip/core` `TransferAdapter` wrapper around `HotelbedsAdapter`.
 *
 * Adapts `HotelbedsAdapter.cancelTransfer(ref, { simulation: false, idempotencyKey })`
 * to the canonical `cancelTransfer(ref, options?: VerticalCancelOptions)` contract
 * and exposes `getTransferBooking()` and `healthCheck()`.
 */

import type {
  TransferAdapter,
  TransferBookRequest as CoreTransferBookRequest,
  TransferBookResponse as CoreTransferBookResponse,
  TransferCancelResponse as CoreTransferCancelResponse,
  TransferOffer as CoreTransferOffer,
  TransferSearchRequest as CoreTransferSearchRequest,
  VerticalCancelOptions,
  VerticalHealthStatus,
} from '@otaip/core';

import { HotelbedsAdapter } from './hotelbeds-adapter.js';
import type { HotelbedsAdapterConfig } from './types.js';
import type { TransferGetBookingOptions } from './transfers-types.js';

export class HotelbedsTransferAdapter implements TransferAdapter {
  readonly supplierId = 'hotelbeds-transfers';
  readonly supplierName = 'Hotelbeds APItude Transfers';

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

  async searchTransfers(request: CoreTransferSearchRequest): Promise<CoreTransferOffer[]> {
    return this.inner.searchTransfers(request);
  }

  async bookTransfer(request: CoreTransferBookRequest): Promise<CoreTransferBookResponse> {
    return this.inner.bookTransfer(request);
  }

  async getTransferBooking(
    bookingReference: string,
    options?: TransferGetBookingOptions,
  ): Promise<CoreTransferBookResponse> {
    return this.inner.getTransferBooking(bookingReference, options);
  }

  async cancelTransfer(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<CoreTransferCancelResponse> {
    return this.inner.cancelTransfer(bookingReference, {
      simulation: false,
      ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
    });
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    const healthy = await this.inner.isAvailable();
    return { healthy, latencyMs: Date.now() - start };
  }
}
