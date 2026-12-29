/**
 * Priceline Partner Network (PPS) multi-vertical adapter.
 *
 * Implements `LodgingAdapter` (verified Hotel Unified Express Path OAS 3.1.0) as primary
 * vertical, plus typed multi-vertical methods strictly from the verified Air, Car, Insurance,
 * and Content (`vp` -> `/api/shared`) OAS 3.1.0 specifications.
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
import { appendPricelineAuthParams } from './auth.js';
import {
  getPricelineBaseHost,
  validatePricelineConfig,
  type PricelineConfig,
} from './config.js';
import {
  PRICELINE_SUPPLIER_ID,
  applyDestinationQuery,
  mapPricelineAvailability,
  mapPricelineBookResult,
  mapPricelineContract,
  mapPricelineLookUpResult,
} from './mapper.js';
import type {
  PricelineAutoSuggestRequest,
  PricelineAutoSuggestResponse,
  PricelineCarContractResponse,
  PricelineCarResultsResponse,
  PricelineCarSearchRequest,
  PricelineFlightContractResponse,
  PricelineFlightRoundTripRequest,
  PricelineFlightRoundTripResponse,
  PricelineHotelAvailabilityEnvelope,
  PricelineHotelBookEnvelope,
  PricelineHotelCancelEnvelope,
  PricelineHotelContractEnvelope,
  PricelineHotelCountriesResponse,
  PricelineHotelLookUpEnvelope,
  PricelineInsuranceLookUpResponse,
  PricelineInsuranceQuoteRequest,
  PricelineInsuranceQuoteResponse,
} from './types.js';

export class PricelineApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'PricelineApiError';
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

export class PricelineAdapter implements LodgingAdapter {
  readonly supplierId = PRICELINE_SUPPLIER_ID;
  readonly supplierName = 'Priceline Partner Network';

  private readonly config: PricelineConfig;
  private readonly baseHost: string;
  private readonly guard: BaseVerticalGuard;

  constructor(config: PricelineConfig) {
    this.config = validatePricelineConfig(config);
    this.baseHost = getPricelineBaseHost(this.config);
    this.guard = new BaseVerticalGuard(this.supplierId, {
      liveMode: this.config.liveMode ?? this.config.environment === 'prod',
    });
  }

  private async getJson<T>(
    servicePath: string,
    params: URLSearchParams,
    signal?: AbortSignal,
  ): Promise<T> {
    appendPricelineAuthParams(params, this.config);
    const res = await fetch(`${this.baseHost}${servicePath}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) {
      // Never include query string (contains api_key and refid) in error messages.
      throw new PricelineApiError(res.status, `Priceline GET ${servicePath} failed`);
    }
    return (await res.json()) as T;
  }

  private async postForm<T>(
    servicePath: string,
    form: URLSearchParams,
    signal?: AbortSignal,
  ): Promise<T> {
    const authParams = appendPricelineAuthParams(new URLSearchParams(), this.config);
    const res = await fetch(`${this.baseHost}${servicePath}?${authParams.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) {
      throw new PricelineApiError(res.status, `Priceline POST ${servicePath} failed`);
    }
    return (await res.json()) as T;
  }

  // -------------------------------------------------------------------------
  // LodgingAdapter (Hotel Unified Express Path — OAS 3.1.0)
  // -------------------------------------------------------------------------

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({
      check_in: request.checkIn,
      check_out: request.checkOut,
      rooms: String(request.rooms),
      adults: String(request.adults),
      currency,
    });
    if (request.childrenAges?.length) {
      params.set('children', String(request.childrenAges.length));
    }
    applyDestinationQuery(params, request.destination);

    const res = await this.getJson<PricelineHotelAvailabilityEnvelope>(
      '/api/hotel/getExpress.Availability',
      params,
      request.signal,
    );
    return mapPricelineAvailability(res, currency);
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const currency = request.currency ?? this.config.defaultCurrency ?? 'USD';
    const params = new URLSearchParams({ ppn_bundle: request.rateKey });
    const res = await this.getJson<PricelineHotelContractEnvelope>(
      '/api/hotel/getExpress.Contract',
      params,
      request.signal,
    );
    return mapPricelineContract(res, request.rateKey, currency);
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    // Uses the verified Direct Billing `oneOf` branch (`direct_billing=1`) — no raw PAN/CVV fields.
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Priceline PPS partner billing mode (Direct Billing vs tokenized Merchant-of-Record handoff) for live bookings.
    const form = new URLSearchParams({
      format: 'json2',
      ppn_bundle: request.rateKey,
      direct_billing: '1',
      name_first: request.holder.firstName,
      name_last: request.holder.lastName,
      email: request.holder.email ?? '',
      phone_number: request.holder.phone ?? '',
      partner_tripid: request.clientReference,
    });

    return this.guard.runMutation({
      operation: 'bookHotel',
      idempotencyKey: request.idempotencyKey,
      request: { rateKey: request.rateKey, clientReference: request.clientReference },
      fn: async () => {
        const res = await this.postForm<PricelineHotelBookEnvelope>(
          '/api/hotel/getExpress.Book',
          form,
          request.signal,
        );
        return mapPricelineBookResult(res, request.clientReference);
      },
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const currency = this.config.defaultCurrency ?? 'USD';
    const form = new URLSearchParams({
      format: 'json2',
      partner_tripid: bookingReference,
    });
    const res = await this.postForm<PricelineHotelLookUpEnvelope>(
      '/api/hotel/getExpress.LookUp',
      form,
    );
    return mapPricelineLookUpResult(res, currency);
  }

  async cancelHotelBooking(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Priceline PPS cancel `ppn_bundle` retrieval flow from `getExpress.LookUp` and cancellation penalty reconciliation rules.
    return this.guard.runMutation({
      operation: 'cancelHotelBooking',
      idempotencyKey,
      request: { bookingReference },
      fn: async () => {
        const form = new URLSearchParams({
          format: 'json2',
          ppn_bundle: bookingReference,
        });
        await this.postForm<PricelineHotelCancelEnvelope>(
          '/api/hotel/getExpress.Cancel',
          form,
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
      await this.downloadHotelCountries(1);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  // -------------------------------------------------------------------------
  // Verified Multi-Vertical Operations (Air, Car, Insurance, Content `vp`)
  // -------------------------------------------------------------------------

  async autoSuggestHotel(
    request: PricelineAutoSuggestRequest,
    signal?: AbortSignal,
  ): Promise<PricelineAutoSuggestResponse> {
    const params = new URLSearchParams({ string: request.query });
    if (request.maxResults !== undefined) {
      params.set('max_results', String(request.maxResults));
    }
    return this.getJson<PricelineAutoSuggestResponse>(
      '/api/hotel/getAutoSuggestV2',
      params,
      signal,
    );
  }

  async searchFlightsRoundTrip(
    request: PricelineFlightRoundTripRequest,
    signal?: AbortSignal,
  ): Promise<PricelineFlightRoundTripResponse> {
    const params = new URLSearchParams({
      adults: String(request.adults),
      origin_airport_code: request.originAirportCode,
      destination_airport_code: request.destinationAirportCode,
    });
    for (const date of request.departureDates) {
      params.append('departure_date', date);
    }
    if (request.cabinClass) params.set('cabin_class', request.cabinClass);
    if (request.requestedCurrency) params.set('requested_currency', request.requestedCurrency);
    return this.getJson<PricelineFlightRoundTripResponse>(
      '/api/air/getFlightRoundTrip',
      params,
      signal,
    );
  }

  async getFlightContract(
    ppnBundle: string,
    requestedCurrency?: string,
    signal?: AbortSignal,
  ): Promise<PricelineFlightContractResponse> {
    const params = new URLSearchParams({ ppn_bundle: ppnBundle });
    if (requestedCurrency) params.set('requested_currency', requestedCurrency);
    return this.getJson<PricelineFlightContractResponse>(
      '/api/air/getFlightContract',
      params,
      signal,
    );
  }

  async searchCars(
    request: PricelineCarSearchRequest,
    signal?: AbortSignal,
  ): Promise<PricelineCarResultsResponse> {
    const params = new URLSearchParams({
      pickup_date: request.pickupDate,
      dropoff_date: request.dropoffDate,
      pickup_airport_code: request.pickupAirportCode,
    });
    if (request.pickupTime) params.set('pickup_time', request.pickupTime);
    if (request.dropoffTime) params.set('dropoff_time', request.dropoffTime);
    if (request.currency) params.set('currency', request.currency);
    if (request.driverAge !== undefined) params.set('driver_age', String(request.driverAge));
    return this.getJson<PricelineCarResultsResponse>(
      '/api/car/getResultsRequest',
      params,
      signal,
    );
  }

  async getCarContract(
    ppnBundle: string,
    currency?: string,
    signal?: AbortSignal,
  ): Promise<PricelineCarContractResponse> {
    const params = new URLSearchParams({ ppn_bundle: ppnBundle });
    if (currency) params.set('currency', currency);
    return this.getJson<PricelineCarContractResponse>(
      '/api/car/getContractRequest',
      params,
      signal,
    );
  }

  async quoteInsurance(
    request: PricelineInsuranceQuoteRequest,
    signal?: AbortSignal,
  ): Promise<PricelineInsuranceQuoteResponse> {
    const form = new URLSearchParams({
      format: 'json2',
      products: request.products,
      adults: String(request.adults),
    });
    if (request.children !== undefined) form.set('children', String(request.children));
    if (request.currency) form.set('currency', request.currency);
    return this.postForm<PricelineInsuranceQuoteResponse>(
      '/api/insurance/getQuote',
      form,
      signal,
    );
  }

  async lookupInsurance(
    partnerTripId: string,
    signal?: AbortSignal,
  ): Promise<PricelineInsuranceLookUpResponse> {
    const form = new URLSearchParams({
      format: 'json2',
      partner_tripid: partnerTripId,
    });
    return this.postForm<PricelineInsuranceLookUpResponse>(
      '/api/insurance/getLookUp',
      form,
      signal,
    );
  }

  async downloadHotelCountries(
    limit?: number,
    signal?: AbortSignal,
  ): Promise<PricelineHotelCountriesResponse> {
    const params = new URLSearchParams();
    if (limit !== undefined) params.set('limit', String(limit));
    return this.getJson<PricelineHotelCountriesResponse>(
      '/api/shared/getBOF2.Downloads.Hotel.Countries',
      params,
      signal,
    );
  }
}

export {
  PRICELINE_AIR_SPEC_URL,
  PRICELINE_CAR_SPEC_URL,
  PRICELINE_CONTENT_SPEC_URL,
  PRICELINE_HOTEL_SPEC_URL,
  PRICELINE_INSURANCE_SPEC_URL,
  PRICELINE_PROD_HOST,
  PRICELINE_SANDBOX_HOST,
  PRICELINE_SPEC_VERSION,
  getPricelineBaseHost,
  validatePricelineConfig,
} from './config.js';
export type { PricelineConfig } from './config.js';
export { appendPricelineAuthParams } from './auth.js';
export { pricelineCapabilities } from './capabilities.js';
export {
  PRICELINE_SUPPLIER_ID,
  applyDestinationQuery,
  mapPricelineAvailability,
  mapPricelineBookResult,
  mapPricelineContract,
  mapPricelineLookUpResult,
} from './mapper.js';
export type * from './types.js';
