/**
 * TicketEvolutionAdapter — OTAIP `EventTicketingAdapter` for the Ticket Evolution
 * v9 REST API (`https://victorylive.atlassian.net/wiki/spaces/API`).
 *
 * Uses `X-Token` + HMAC-SHA256 Base64 `X-Signature` signing with `?` always
 * included and query parameters sorted alphabetically by key.
 *
 * TODO: DOMAIN_QUESTION: [Other] Confirm Ticket Evolution buyer client creation vs brokerage office Buy Order policy (Buy/Sell with `client_id` + `seller_id` vs wholesale Buy Order with `buyer_id`).
 * TODO: DOMAIN_QUESTION: [Other] Confirm Ticket Evolution fee, tax (`tax_signature` / Tax Quotes), and shipping breakdown ownership and all-in pricing disclosure rules by jurisdiction.
 * TODO: DOMAIN_QUESTION: [Other] Confirm Ticket Evolution live payment method types (`credit_card` Braintree nonce vs `offline` vs `evopay`) and fraud-prevention field requirements (`created_by_ip_address`, `session_id`).
 * TODO: DOMAIN_QUESTION: [Other] Confirm Ticket Evolution `pending_substitution` acceptance/rejection rules and when replacement orders should be submitted via `substitute_order_link_id`.
 */

import { Decimal } from 'decimal.js';
import { BaseVerticalGuard, requireIdempotencyKey } from '@otaip/connect';
import {
  AgentInputValidationError,
  type EventOrderRequest,
  type EventOrderResponse,
  type EventSearchRequest,
  type EventSummary,
  type EventTicketingAdapter,
  type TicketGroupOffer,
  type TicketListingQuery,
  type VerticalHealthStatus,
} from '@otaip/core';
import {
  buildSortedQueryString,
  buildTicketEvolutionAuthHeaders,
  type TicketEvolutionQueryInput,
} from './auth.js';
import {
  getTicketEvolutionBaseUrl,
  loadTicketEvolutionConfigFromEnv,
  TICKET_EVOLUTION_API_VERSION,
  TICKET_EVOLUTION_PRODUCTION_BASE_URL,
  TICKET_EVOLUTION_SANDBOX_BASE_URL,
  validateTicketEvolutionConfig,
  type TicketEvolutionConfig,
} from './config.js';
import {
  extractTicketEvolutionErrorMessage,
  mapFormatToShipmentType,
  mapTicketEvolutionEvent,
  mapTicketEvolutionListing,
  mapTicketEvolutionOrder,
  normalizeOrderIdForUrl,
  TICKET_EVOLUTION_SUPPLIER_ID,
  validateSplitQuantity,
} from './mapper.js';
import type {
  TicketEvolutionCategoriesResponse,
  TicketEvolutionCreateOrderRequest,
  TicketEvolutionEventsResponse,
  TicketEvolutionListingsResponse,
  TicketEvolutionOrder,
  TicketEvolutionOrdersCreateResponse,
  TicketEvolutionSearchResponse,
  TicketEvolutionTicketGroup,
} from './types.js';

export type { TicketEvolutionConfig, TicketEvolutionEnvironment } from './config.js';
export {
  getTicketEvolutionBaseUrl,
  loadTicketEvolutionConfigFromEnv,
  TICKET_EVOLUTION_API_VERSION,
  TICKET_EVOLUTION_PRODUCTION_BASE_URL,
  TICKET_EVOLUTION_SANDBOX_BASE_URL,
  validateTicketEvolutionConfig,
};
export {
  buildCanonicalSignatureString,
  buildSortedQueryString,
  buildTicketEvolutionAuthHeaders,
  computeTicketEvolutionSignature,
  extractSigningHost,
} from './auth.js';
export { ticketEvolutionCapabilities } from './capabilities.js';
export {
  mapFormatToShipmentType,
  mapTicketEvolutionEvent,
  mapTicketEvolutionListing,
  mapTicketEvolutionOrder,
  mapTicketEvolutionOrderState,
  normalizeOrderIdForUrl,
  TICKET_EVOLUTION_SUPPLIER_ID,
  toMoneyAmount,
  validateSplitQuantity,
} from './mapper.js';
export { MockTicketEvolutionAdapter } from './mock-ticket-evolution-adapter.js';
export type * from './types.js';

export class TicketEvolutionHttpError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'TicketEvolutionHttpError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError') return false;
  return err instanceof TypeError;
}

