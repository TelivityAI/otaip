/**
 * Mystifly OnePoint REST API v1 ConnectAdapter.
 *
 * Verified live specifications:
 *   - OAS 3.0.1: https://restapidemo.myfarebox.com/api/docs/v1/swagger.json
 *   - WSDL response complexTypes: https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl
 *
 * Auth flow: `POST /api/CreateSession` -> `Authorization: Bearer <SessionId>`.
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
import { MystiflyAuth } from './auth.js';
import {
  getMystiflyBaseUrl,
  validateMystiflyConfig,
  type MystiflyConfig,
} from './config.js';
import {
  buildMystiflyBookRequest,
  buildMystiflySearchRequest,
  mapMystiflyBookResponse,
  mapMystiflyItineraryToOffer,
  mapMystiflyRevalidateResponse,
  mapMystiflyTripDetails,
} from './mapper.js';
import type {
  MystiflyAirBookRS,
  MystiflyAirCancelRQ,
  MystiflyAirCancelRS,
  MystiflyAirLowFareSearchRS,
  MystiflyAirOrderTicketRQ,
  MystiflyAirOrderTicketRS,
  MystiflyAirRevalidateRQ,
  MystiflyAirRevalidateRS,
  MystiflyAirTripDetailsRS,
  MystiflyEnvelope,
} from './types.js';

export class MystiflyAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'mystifly';
  readonly supplierName = 'Mystifly OnePoint';
  private readonly config: MystiflyConfig;
  private readonly auth: MystiflyAuth;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateMystiflyConfig(config);
    this.auth = new MystiflyAuth(this.config);
    this.baseUrl = getMystiflyBaseUrl(this.config);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const body = buildMystiflySearchRequest(input, this.config);
      // TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm whether tenant uses /api/v2/Search/Flight vs /api/v1/Search/Flight and exact REST envelope wrapping ({ Data, Success, Message } vs bare WCF DTO) in live sandbox.
      const data = await this.request<MystiflyAirLowFareSearchRS>(
        'POST',
        '/api/v2/Search/Flight',
        body,
        'searchFlights',
      );
      const offers: FlightOffer[] = [];
      for (const itin of data.PricedItineraries ?? []) {
        const mapped = mapMystiflyItineraryToOffer(
          itin,
          input.currency ?? this.config.defaultCurrency,
        );
        if (mapped) offers.push(mapped);
      }
      return offers;
    });
  }

  async priceItinerary(
    offerId: string,
    _passengers: PassengerCount,
  ): Promise<PricedItinerary> {
    void _passengers;
    return this.withRetry('priceItinerary', async () => {
      const body: MystiflyAirRevalidateRQ = {
        FareSourceCode: offerId,
        Target: this.config.target,
      };
      const data = await this.request<MystiflyAirRevalidateRS>(
        'POST',
        '/api/v1/Revalidate/Flight',
        body,
        'priceItinerary',
      );
      return mapMystiflyRevalidateResponse(data, offerId, this.config.defaultCurrency);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', async () => {
      const body = buildMystiflyBookRequest(input, this.config);
      const data = await this.request<MystiflyAirBookRS>(
        'POST',
        '/api/v1/Book/Flight',
        body,
        'createBooking',
      );
      return mapMystiflyBookResponse(data, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const data = await this.request<MystiflyAirTripDetailsRS>(
        'GET',
        `/api/TripDetails/${encodeURIComponent(bookingId)}`,
        undefined,
        'getBookingStatus',
      );
      return mapMystiflyTripDetails(data, bookingId, this.config.defaultCurrency);
    });
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    // TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm Mystifly LCC vs GDS OrderTicket payment/FareSourceCode requirements and ticketing time-limit buffer rules.
    return this.withRetry('requestTicketing', async () => {
      const body: MystiflyAirOrderTicketRQ = {
        UniqueID: bookingId,
        Target: this.config.target,
      };
      const ticketRes = await this.request<MystiflyAirOrderTicketRS>(
        'POST',
        '/api/v1/OrderTicket',
        body,
        'requestTicketing',
      );
      return {
        bookingId: ticketRes.UniqueID ?? bookingId,
        supplier: this.supplierId,
        status: ticketRes.Success === false ? 'failed' : 'ticketed',
        ...(ticketRes.UniqueID ? { pnr: ticketRes.UniqueID } : {}),
        segments: [],
        passengers: [],
        totalPrice: { amount: '0.00', currency: this.config.defaultCurrency },
        raw: ticketRes,
      };
    });
  }

  async cancelBooking(
    bookingId: string,
  ): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm when Mystifly cancellation must use /api/Void or /api/Refund PTR workflow instead of pre-ticket /api/v1/Booking/Cancel.
    return this.withRetry('cancelBooking', async () => {
      const body: MystiflyAirCancelRQ = {
        UniqueID: bookingId,
        Target: this.config.target,
      };
      const res = await this.request<MystiflyAirCancelRS>(
        'POST',
        '/api/v1/Booking/Cancel',
        body,
        'cancelBooking',
      );
      const success = res.Success !== false;
      return {
        success,
        message: success
          ? `Cancelled booking ${res.UniqueID ?? bookingId}`
          : (res.Errors?.map((e) => e.Message ?? e.Code).join('; ') ?? 'Cancel rejected'),
      };
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/api/CreateSession`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            AccountNumber: this.config.accountNumber,
            UserName: this.config.userName,
            Password: this.config.password,
          }),
        },
        5_000,
      );
      return { healthy: response.ok, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async request<T extends { Success?: boolean; Errors?: Array<{ Code?: string; Message?: string }> }>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    operation: string,
  ): Promise<T> {
    const token = await this.auth.getSessionToken();
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (response.status === 401) {
      this.auth.invalidate();
      throw new ConnectError(
        `${operation}: Authentication failed (401)`,
        this.supplierId,
        operation,
        true,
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

    const raw = (await response.json()) as MystiflyEnvelope<T> & T;
    const payload = (raw.Data ?? raw) as T;
    if (raw.Success === false) {
      throw new ConnectError(
        `${operation}: ${raw.Message ?? payload.Errors?.map((e) => e.Message ?? e.Code).join('; ') ?? 'Mystifly error'}`,
        this.supplierId,
        operation,
        false,
      );
    }
    return payload;
  }
}

export { MystiflyAuth } from './auth.js';
export { mystiflyCapabilities } from './capabilities.js';
export {
  MYSTIFLY_DEMO_BASE_URL,
  MYSTIFLY_PROD_BASE_URL,
  MYSTIFLY_SPEC_URL,
  MYSTIFLY_SPEC_VERSION,
  MYSTIFLY_WSDL_URL,
  getMystiflyBaseUrl,
  mystiflyConfigSchema,
  validateMystiflyConfig,
} from './config.js';
export type { MystiflyConfig } from './config.js';
export type * from './types.js';
