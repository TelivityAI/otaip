/**
 * PKFARE REST/JSON ↔ ConnectAdapter pure mappers.
 *
 * Uses decimal.js for all monetary calculations and string formatting.
 */

import Decimal from 'decimal.js';
import type {
  BookingResult,
  BookingStatus,
  BookingStatusResult,
  CabinClass,
  CreateBookingInput,
  FareBreakdown,
  FlightOffer,
  FlightSegment,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type {
  PkfareBookingResponse,
  PkfareCancelResponse,
  PkfarePricingResponse,
  PkfareSegment,
  PkfareShoppingResponse,
} from './types.js';

const CABIN_NORMALIZE: Record<string, CabinClass> = {
  economy: 'economy',
  premium_economy: 'premium_economy',
  business: 'business',
  first: 'first',
  Economy: 'economy',
  PremiumEconomy: 'premium_economy',
  Business: 'business',
  First: 'first',
  Y: 'economy',
  W: 'premium_economy',
  C: 'business',
  F: 'first',
};

function toDecimalString(value: number | string | undefined): string {
  return new Decimal(value ?? 0).toFixed(2);
}

function mapFareType(raw: 'PUBLIC' | 'PRIVATE' | 'NET' | undefined): 'published' | 'private' | 'net' {
  if (raw === 'PRIVATE') return 'private';
  if (raw === 'NET') return 'net';
  return 'published';
}

function mapBookingStatus(raw: string | undefined): BookingStatus {
  const normalized = (raw ?? '').toUpperCase();
  if (normalized.includes('ISSUED') || normalized.includes('TICKET')) return 'ticketed';
  if (normalized.includes('CANCEL')) return 'cancelled';
  if (normalized.includes('FAIL')) return 'failed';
  if (normalized.includes('PAY')) return 'payment_pending';
  if (normalized.includes('CONFIRM') || normalized.includes('TO_BE_PAID')) return 'confirmed';
  if (normalized.includes('HOLD') || normalized.includes('OPEN')) return 'held';
  return 'confirmed';
}

function mapSegment(seg: PkfareSegment): FlightSegment {
  return {
    origin: seg.departure,
    destination: seg.arrival,
    marketingCarrier: seg.airline,
    ...(seg.operatingCarrier ? { operatingCarrier: seg.operatingCarrier } : {}),
    flightNumber: seg.flightNum,
    departure: seg.departureDate,
    arrival: seg.arrivalDate,
    ...(seg.flightTime !== undefined ? { duration: `PT${seg.flightTime}M` } : {}),
    cabinClass: CABIN_NORMALIZE[seg.cabinClass ?? 'Y'] ?? 'economy',
    bookingClass: seg.bookingCode ?? 'Y',
    ...(seg.fareBasis ? { fareBasisCode: seg.fareBasis } : {}),
    ...(seg.equipment ? { equipment: seg.equipment } : {}),
    stops: seg.stopQuantity ?? 0,
  };
}

function buildFares(
  currency: string,
  passengers: PassengerCount,
  amounts: {
    adtFare?: number | string;
    adtTax?: number | string;
    chdFare?: number | string;
    chdTax?: number | string;
    infFare?: number | string;
    infTax?: number | string;
  },
): FareBreakdown[] {
  const fares: FareBreakdown[] = [];
  if (passengers.adults > 0) {
    const base = new Decimal(amounts.adtFare ?? 0);
    const tax = new Decimal(amounts.adtTax ?? 0);
    fares.push({
      passengerType: 'adult',
      baseFare: { amount: base.toFixed(2), currency },
      taxes: { amount: tax.toFixed(2), currency },
      total: { amount: base.plus(tax).toFixed(2), currency },
      count: passengers.adults,
    });
  }
  if (passengers.children && passengers.children > 0 && amounts.chdFare !== undefined) {
    const base = new Decimal(amounts.chdFare);
    const tax = new Decimal(amounts.chdTax ?? 0);
    fares.push({
      passengerType: 'child',
      baseFare: { amount: base.toFixed(2), currency },
      taxes: { amount: tax.toFixed(2), currency },
      total: { amount: base.plus(tax).toFixed(2), currency },
      count: passengers.children,
    });
  }
  if (passengers.infants && passengers.infants > 0 && amounts.infFare !== undefined) {
    const base = new Decimal(amounts.infFare);
    const tax = new Decimal(amounts.infTax ?? 0);
    fares.push({
      passengerType: 'infant',
      baseFare: { amount: base.toFixed(2), currency },
      taxes: { amount: tax.toFixed(2), currency },
      total: { amount: base.plus(tax).toFixed(2), currency },
      count: passengers.infants,
    });
  }
  return fares;
}

export function mapSearchRequest(
  input: SearchFlightsInput,
  partnerId: string,
): Record<string, unknown> {
  return {
    authentication: { partnerId },
    search: {
      adults: input.passengers.adults,
      children: input.passengers.children ?? 0,
      infants: input.passengers.infants ?? 0,
      nonstop: input.directOnly ? 1 : 0,
      ...(input.preferredAirlines?.length ? { airline: input.preferredAirlines.join(',') } : {}),
      ...(input.currency ? { currency: input.currency } : {}),
      searchAirLegs: [
        {
          departureDate: input.departureDate,
          origin: input.origin,
          destination: input.destination,
          ...(input.cabinClass ? { cabinClass: input.cabinClass } : {}),
        },
        ...(input.returnDate
          ? [
              {
                departureDate: input.returnDate,
                origin: input.destination,
                destination: input.origin,
                ...(input.cabinClass ? { cabinClass: input.cabinClass } : {}),
              },
            ]
          : []),
      ],
    },
  };
}

export function mapSearchResponse(
  response: PkfareShoppingResponse,
  defaultCurrency: string,
  passengers: PassengerCount,
): FlightOffer[] {
  return (response.solutions ?? []).map((sol) => {
    const currency = (sol.currency || defaultCurrency).toUpperCase();
    const fares = buildFares(currency, passengers, sol);
    const totalFromFares = fares.reduce(
      (sum, f) => sum.plus(new Decimal(f.total.amount).times(f.count)),
      new Decimal(0),
    );
    const totalAmount =
      sol.totalPrice !== undefined ? toDecimalString(sol.totalPrice) : totalFromFares.toFixed(2);
    const firstCabin = sol.journeys[0]?.segments[0]?.cabinClass ?? 'Y';

    return {
      offerId: sol.solutionId,
      supplier: 'pkfare',
      validatingCarrier: sol.platingCarrier,
      segments: sol.journeys.map((j) => j.segments.map(mapSegment)),
      fares,
      totalPrice: { amount: totalAmount, currency },
      fareType: mapFareType(sol.fareType),
      cabinClass: CABIN_NORMALIZE[firstCabin] ?? 'economy',
      refundable: sol.refundable ?? false,
      changeable: sol.changeable ?? false,
      ...(sol.baggageAllowance ? { baggageAllowance: sol.baggageAllowance } : {}),
      raw: sol,
    };
  });
}

export function mapPricingResponse(
  response: PkfarePricingResponse,
  offerId: string,
  defaultCurrency: string,
  passengers: PassengerCount,
): PricedItinerary {
  const currency = (response.currency || defaultCurrency).toUpperCase();
  const fares = buildFares(currency, passengers, response);
  const totalFromFares = fares.reduce(
    (sum, f) => sum.plus(new Decimal(f.total.amount).times(f.count)),
    new Decimal(0),
  );
  const totalAmount =
    response.totalPrice !== undefined
      ? toDecimalString(response.totalPrice)
      : totalFromFares.toFixed(2);

  return {
    offerId: response.solutionId || offerId,
    supplier: 'pkfare',
    totalPrice: { amount: totalAmount, currency },
    fares,
    fareRules: {
      refundable: response.refundable ?? false,
      changeable: response.changeable ?? false,
    },
    priceChanged: response.priceChanged ?? false,
    available: response.available ?? true,
    raw: response,
  };
}

export function mapBookRequest(
  input: CreateBookingInput,
  partnerId: string,
): Record<string, unknown> {
  return {
    authentication: { partnerId },
    booking: {
      solutionId: input.offerId,
      passengers: input.passengers.map((p) => ({
        psgType: p.type === 'child' ? 'CHD' : p.type === 'infant' ? 'INF' : 'ADT',
        sex: p.gender,
        firstName: p.firstName,
        lastName: p.lastName,
        birthday: p.dateOfBirth,
        ...(p.passportNumber ? { cardNum: p.passportNumber } : {}),
        ...(p.passportExpiry ? { cardExpired: p.passportExpiry } : {}),
        ...(p.nationality ? { nationality: p.nationality } : {}),
      })),
      contact: {
        email: input.contact.email,
        telNum: input.contact.phone,
      },
    },
  };
}

export function mapBookingResponse(
  response: PkfareBookingResponse,
  input: CreateBookingInput,
  defaultCurrency: string,
): BookingResult {
  const currency = (response.currency ?? defaultCurrency).toUpperCase();
  return {
    bookingId: response.orderNum,
    supplier: 'pkfare',
    status: mapBookingStatus(response.status),
    pnr: response.pnr ?? response.orderNum,
    ...(response.ticketDeadline ? { paymentDeadline: response.ticketDeadline } : {}),
    segments: (response.journeys ?? []).map((j) => j.segments.map(mapSegment)),
    passengers: input.passengers,
    totalPrice: {
      amount: toDecimalString(response.totalPrice),
      currency,
    },
    raw: response,
  };
}

export function mapOrderDetailResponse(
  response: PkfareBookingResponse,
  bookingId: string,
  defaultCurrency: string,
): BookingStatusResult {
  const currency = (response.currency ?? defaultCurrency).toUpperCase();
  return {
    bookingId: response.orderNum || bookingId,
    supplier: 'pkfare',
    status: mapBookingStatus(response.status),
    ...(response.pnr ? { pnr: response.pnr } : {}),
    ...(response.airlinePnr ? { airlinePnr: response.airlinePnr } : {}),
    ...(response.ticketNums?.length ? { ticketNumbers: response.ticketNums } : {}),
    segments: (response.journeys ?? []).map((j) => j.segments.map(mapSegment)),
    passengers: (response.passengers ?? []).map((p) => ({
      type: p.psgType === 'CHD' ? 'child' : p.psgType === 'INF' ? 'infant' : 'adult',
      gender: p.sex ?? 'M',
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      dateOfBirth: p.birthday ?? '',
    })),
    totalPrice: {
      amount: toDecimalString(response.totalPrice),
      currency,
    },
    raw: response,
  };
}

export function mapCancelResponse(
  response: PkfareCancelResponse,
  bookingId: string,
): { success: boolean; message: string } {
  const success = (response.status ?? '').toUpperCase().includes('CANCEL');
  return {
    success,
    message:
      response.message ??
      (success
        ? `PKFARE order ${bookingId} cancelled`
        : `PKFARE order ${bookingId} returned status ${response.status ?? 'unknown'}`),
  };
}
