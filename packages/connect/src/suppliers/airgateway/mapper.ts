/**
 * AirGateway NDC ↔ ConnectAdapter / AIDM Order pure mappers.
 *
 * Uses decimal.js for all monetary formatting.
 */

import Decimal from 'decimal.js';
import type { Order } from '@otaip/core';
import type {
  BookingResult,
  BookingStatusResult,
  CabinClass,
  FareBreakdown,
  FlightOffer,
  FlightSegment,
  MoneyAmount,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type {
  AirGatewayAirShoppingResponse,
  AirGatewayAmount,
  AirGatewayOfferPriceResponse,
  AirGatewayOrderResponse,
  AirGatewaySegment,
} from './types.js';

const CABIN_NORMALIZE: Record<string, CabinClass> = {
  economy: 'economy',
  premium_economy: 'premium_economy',
  business: 'business',
  first: 'first',
  Y: 'economy',
  W: 'premium_economy',
  C: 'business',
  F: 'first',
};

function toDecimalString(value: number | string | undefined): string {
  return new Decimal(value ?? 0).toFixed(2);
}

function toMoneyAmount(amount: AirGatewayAmount | undefined, fallbackCurrency: string): MoneyAmount {
  return {
    amount: toDecimalString(amount?.value),
    currency: (amount?.currency ?? fallbackCurrency).toUpperCase(),
  };
}

function mapPaxType(code: 'ADT' | 'CHD' | 'INF'): 'adult' | 'child' | 'infant' {
  if (code === 'CHD') return 'child';
  if (code === 'INF') return 'infant';
  return 'adult';
}

function mapSegment(seg: AirGatewaySegment): FlightSegment {
  return {
    origin: seg.departure.airportCode,
    destination: seg.arrival.airportCode,
    marketingCarrier: seg.marketingCarrier.airlineID,
    ...(seg.operatingCarrier?.airlineID
      ? { operatingCarrier: seg.operatingCarrier.airlineID }
      : {}),
    flightNumber: seg.marketingCarrier.flightNumber,
    departure: seg.departure.dateTime,
    arrival: seg.arrival.dateTime,
    ...(seg.duration ? { duration: seg.duration } : {}),
    cabinClass: seg.cabin ?? 'economy',
    bookingClass: seg.classOfService ?? 'Y',
    ...(seg.fareBasisCode ? { fareBasisCode: seg.fareBasisCode } : {}),
    ...(seg.aircraftCode ? { equipment: seg.aircraftCode } : {}),
    stops: seg.stops ?? 0,
  };
}

export function mapSearchRequest(input: SearchFlightsInput): Record<string, unknown> {
  return {
    originDestinations: [
      {
        departure: { airportCode: input.origin, date: input.departureDate },
        arrival: { airportCode: input.destination },
      },
      ...(input.returnDate
        ? [
            {
              departure: { airportCode: input.destination, date: input.returnDate },
              arrival: { airportCode: input.origin },
            },
          ]
        : []),
    ],
    passengers: [
      { passengerType: 'ADT', count: input.passengers.adults },
      ...(input.passengers.children ? [{ passengerType: 'CHD', count: input.passengers.children }] : []),
      ...(input.passengers.infants ? [{ passengerType: 'INF', count: input.passengers.infants }] : []),
    ],
    ...(input.cabinClass ? { metadata: { cabin: input.cabinClass } } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
  };
}

export function mapSearchResponse(
  response: AirGatewayAirShoppingResponse,
  defaultCurrency: string,
): FlightOffer[] {
  return (response.offers ?? []).map((offer) => {
    const firstCabin = offer.flights[0]?.segments[0]?.cabin ?? 'economy';
    const fares: FareBreakdown[] = (offer.fares ?? []).map((f) => ({
      passengerType: mapPaxType(f.passengerType),
      baseFare: toMoneyAmount(f.base, defaultCurrency),
      taxes: toMoneyAmount(f.taxes, defaultCurrency),
      total: toMoneyAmount(f.total, defaultCurrency),
      count: f.count,
    }));

    return {
      offerId: offer.offerID,
      supplier: 'airgateway',
      validatingCarrier: offer.owner,
      segments: offer.flights.map((fl) => fl.segments.map(mapSegment)),
      fares,
      totalPrice: toMoneyAmount(offer.price, defaultCurrency),
      fareType: 'published',
      cabinClass: CABIN_NORMALIZE[firstCabin] ?? 'economy',
      refundable: offer.refundable ?? false,
      changeable: offer.changeable ?? false,
      ...(offer.baggageAllowance ? { baggageAllowance: offer.baggageAllowance } : {}),
      ...(offer.expiration ? { expiresAt: offer.expiration } : {}),
      raw: offer,
    };
  });
}

export function mapPriceResponse(
  response: AirGatewayOfferPriceResponse,
  defaultCurrency: string,
  passengers: PassengerCount,
): PricedItinerary {
  const totalPrice = toMoneyAmount(response.price, defaultCurrency);
  const fares: FareBreakdown[] = (response.fares ?? []).map((f) => ({
    passengerType: mapPaxType(f.passengerType),
    baseFare: toMoneyAmount(f.base, defaultCurrency),
    taxes: toMoneyAmount(f.taxes, defaultCurrency),
    total: toMoneyAmount(f.total, defaultCurrency),
    count: f.count,
  }));

  if (fares.length === 0) {
    fares.push({
      passengerType: 'adult',
      baseFare: totalPrice,
      taxes: { amount: '0.00', currency: totalPrice.currency },
      total: totalPrice,
      count: passengers.adults,
    });
  }

  return {
    offerId: response.offerID,
    supplier: 'airgateway',
    totalPrice,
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

export function mapAirGatewayOrderToAidmOrder(
  response: AirGatewayOrderResponse,
  defaultCurrency: string,
): Order {
  const now = new Date().toISOString();
  return {
    orderId: response.id,
    owner: response.owner,
    status: response.status,
    orderItems: response.orderItems.map((item) => ({
      orderItemId: item.orderItemId,
      offerItemRef: item.offerItemRef,
      status: item.status,
      price: {
        amount: toDecimalString(item.price.value),
        currencyCode: (item.price.currency || defaultCurrency).toUpperCase(),
      },
      services: item.services,
    })),
    passengers: response.passengers,
    payments: (response.payments ?? []).map((p) => ({
      paymentId: p.paymentId,
      method: p.method,
      amount: {
        amount: toDecimalString(p.amount.value),
        currencyCode: (p.amount.currency || defaultCurrency).toUpperCase(),
      },
      status: p.status,
      ...(p.processedAt ? { processedAt: p.processedAt } : {}),
    })),
    ticketDocuments: response.ticketDocuments ?? [],
    createdAt: response.createdAt ?? now,
    updatedAt: response.updatedAt ?? now,
    source: 'airgateway',
  };
}

export function mapOrderToBookingResult(order: Order): BookingResult {
  const firstPrice = order.orderItems[0]?.price;
  const totalAmount = order.orderItems.reduce(
    (sum, item) => sum.plus(new Decimal(item.price.amount)),
    new Decimal(0),
  );
  return {
    bookingId: order.orderId,
    supplier: 'airgateway',
    status:
      order.status === 'partially_ticketed' || order.status === 'completed'
        ? 'confirmed'
        : order.status === 'pending'
          ? 'held'
          : order.status,
    pnr: order.orderId,
    segments: [],
    passengers: order.passengers.map((p) => ({
      type: p.passengerType === 'CHD' ? 'child' : p.passengerType === 'INF' ? 'infant' : 'adult',
      gender: p.gender === 'Female' ? 'F' : 'M',
      firstName: p.givenName,
      lastName: p.surname,
      dateOfBirth: p.dateOfBirth ?? '',
    })),
    totalPrice: {
      amount: totalAmount.toFixed(2),
      currency: firstPrice?.currencyCode ?? 'EUR',
    },
    raw: order,
  };
}

export function mapOrderToStatusResult(order: Order, bookingId: string): BookingStatusResult {
  const base = mapOrderToBookingResult(order);
  const ticketNumbers = order.ticketDocuments.map((t) => t.ticketNumber);
  return {
    ...base,
    bookingId,
    ...(ticketNumbers.length > 0 ? { ticketNumbers } : {}),
  };
}