function matchesText(haystack: string | undefined, needle: string | undefined): boolean {
  if (!needle) return true;
  if (!haystack) return false;
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

export class TicketEvolutionAdapter implements EventTicketingAdapter {
  readonly supplierId = TICKET_EVOLUTION_SUPPLIER_ID;
  readonly supplierName = 'Ticket Evolution v9';

  private readonly config: TicketEvolutionConfig;
  private readonly baseUrl: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: unknown) {
    this.config = validateTicketEvolutionConfig(config);
    this.baseUrl = getTicketEvolutionBaseUrl(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.environment === 'production',
      reconcileHint: 'getOrder',
    });
  }

  private buildUrlAndPath(
    resourcePath: string,
    query?: TicketEvolutionQueryInput,
  ): { fullUrl: string; signingPath: string; sortedQuery: string } {
    const normalized = resourcePath.startsWith('/') ? resourcePath : `/${resourcePath}`;
    const sortedQuery = buildSortedQueryString(query);
    const basePathname = new URL(this.baseUrl).pathname.replace(/\/+$/, '');
    const signingPath = `${basePathname}${normalized}`;
    const fullUrl = sortedQuery
      ? `${this.baseUrl}${normalized}?${sortedQuery}`
      : `${this.baseUrl}${normalized}`;
    return { fullUrl, signingPath, sortedQuery };
  }

  private async executeOnce<T>(params: {
    method: 'GET' | 'POST';
    resourcePath: string;
    query?: TicketEvolutionQueryInput;
    rawBody?: string;
    signal?: AbortSignal;
  }): Promise<T> {
    const { fullUrl, signingPath } = this.buildUrlAndPath(params.resourcePath, params.query);
    const headers = buildTicketEvolutionAuthHeaders({
      method: params.method,
      host: this.baseUrl,
      path: signingPath,
      ...(params.query !== undefined ? { query: params.query } : {}),
      ...(params.rawBody !== undefined ? { body: params.rawBody } : {}),
      apiToken: this.config.apiToken,
      apiSecret: this.config.apiSecret,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 30_000);
    if (params.signal) {
      params.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    try {
      const response = await fetch(fullUrl, {
        method: params.method,
        headers,
        ...(params.rawBody !== undefined ? { body: params.rawBody } : {}),
        signal: controller.signal,
      });

      const text = await response.text();
      let data: unknown;
      if (text) {
        try {
          data = JSON.parse(text) as unknown;
        } catch {
          data = { message: text };
        }
      }

      if (!response.ok) {
        throw new TicketEvolutionHttpError(
          response.status,
          extractTicketEvolutionErrorMessage(response.status, data),
        );
      }

      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Retry safe GET requests on transient 429/5xx or network errors.
   * Never used for non-idempotent POST /v9/orders calls.
   */
  private async getJson<T>(
    resourcePath: string,
    query?: TicketEvolutionQueryInput,
    signal?: AbortSignal,
  ): Promise<T> {
    const maxRetries = this.config.maxRetries ?? 2;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.executeOnce<T>({
          method: 'GET',
          resourcePath,
          ...(query !== undefined ? { query } : {}),
          ...(signal ? { signal } : {}),
        });
      } catch (err) {
        lastError = err;
        const canRetry =
          attempt < maxRetries &&
          ((err instanceof TicketEvolutionHttpError && err.retryable) ||
            isRetryableNetworkError(err));
        if (!canRetry) throw err;
      }
    }

    throw lastError;
  }

  async searchEvents(request: EventSearchRequest): Promise<EventSummary[]> {
    const perPage = Math.min(Math.max(request.limit ?? 20, 1), 100);

    let mapped: EventSummary[];
    if (request.query && request.query.trim().length > 0) {
      const res = await this.getJson<TicketEvolutionSearchResponse>(
        '/search',
        {
          q: request.query.trim(),
          types: 'events',
          order_by_popularity: true,
          page: 1,
          per_page: perPage,
        },
        request.signal,
      );
      mapped = (res.results ?? [])
        .filter((item) => !item._type || item._type.toLowerCase() === 'event')
        .map(mapTicketEvolutionEvent);
    } else {
      const res = await this.getJson<TicketEvolutionEventsResponse>(
        '/events',
        {
          page: 1,
          per_page: perPage,
          ...(request.dateFrom ? { 'occurs_at.gte': request.dateFrom } : {}),
          ...(request.dateTo ? { 'occurs_at.lte': request.dateTo } : {}),
        },
        request.signal,
      );
      mapped = (res.events ?? []).map(mapTicketEvolutionEvent);
    }

    return mapped.filter(
      (event) =>
        matchesText(event.city, request.city) &&
        matchesText(event.countryCode, request.countryCode) &&
        matchesText(event.category, request.category),
    );
  }

  async listTicketGroups(query: TicketListingQuery): Promise<TicketGroupOffer[]> {
    if (!query.eventId || query.eventId.trim().length === 0) {
      throw new AgentInputValidationError(this.supplierId, 'eventId', 'eventId is required');
    }

    const res = await this.getJson<TicketEvolutionListingsResponse>(
      '/listings',
      {
        event_id: query.eventId.trim(),
        ...(query.quantity !== undefined ? { quantity: query.quantity } : {}),
        ...(query.section ? { section: query.section } : {}),
        ...(query.type ? { type: query.type } : {}),
      },
      query.signal,
    );

    const offers = (res.ticket_groups ?? []).map((group) =>
      mapTicketEvolutionListing(group, query.eventId.trim()),
    );

    return query.instantDeliveryOnly ? offers.filter((o) => o.instantDelivery === true) : offers;
  }

  private async fetchListingForSplitCheck(
    ticketGroupId: string,
    signal?: AbortSignal,
  ): Promise<TicketEvolutionTicketGroup> {
    return this.getJson<TicketEvolutionTicketGroup>(
      `/listings/${encodeURIComponent(ticketGroupId)}`,
      undefined,
      signal,
    );
  }

  private buildCreateOrderPayload(request: EventOrderRequest): TicketEvolutionCreateOrderRequest {
    const shippedItems = request.items.map((item) => {
      const shipmentType = mapFormatToShipmentType(item.deliveryFormat);
      const unitPrice = new Decimal(item.price.amount).toNumber();
      return {
        ...(shipmentType ? { type: shipmentType } : {}),
        items: [
          {
            ticket_group_id: item.ticketGroupId,
            quantity: item.quantity,
            price: unitPrice,
          },
        ],
      };
    });

    const buyerOfficeId = this.config.officeId;
    return {
      orders: [
        {
          ...(buyerOfficeId ? { buyer_id: buyerOfficeId } : {}),
          seller_reference_number: request.clientReference,
          shipped_items: shippedItems,
          tax: 0,
        },
      ],
    };
  }

  async createOrder(request: EventOrderRequest): Promise<EventOrderResponse> {
    // Enforce idempotencyKey before any wire call (including split pre-check GETs).
    const idempotencyKey = requireIdempotencyKey(
      request.idempotencyKey,
      'createOrder',
      this.supplierId,
    );

    if (!request.items || request.items.length === 0) {
      throw new AgentInputValidationError(
        this.supplierId,
        'items',
        'At least one ticket group item is required',
      );
    }

    for (const item of request.items) {
      if (!item.ticketGroupId || item.ticketGroupId.trim().length === 0) {
        throw new AgentInputValidationError(
          this.supplierId,
          'items.ticketGroupId',
          'ticketGroupId is required',
        );
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new AgentInputValidationError(
          this.supplierId,
          'items.quantity',
          'quantity must be a positive integer',
        );
      }
      const listing = await this.fetchListingForSplitCheck(item.ticketGroupId, request.signal);
      validateSplitQuantity(listing.splits, item.quantity, item.ticketGroupId);
    }

    const payload = this.buildCreateOrderPayload(request);
    const rawBody = JSON.stringify(payload);
    const fallbackCurrency = request.items[0]?.price.currency ?? 'USD';

    return this.guard.runMutation({
      operation: 'createOrder',
      idempotencyKey,
      request: {
        items: request.items,
        clientReference: request.clientReference,
      },
      fn: async () => {
        // Non-idempotent mutation: NEVER auto-retry POST /v9/orders.
        const res = await this.executeOnce<TicketEvolutionOrdersCreateResponse>({
          method: 'POST',
          resourcePath: '/orders',
          rawBody,
          ...(request.signal ? { signal: request.signal } : {}),
        });

        const order: TicketEvolutionOrder | undefined =
          res.orders?.[0] ?? (res.id !== undefined ? (res as TicketEvolutionOrder) : undefined);
        if (!order) {
          throw new TicketEvolutionHttpError(
            502,
            'Ticket Evolution POST /v9/orders returned empty order payload',
          );
        }

        return mapTicketEvolutionOrder(order, request.clientReference, fallbackCurrency);
      },
    });
  }

  async getOrder(orderId: string): Promise<EventOrderResponse> {
    if (!orderId || orderId.trim().length === 0) {
      throw new AgentInputValidationError(this.supplierId, 'orderId', 'orderId is required');
    }

    const urlOrderId = normalizeOrderIdForUrl(orderId);
    const order = await this.getJson<TicketEvolutionOrder>(
      `/orders/${encodeURIComponent(urlOrderId)}`,
    );
    return mapTicketEvolutionOrder(order, orderId);
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.getJson<TicketEvolutionCategoriesResponse>('/categories', { per_page: 1 });
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}
