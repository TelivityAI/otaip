/**
 * Duffel Cars API — types.
 *
 * Two layers:
 *   - **Canonical** (`Car*`) — the OTAIP-facing shape, matches the vendor brief.
 *   - **Wire** (`DuffelCars*`) — the raw JSON Duffel returns. Best-effort
 *     based on the brief; mappers tolerate missing fields. See
 *     `docs/knowledge-base/cars.md` for outstanding DOMAIN_QUESTIONs.
 */

import type {
  CarBaggage,
  CarBookingStatus,
  CarBookRequest,
  CarCancelResponse,
  CarCategory,
  CarCharge,
  CarCondition,
  CarDetails,
  CarDriver,
  CarLocation,
  CarMileage,
  CarPayment,
  CarPaymentType,
  CarQuote as CoreCarQuote,
  CarRate as CoreCarRate,
  CarBookResponse as CoreCarBookResponse,
  CarSearchLocation,
  CarSearchRequest,
  CarSearchResult as CoreCarSearchResult,
  CarSupplier,
  CarTransmission,
  GeoCoordinates as CoreGeoCoordinates,
  MoneyAmount,
} from '@otaip/core';

// ---------------------------------------------------------------------------
// Shared (canonical Car* types promoted to @otaip/core and re-exported here)
// ---------------------------------------------------------------------------

export interface Money extends MoneyAmount {
  /** Decimal string — never parsed to Number. */
  amount: string;
  /** ISO 4217 currency code. */
  currency: string;
}

export interface GeoCoordinates extends CoreGeoCoordinates {
  latitude: number;
  longitude: number;
}

/** Duffel-facing CarRate preserving mutable Money fields for backward compatibility. */
export interface CarRate extends Omit<CoreCarRate, 'baseAmount' | 'totalAmount'> {
  baseAmount: Money;
  totalAmount: Money;
}

/** Duffel-facing CarSearchResult using mutable CarRate entries. */
export interface CarSearchResult extends Omit<CoreCarSearchResult, 'rates'> {
  rates: CarRate[];
}

/** Duffel-facing CarQuote preserving mutable Money fields for backward compatibility. */
export interface CarQuote extends Omit<CoreCarQuote, 'totalAmount'> {
  totalAmount: Money;
}

/** Duffel-facing CarBookResponse preserving mutable Money fields for backward compatibility. */
export interface CarBookResponse extends Omit<CoreCarBookResponse, 'totalAmount'> {
  totalAmount: Money;
}

export type {
  CarBaggage,
  CarBookingStatus,
  CarBookRequest,
  CarCancelResponse,
  CarCategory,
  CarCharge,
  CarCondition,
  CarDetails,
  CarDriver,
  CarLocation,
  CarMileage,
  CarPayment,
  CarPaymentType,
  CarSearchLocation,
  CarSearchRequest,
  CarSupplier,
  CarTransmission,
};

// ---------------------------------------------------------------------------
// Wire types — Duffel Cars API responses
// ---------------------------------------------------------------------------

export interface DuffelCarsSearchRequest {
  data: {
    pickup_date: string;
    pickup_time: string;
    pickup_location: { radius?: number; geographic_coordinates: GeoCoordinates };
    dropoff_date: string;
    dropoff_time: string;
    dropoff_location: { radius?: number; geographic_coordinates: GeoCoordinates };
    driver: { age: number; residence_country_code: string };
  };
}

export interface DuffelCarWire {
  name?: string;
  category?: string;
  type?: string;
  transmission?: 'automatic' | 'manual' | string;
  fuel?: string;
  code?: string;
  max_passengers?: number;
  baggage?: { small?: number; large?: number };
  air_conditioning?: boolean;
  images?: Array<string | { url?: string }>;
}

export interface DuffelCarsLocationWire {
  address?: string;
  geographic_coordinates?: { latitude?: number; longitude?: number };
  phone?: string;
  opening_hours?: string;
}

export interface DuffelCarsRateWire {
  id: string;
  car?: DuffelCarWire;
  supplier?: { name?: string; logo_url?: string };
  pickup_location?: DuffelCarsLocationWire;
  dropoff_location?: DuffelCarsLocationWire;
  base_amount?: string;
  base_currency?: string;
  total_amount?: string;
  total_currency?: string;
  payment_type?: string;
}

export interface DuffelCarsSearchResponse {
  data: {
    id: string;
    rates?: DuffelCarsRateWire[];
  };
}

export interface DuffelCarsQuoteRequest {
  data: { rate_id: string };
}

export interface DuffelCarsQuoteWire extends DuffelCarsRateWire {
  search_id?: string;
  rate_id?: string;
  conditions?: Array<{ title?: string; text?: string }>;
  charges?: Array<{ amount?: string; currency?: string; description?: string }>;
  mileage?: { unlimited?: boolean; included?: number; unit?: string };
  privacy_policies?: Array<string | { text?: string; url?: string }>;
}

export interface DuffelCarsQuoteResponse {
  data: DuffelCarsQuoteWire;
}

export interface DuffelCarsBookingRequest {
  data: {
    quote_id: string;
    driver: {
      given_name: string;
      family_name: string;
      email: string;
      phone_number: string;
      date_of_birth?: string;
    };
    payment?: CarPayment;
    metadata?: Record<string, string>;
    inbound_flight_number?: string;
  };
}

export interface DuffelCarsBookingWire {
  id: string;
  status?: string;
  reference?: string;
  confirmed_at?: string;
  car?: DuffelCarWire;
  supplier?: { name?: string; logo_url?: string };
  pickup_location?: DuffelCarsLocationWire;
  dropoff_location?: DuffelCarsLocationWire;
  total_amount?: string;
  total_currency?: string;
}

export interface DuffelCarsBookingResponse {
  data: DuffelCarsBookingWire;
}

export interface DuffelCarsCancelResponse {
  data: {
    id?: string;
    status?: string;
    cancelled_at?: string;
  };
}
