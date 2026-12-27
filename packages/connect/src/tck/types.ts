/**
 * OTAIP TCK (Technology Compatibility Kit) — types for supplier adapter
 * conformance testing against sanitized VCR HTTP fixtures.
 */

import type {
  ChannelCapability,
  Offer,
  OrderChangeRequest,
  OrderOperations,
  OrderPassenger,
  OrderPayment,
} from '@otaip/core';
import type { BaseAdapterResilienceConfig } from '../base-adapter.js';
import type {
  ConnectAdapter,
  CreateBookingInput,
  SearchFlightsInput,
} from '../types.js';

export type VcrHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface VcrRequestMatcher {
  readonly method: VcrHttpMethod;
  /** Substring or regex source matched against the full request URL. */
  readonly urlIncludes?: string;
  readonly urlPattern?: string;
  /** Optional sanitized request headers for documentation/auditability. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Optional sanitized request body snapshot. */
  readonly body?: unknown;
}

export interface VcrResponse {
  readonly status: number;
  readonly statusText?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export interface VcrInteraction {
  readonly name: string;
  readonly request: VcrRequestMatcher;
  readonly response: VcrResponse;
}

export interface VcrFixture {
  readonly version: '1';
  readonly supplierId: string;
  readonly sanitized: true;
  readonly description?: string;
  readonly interactions: readonly VcrInteraction[];
}

export interface VcrRecordedCall {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly matchedInteraction?: string;
  readonly status: number;
}

export type TckCheckName =
  | 'capability_manifest'
  | 'search_flights'
  | 'price_itinerary'
  | 'guarded_idempotency'
  | 'outcome_unknown'
  | 'rate_limiting'
  | 'circuit_breaker'
  | 'reversal_saga'
  | 'health_check'
  | 'order_operations';

export interface TckCheckResult {
  readonly name: TckCheckName;
  readonly passed: boolean;
  readonly skipped?: boolean;
  readonly durationMs: number;
  readonly details?: string;
  readonly error?: string;
}

export interface TckReport {
  readonly supplierId: string;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly allPassed: boolean;
  readonly checks: readonly TckCheckResult[];
}

export interface AdapterTckConfig {
  readonly supplierId: string;
  /**
   * Factory producing a fresh raw adapter instance.
   * Should pass `resilience` through to `BaseAdapter` when provided so the
   * TCK can validate rate limiting and circuit breaker behavior.
   */
  readonly createAdapter: (options?: {
    resilience?: BaseAdapterResilienceConfig;
  }) => ConnectAdapter;
  readonly fixture: VcrFixture;
  readonly capabilities?: ChannelCapability;
  readonly searchInput?: SearchFlightsInput;
  readonly priceOfferId?: string;
  readonly bookingInput?: CreateBookingInput;
  readonly bookingId?: string;
  /** Pattern matching unsafe mutation URLs (book/ticket/cancel) for fault injection. */
  readonly mutationUrlPattern: RegExp;
  /** Optional pattern matching auth token endpoints that stay healthy during fault injection. */
  readonly authUrlPattern?: RegExp;
  /** Optional pattern matching search URLs for rate-limit / circuit-breaker checks. */
  readonly searchUrlPattern?: RegExp;
  readonly supportsTicketing?: boolean;
  readonly supportsCancel?: boolean;
  /** Optional factory for adapters implementing AIDM OrderOperations. */
  readonly createOrderOperations?: () => OrderOperations;
  readonly sampleOffer?: Offer;
  readonly samplePassengers?: readonly OrderPassenger[];
  readonly samplePayment?: OrderPayment;
  readonly buildOrderChange?: (orderId: string) => OrderChangeRequest;
}
