/**
 * OTAIP TCK (Technology Compatibility Kit) — types for supplier adapter
 * conformance testing against sanitized VCR HTTP fixtures.
 */

import type {
  ActivitiesChannelCapability,
  ActivityAdapter,
  ActivityBookRequest,
  ActivitySearchRequest,
  CarBookRequest,
  CarChannelCapability,
  CarRentalAdapter,
  CarSearchRequest,
  ChannelCapability,
  CruiseAdapter,
  CruiseBookRequest,
  CruiseChannelCapability,
  CruiseSearchRequest,
  EventOrderRequest,
  EventSearchRequest,
  EventTicketingAdapter,
  EventTicketingChannelCapability,
  InsuranceAdapter,
  InsuranceChannelCapability,
  InsurancePurchaseRequest,
  InsuranceQuoteRequest,
  LodgingAdapter,
  LodgingBookRequest,
  LodgingChannelCapability,
  LodgingSearchRequest,
  Offer,
  OrderChangeRequest,
  OrderOperations,
  OrderPassenger,
  OrderPayment,
  RailAdapter,
  RailBookRequest,
  RailChannelCapability,
  RailSearchRequest,
  TicketListingQuery,
  TransferAdapter,
  TransferBookRequest,
  TransfersChannelCapability,
  TransferSearchRequest,
} from '@otaip/core';
import type { BaseAdapterResilienceConfig } from '../base-adapter.js';
import type { PaymentProviderAdapter } from '../pipeline/payment-provider.js';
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
  | 'order_operations'
  | 'search_hotels'
  | 'search_rail'
  | 'search_cars'
  | 'search_transfers'
  | 'search_activities'
  | 'search_sailings'
  | 'quote_insurance'
  | 'search_events'
  | 'list_ticket_groups'
  | 'get_event_order'
  | 'vcr_sanitized'
  | 'vertical_cancel'
  | 'pci_token_only'
  | 'payment_lifecycle'
  | 'payment_idempotency'
  | 'webhook_hmac';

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

export interface VerticalTckBaseConfig {
  readonly supplierId: string;
  readonly fixture: VcrFixture;
  /** Pattern matching unsafe mutation URLs for fault injection & wire counts. */
  readonly mutationUrlPattern: RegExp;
  /** Optional pattern matching auth token URLs kept healthy during 503 injection. */
  readonly authUrlPattern?: RegExp;
  readonly supportsCancel?: boolean;
  readonly bookingId?: string;
}

export interface LodgingAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => LodgingAdapter;
  readonly capabilities?: LodgingChannelCapability;
  readonly searchInput?: LodgingSearchRequest;
  readonly bookingInput?: LodgingBookRequest;
}

export interface RailAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => RailAdapter;
  readonly capabilities?: RailChannelCapability;
  readonly searchInput?: RailSearchRequest;
  readonly bookingInput?: RailBookRequest;
}

export interface CarAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => CarRentalAdapter;
  readonly capabilities?: CarChannelCapability;
  readonly searchInput?: CarSearchRequest;
  readonly bookingInput?: CarBookRequest;
}

export interface TransferAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => TransferAdapter;
  readonly capabilities?: TransfersChannelCapability;
  readonly searchInput?: TransferSearchRequest;
  readonly bookingInput?: TransferBookRequest;
}

export interface ActivityAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => ActivityAdapter;
  readonly capabilities?: ActivitiesChannelCapability;
  readonly searchInput?: ActivitySearchRequest;
  readonly bookingInput?: ActivityBookRequest;
}

export interface CruiseAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => CruiseAdapter;
  readonly capabilities?: CruiseChannelCapability;
  readonly searchInput?: CruiseSearchRequest;
  readonly bookingInput?: CruiseBookRequest;
}

export interface InsuranceAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => InsuranceAdapter;
  readonly capabilities?: InsuranceChannelCapability;
  readonly quoteInput?: InsuranceQuoteRequest;
  readonly purchaseInput?: InsurancePurchaseRequest;
}

export interface EventTicketingAdapterTckConfig extends VerticalTckBaseConfig {
  readonly createAdapter: () => EventTicketingAdapter;
  readonly capabilities?: EventTicketingChannelCapability;
  readonly searchInput?: EventSearchRequest;
  readonly listingQuery?: TicketListingQuery;
  readonly orderInput?: EventOrderRequest;
  /** Optional order ID passed to `getOrder` when implemented (defaults to `bookingId` or order response ID). */
  readonly orderId?: string;
}

export interface PaymentWebhookTckFixture {
  readonly payload: string | Uint8Array;
  readonly signature: string;
  readonly secret: string;
  /** Optional tampered signature (defaults to `'invalid-signature'`). */
  readonly tamperedSignature?: string;
  /** Optional tampered payload (defaults to appending whitespace to `payload`). */
  readonly tamperedPayload?: string | Uint8Array;
}

export interface PaymentProviderTckConfig {
  readonly providerId: string;
  readonly createProvider: () => PaymentProviderAdapter;
  /** Optional VCR fixture for HTTP-backed PSP adapters. */
  readonly fixture?: VcrFixture;
  /** Optional mutation URL pattern for wire call count & 503 fault injection. */
  readonly mutationUrlPattern?: RegExp;
  /** Optional auth URL pattern kept healthy during 503 fault injection. */
  readonly authUrlPattern?: RegExp;
  /** Optional currency code used in lifecycle requests (defaults to 'USD'). */
  readonly currency?: string;
  /** Optional webhook signing secret (defaults to a test-only placeholder). */
  readonly webhookSecret?: string;
  /** Optional provider-specific webhook payload/signature fixture. */
  readonly webhookFixture?: PaymentWebhookTckFixture;
}
