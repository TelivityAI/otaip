/**
 * PKFARE Flight Buyer API ConnectAdapter.
 *
 * Verified live OpenAPI 3.0.1 YAML docs:
 *   https://apifox.pkfare.com/apidoc/docs-site/345083/llms.txt
 *
 * Authentication: Signature V2 (`PK2-HMAC-SHA256`) using `X-PK-*` headers
 * computed over canonical path, canonical query, timestamp, request ID, and
 * SHA-256 hex digest of the exact serialized JSON request body.
 */

import { BaseAdapter, ConnectError, type BaseAdapterResilienceConfig } from '../../base-adapter.js';
import type {
  BookingResult,
  BookingStatusResult,
  ConnectAdapter,
  CreateBookingInput,
  FlightOffer,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import { buildPkfareHeaders } from './auth.js';
import {
  getPkfareBaseUrl,
  validatePkfareConfig,
  type PkfareConfig,
} from './config.js';
import {
  buildPkfareBookingRequest,
  buildPkfarePricingRequest,
  buildPkfareSearchRequest,
  mapPkfareBookingResponse,
  mapPkfareOrderDetail,
  mapPkfarePricingResponse,
  mapPkfareShoppingResponse,
} from './mapper.js';
import type {
  PkfareCancelRequest,
  PkfareOrderDetailV14Data,
  PkfareOrderDetailV14Request,
  PkfarePreciseBookingV8Data,
  PkfarePrecisePricingV12Data,
  PkfareResponse,
  PkfareShoppingV10Data,
  PkfareTicketingData,
  PkfareTicketingRequest,
  PkfareWalletBalanceData,
} from './types.js';

export class PkfareAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'pkfare';
  readonly supplierName = 'PKFARE Flight Buyer API';
  private readonly config: PkfareConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validatePkfareConfig(config);
    this.baseUrl = getPkfareBaseUrl(this.config);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const req = buildPkfareSearchRequest(input);
      const data = await this.post<PkfareShoppingV10Data>(
        '/json/shoppingV10',
        req,
        'searchFlights',
      );
      return mapPkfareShoppingResponse(
        data,
        input.passengers,
        input.currency ?? this.config.defaultCurrency,
      );
    });
  }

  async priceItinerary(
    offerId: string,
    passengers: PassengerCount,
  ): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const req = buildPkfarePricingRequest(offerId, passengers);
      const data = await this.post<PkfarePrecisePricingV12Data>(
        '/json/precisePricing_V12',
        req,
        'priceItinerary',
      );
      return mapPkfarePricingResponse(
        data,
        offerId,
        passengers,
        this.config.defaultCurrency,
      );
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const req = buildPkfareBookingRequest(input, this.config);
      const data = await this.post<PkfarePreciseBookingV8Data>(
        '/json/preciseBooking_V8',
        req,
        'createBooking',
      );
      return mapPkfareBookingResponse(data, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const req: PkfareOrderDetailV14Request = {
        data: {
          orderNum: bookingId,
          includeFields: 'passengers,journeys,solutions',
          includeOrderTypes: ['O', 'V', 'C', 'R'],
        },
      };
      const data = await this.post<PkfareOrderDetailV14Data>(
        '/json/orderDetail/V14',
        req,
        'getBookingStatus',
      );
      return mapPkfareOrderDetail(data, bookingId, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    // TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm PKFARE ticketing settlement method (prepay wallet balance vs Alipay) and ticket-number polling vs TicketIssuanceNotify webhook handling.
    return this.withRetry('requestTicketing', async () => {
      const req: PkfareTicketingRequest = {
        ticketing: { orderNum: bookingId },
      };
      const data = await this.post<PkfareTicketingData>(
        '/json/ticketing',
        req,
        'requestTicketing',
      );
      return {
        bookingId: data.orderNum ?? bookingId,
        supplier: this.supplierId,
        status: 'confirmed',
        segments: [],
        passengers: [],
        totalPrice: {
          amount:
            data.payAmount !== undefined ? data.payAmount.toFixed(2) : '0.00',
          currency: this.config.defaultCurrency,
        },
        raw: data,
      };
    });
  }

  async cancelBooking(
    bookingId: string,
  ): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [AGGREGATOR] PKFARE /json/cancel applies only before ticketing (status TO_BE_PAID); confirm void (/json/voidRequest) vs refund (/json/refundRequest) routing for issued tickets.
    return this.withRetry('cancelBooking', async () => {
      const req: PkfareCancelRequest = {
        cancel: { orderNum: bookingId },
      };
      await this.post<unknown>('/json/cancel', req, 'cancelBooking');
      return { success: true, message: `Cancelled order ${bookingId}` };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const path = '/json/walletBalance';
      const body = '{}';
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}${path}`,
        {
          method: 'POST',
          headers: buildPkfareHeaders(this.config, path, body),
          body,
        },
        5_000,
      );
      if (!response.ok) {
        return { healthy: false, latencyMs: Date.now() - start };
      }
      const envelope = (await response.json()) as PkfareResponse<PkfareWalletBalanceData>;
      return { healthy: envelope.errorCode === '0', latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async post<T>(path: string, bodyObj: unknown, operation: string): Promise<T> {
    // Serialize once before signing so the exact wire bytes match payloadHash.
    const body = JSON.stringify(bodyObj);
    const headers = buildPkfareHeaders(this.config, path, body);

    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body,
    });

    if (response.status === 401 || response.status === 403) {
      throw new ConnectError(
        `${operation}: Authentication failed (${response.status})`,
        this.supplierId,
        operation,
        false,
      );
    }

    if (!response.ok) {
      throw new ConnectError(
        `${operation} failed: ${response.status} ${response.statusText}`,
        this.supplierId,
        operation,
        response.status >= 500,
      );
    }

    const envelope = (await response.json()) as PkfareResponse<T>;
    if (envelope.errorCode !== '0') {
      throw new ConnectError(
        `${operation} error ${envelope.errorCode}: ${envelope.errorMsg}`,
        this.supplierId,
        operation,
        envelope.errorCode === 'S001',
      );
    }

    return (envelope.data ?? {}) as T;
  }
}

export {
  PKFARE_AUTH_SCHEME,
  PKFARE_AUTH_VERSION,
  PKFARE_EMPTY_PAYLOAD_SHA256,
  buildPkfareHeaders,
  canonicalizePkfarePath,
  canonicalizePkfareQuery,
  generatePkfareRequestId,
  rfc3986Encode,
  sha256Hex,
  signPkfareRequest,
} from './auth.js';
export { pkfareCapabilities } from './capabilities.js';
export {
  PKFARE_DEFAULT_BASE_URL,
  PKFARE_DOCS_INDEX_URL,
  PKFARE_SIGNATURE_V2_DOC_URL,
  getPkfareBaseUrl,
  pkfareConfigSchema,
  validatePkfareConfig,
} from './config.js';
export type { PkfareConfig } from './config.js';
export type * from './types.js';
