/**
 * Kyte API v3 mappers — pure functions translating between OTAIP Connect /
 * AIDM types and OpenAPI 3.0.3 wire payloads.
 *
 * Uses decimal.js to convert Kyte's integer minor-unit amounts (`Currency.decimals`)
 * into exact decimal strings without floating-point rounding drift.
 */

import Decimal from 'decimal.js';
import type {
  Order,
  OrderItem,
  OrderPassenger,
  OrderStatus,
  Service,
  TicketDocument,
} from '@otaip/core';
import type {
  BookingResult,
  BookingStatus,
  BookingStatusResult,
  CabinClass,
  CreateBookingInput,
  FareBreakdown,
  FlightOffer,
  FlightSegment,
  MoneyAmount,
  PassengerCount,
  PassengerDetail,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type { KyteConfig } from './config.js';
import type {
  KyteBookFlightRequest,
  KyteBookFlightResponse,
  KyteCabinType,
  KyteCompleteBooking,
  KyteCurrency,
  KyteFlightSegment,
  KyteJourney,
  KyteOffer,
  KyteOfferDetailsResponse,
  KyteSearchPassenger,
  KyteShopFlightResponse,
  KyteShopFlightsRequest,
} from './types.js';

const CABIN_TO_WIRE: Record<CabinClass, KyteCabinType> = {
  economy: 'economy',
  premium_economy: 'premiumEconomy',
  business: 'business',
  first: 'first',
};

/** Convert Kyte integer minor units (e.g. `6420` with `decimals: 2`) to `"64.20"`. */
export function minorUnitsToDecimal(
  amount: number | undefined,
  decimals: number = 2,
): string {
  if (amount === undefined || amount === null) {
    return new Decimal(0).toFixed(decimals);
  }
  const divisor = new Decimal(10).pow(decimals);
  return new Decimal(amount).div(divisor).toFixed(decimals);
}

export function kyteMoney(
  amount: number | undefined,
  currency: KyteCurrency | undefined,
  fallbackCurrency: string,
): MoneyAmount {
  const decimals = currency?.decimals ?? 2;
  return {
    amount: minorUnitsToDecimal(amount, decimals),
    currency: currency?.code ?? fallbackCurrency,
  };
}

function mapCabinFromWire(raw?: string): CabinClass {
  if (raw === 'first') return 'first';
  if (raw === 'business') return 'business';
  if (raw === 'premiumEconomy') return 'premium_economy';
  return 'economy';
}

function mapPassengerTypeFromWire(raw?: string): 'adult' | 'child' | 'infant' {
  if (raw === 'child') return 'child';
  if (raw === 'infant') return 'infant';
  return 'adult';
}

function mapTitleToWire(
  pax: PassengerDetail,
): 'mr' | 'mrs' | 'ms' | 'miss' | 'master' {
  const explicit = pax.title?.toLowerCase();
  if (
    explicit === 'mr' ||
    explicit === 'mrs' ||
    explicit === 'ms' ||
    explicit === 'miss' ||
    explicit === 'master'
  ) {
    return explicit;
  }
  if (pax.type === 'child' || pax.type === 'infant') {
    return pax.gender === 'M' ? 'master' : 'miss';
  }
  return pax.gender === 'M' ? 'mr' : 'ms';
}

function mapKyteSegment(seg: KyteFlightSegment): FlightSegment {
  return {
    origin: seg.departure.airport.code,
    destination: seg.arrival.airport.code,
    marketingCarrier: seg.marketingCarrier.code,
    ...(seg.operatingCarrier?.code ? { operatingCarrier: seg.operatingCarrier.code } : {}),
    flightNumber: seg.flightNumber,
    departure: `${seg.departure.date}T${seg.departure.time}`,
    arrival: `${seg.arrival.date}T${seg.arrival.time}`,
    duration: `PT${seg.duration}M`,
    cabinClass: 'economy',
    bookingClass: '',
    ...(seg.aircraft?.code ? { equipment: seg.aircraft.code } : {}),
    stops: 0,
  };
}

function buildOfferFares(offer: KyteOffer, fallbackCurrency: string): FareBreakdown[] {
  const decimals = offer.currency.decimals;
  const currency = offer.currency.code || fallbackCurrency;
  const groups = new Map<
    'adult' | 'child' | 'infant',
    { base: Decimal; taxes: Decimal; fees: Decimal; total: Decimal; count: number }
  >();

  for (const pax of offer.passengers) {
    const pType = mapPassengerTypeFromWire(pax.type);
    const entry = groups.get(pType) ?? {
      base: new Decimal(0),
      taxes: new Decimal(0),
      fees: new Decimal(0),
      total: new Decimal(0),
      count: 0,
    };
    const divisor = new Decimal(10).pow(decimals);
    for (const el of pax.priceBreakdown) {
      const amt = new Decimal(el.amount).div(divisor);
      if (el.type === 'base') entry.base = entry.base.plus(amt);
      else if (el.type === 'tax') entry.taxes = entry.taxes.plus(amt);
      else entry.fees = entry.fees.plus(amt);
    }
    entry.total = entry.total.plus(new Decimal(pax.price).div(divisor));
    entry.count += 1;
    groups.set(pType, entry);
  }

  return [...groups.entries()].map(([passengerType, g]) => ({
    passengerType,
    baseFare: { amount: g.base.toFixed(decimals), currency },
    taxes: { amount: g.taxes.toFixed(decimals), currency },
    ...(g.fees.gt(0) ? { fees: { amount: g.fees.toFixed(decimals), currency } } : {}),
    total: { amount: g.total.toFixed(decimals), currency },
    count: g.count,
  }));
}

export function buildKyteShopRequest(input: SearchFlightsInput): KyteShopFlightsRequest {
  const journeys: KyteJourney[] = [
    {
      date: { main: input.departureDate, type: 'departure' },
      departureAirport: input.origin,
      arrivalAirport: input.destination,
    },
  ];
  if (input.returnDate) {
    journeys.push({
      date: { main: input.returnDate, type: 'departure' },
      departureAirport: input.destination,
      arrivalAirport: input.origin,
    });
  }

  const passengers: KyteSearchPassenger[] = [];
  for (let i = 0; i < input.passengers.adults; i++) {
    passengers.push({ age: 30 });
  }
  for (let i = 0; i < (input.passengers.children ?? 0); i++) {
    passengers.push({ age: input.passengers.childAges?.[i] ?? 8 });
  }
  for (let i = 0; i < (input.passengers.infants ?? 0); i++) {
    passengers.push({ age: 1, seatRequested: false });
  }

  return {
    journeys,
    passengers,
    ...(input.cabinClass ? { cabinType: CABIN_TO_WIRE[input.cabinClass] } : {}),
    ...(input.directOnly ? { nonStopFlight: true } : {}),
    miniFareRule: true,
  };
}

export function buildKyteBookRequest(
  input: CreateBookingInput,
  config: KyteConfig,
): KyteBookFlightRequest {
  const rawPhone = input.contact.phone.trim();
  const hasPlus = rawPhone.startsWith('+');
  const countryCode = hasPlus ? (rawPhone.match(/^\+\d{1,3}/)?.[0] ?? config.defaultCountryCode) : config.defaultCountryCode;
  const localNumber = hasPlus ? rawPhone.slice(countryCode.length).replace(/[^\d]/g, '') : rawPhone.replace(/[^\d]/g, '');

  return {
    offerIds: [input.offerId],
    passengers: input.passengers.map((pax, idx) => ({
      id: String(idx + 1),
      firstName: pax.firstName,
      ...(pax.middleName ? { middleName: pax.middleName } : {}),
      lastName: pax.lastName,
      ...(pax.dateOfBirth ? { dateOfBirth: pax.dateOfBirth } : {}),
      gender: pax.gender === 'F' ? 'female' : 'male',
      title: mapTitleToWire(pax),
      type: pax.type,
      ...(idx === 0
        ? {
            contactInformation: {
              email: input.contact.email,
              phone: [
                {
                  countryCode,
                  number: localNumber || rawPhone,
                  type: 'Mobile',
                },
              ],
            },
          }
        : {}),
    })),
  };
}

export function mapKyteShopResponse(
  res: KyteShopFlightResponse,
  fallbackCurrency: string,
): FlightOffer[] {
  const offers: FlightOffer[] = [];
  for (const offer of Object.values(res.offers ?? {})) {
    const segments: FlightSegment[][] = [];
    for (const solId of offer.flightSolutions) {
      const solution = res.flightSolutions[solId];
      if (!solution) continue;
      const boundSegs = solution.segments.map(mapKyteSegment);
      if (boundSegs.length > 0) segments.push(boundSegs);
    }
    if (segments.length === 0) continue;

    const firstFare = Object.values(offer.fares ?? {})[0];
    // Annotate segment cabin/booking class from offer.fares when available.
    for (const fare of Object.values(offer.fares ?? {})) {
      const segSet = new Set(fare.segments);
      for (const bound of segments) {
        for (const seg of bound) {
          if (segSet.size > 0 && fare.fareClass) {
            seg.bookingClass = fare.fareClass;
            seg.cabinClass = fare.cabinType;
            if (fare.fareBasisCode) seg.fareBasisCode = fare.fareBasisCode;
          }
        }
      }
    }

    // TODO: DOMAIN_QUESTION: [LCC] Kyte shop offers carry fare rules in free-form `disclosures` on OfferDetails; confirm carrier-specific rules before setting refundable/changeable true.
    offers.push({
      offerId: offer.id,
      supplier: 'kyte',
      validatingCarrier: offer.owner,
      segments,
      fares: buildOfferFares(offer, fallbackCurrency),
      totalPrice: kyteMoney(offer.totalPrice, offer.currency, fallbackCurrency),
      fareType: firstFare?.fareType?.includes('negociated') ? 'negotiated' : 'published',
      cabinClass: mapCabinFromWire(firstFare?.cabinType),
      refundable: false,
      changeable: false,
      expiresAt: offer.expiration,
      raw: offer,
    });
  }
  return offers;
}

export function mapKyteOfferDetails(
  res: KyteOfferDetailsResponse,
  offerId: string,
  _passengers: PassengerCount,
  fallbackCurrency: string,
): PricedItinerary {
  void _passengers;
  const detail = res.details?.[offerId] ?? Object.values(res.details ?? {})[0];
  if (!detail) {
    return {
      offerId,
      supplier: 'kyte',
      totalPrice: { amount: '0.00', currency: fallbackCurrency },
      fares: [],
      fareRules: { refundable: false, changeable: false },
      priceChanged: false,
      available: false,
      raw: res,
    };
  }
  // TODO: DOMAIN_QUESTION: [LCC] Kyte OfferDetails returns unstructured `disclosures` and `servicingFees`; confirm Cat 31/33 mapping rules per airline.
  return {
    offerId: detail.id,
    supplier: 'kyte',
    totalPrice: kyteMoney(detail.amount, detail.currency, fallbackCurrency),
    fares: [],
    fareRules: { refundable: false, changeable: false },
    priceChanged: false,
    available: (res.errors?.length ?? 0) === 0,
    raw: res,
  };
}

export function mapKyteStatus(
  status?: string,
  ticketStatus?: string,
): BookingStatus {
  if (status === 'cancelled' || status === 'expired' || ticketStatus === 'cancelled') {
    return 'cancelled';
  }
  if (
    ticketStatus === 'ticketed' ||
    ticketStatus === 'ticketedNoItinerary' ||
    ticketStatus === 'ticketed-disrupted'
  ) {
    return 'ticketed';
  }
  if (ticketStatus === 'partiallyTicketed') return 'confirmed';
  if (ticketStatus === 'heldBooking' || ticketStatus === 'notTicketed') return 'held';
  return 'held';
}

export function mapKyteBookResponse(
  res: KyteBookFlightResponse,
  input: CreateBookingInput,
  fallbackCurrency: string,
): BookingResult {
  return {
    bookingId: res.id,
    supplier: 'kyte',
    status: mapKyteStatus(res.status, res.ticketStatus),
    ...(res.ticketTimeLimit ? { paymentDeadline: res.ticketTimeLimit } : {}),
    ...(res.itineraryRef ? { pnr: res.itineraryRef } : {}),
    segments: [],
    passengers: input.passengers,
    totalPrice: kyteMoney(res.totalCost, res.currency, fallbackCurrency),
    raw: res,
  };
}

export function mapKyteBookingStatus(
  booking: KyteCompleteBooking | undefined,
  fallbackBookingId: string,
  fallbackCurrency: string,
): BookingStatusResult {
  if (!booking) {
    return {
      bookingId: fallbackBookingId,
      supplier: 'kyte',
      status: 'failed',
      segments: [],
      passengers: [],
      totalPrice: { amount: '0.00', currency: fallbackCurrency },
    };
  }
  const pnr = booking.bookingRef?.[0]?.reference ?? booking.itineraryRef;
  const ticketNumbers = (booking.ticketDetails ?? [])
    .filter((t) => t.type === 'eTicket')
    .map((t) => t.number);
  const segments: FlightSegment[][] = Object.values(
    booking.itinerary?.flightSolutions ?? {},
  ).map((sol) => sol.segments.map(mapKyteSegment));
  const passengers: PassengerDetail[] = (booking.passengers ?? []).map((pax) => ({
    type: mapPassengerTypeFromWire(pax.type),
    gender: pax.gender === 'female' ? 'F' : 'M',
    ...(pax.title ? { title: pax.title.toUpperCase() } : {}),
    firstName: pax.firstName ?? '',
    lastName: pax.lastName ?? '',
    dateOfBirth: pax.dateOfBirth ?? '',
  }));

  return {
    bookingId: booking.id,
    supplier: 'kyte',
    status: mapKyteStatus(booking.status, booking.ticketStatus),
    ...(pnr ? { pnr } : {}),
    ...(booking.bookingRef?.[0]?.reference ? { airlinePnr: booking.bookingRef[0].reference } : {}),
    ...(ticketNumbers.length > 0 ? { ticketNumbers } : {}),
    segments,
    passengers,
    totalPrice: kyteMoney(booking.totalCost, booking.currency, fallbackCurrency),
    raw: booking,
  };
}

function mapKyteOrderStatusToAidm(status?: string, ticketStatus?: string): OrderStatus {
  if (status === 'cancelled' || status === 'expired' || ticketStatus === 'cancelled') {
    return 'cancelled';
  }
  if (ticketStatus === 'ticketed' || ticketStatus === 'ticketedNoItinerary') {
    return 'ticketed';
  }
  if (ticketStatus === 'partiallyTicketed') return 'partially_ticketed';
  if (status === 'valid') return 'confirmed';
  return 'pending';
}

export function mapKyteBookingToAidmOrder(
  booking: KyteCompleteBooking | undefined,
  fallbackOrderId: string,
  fallbackCurrency: string,
): Order {
  const now = new Date().toISOString();
  if (!booking) {
    return {
      orderId: fallbackOrderId,
      owner: '',
      orderItems: [],
      passengers: [],
      payments: [],
      status: 'cancelled',
      ticketDocuments: [],
      createdAt: now,
      updatedAt: now,
      source: 'kyte',
    };
  }
  const status = mapKyteOrderStatusToAidm(booking.status, booking.ticketStatus);
  const price = kyteMoney(booking.totalCost, booking.currency, fallbackCurrency);

  const services: Service[] = [];
  for (const sol of Object.values(booking.itinerary?.flightSolutions ?? {})) {
    for (const seg of sol.segments) {
      services.push({
        serviceId: seg.id,
        type: 'flight',
        flight: {
          marketingCarrier: seg.marketingCarrier.code,
          flightNumber: seg.flightNumber,
          ...(seg.operatingCarrier?.code ? { operatingCarrier: seg.operatingCarrier.code } : {}),
          origin: seg.departure.airport.code,
          destination: seg.arrival.airport.code,
          departureDateTime: `${seg.departure.date}T${seg.departure.time}`,
          arrivalDateTime: `${seg.arrival.date}T${seg.arrival.time}`,
          durationMinutes: seg.duration,
        },
      });
    }
  }

  const orderItems: OrderItem[] = [
    {
      orderItemId: `${booking.id}-item-1`,
      offerItemRef: `${booking.id}-offer-1`,
      services,
      status: status === 'ticketed' ? 'ticketed' : status === 'cancelled' ? 'cancelled' : 'confirmed',
      price: { amount: price.amount, currencyCode: price.currency },
    },
  ];

  const passengers: OrderPassenger[] = (booking.passengers ?? []).map((pax, idx) => ({
    passengerId: pax.id ?? String(idx + 1),
    passengerType: pax.type === 'child' ? 'CHD' : pax.type === 'infant' ? 'INF' : 'ADT',
    givenName: pax.firstName ?? '',
    surname: pax.lastName ?? '',
    ...(pax.dateOfBirth ? { dateOfBirth: pax.dateOfBirth } : {}),
  }));

  const ticketDocuments: TicketDocument[] = (booking.ticketDetails ?? []).map((t) => ({
    ticketNumber: t.number,
    documentType: t.type === 'EMD' ? 'EMD_A' : 'ET',
    passengerRef: t.passengerId,
    couponNumbers: [],
    issueDate: '',
  }));

  return {
    orderId: booking.id,
    owner: booking.ticketingCarrier?.code ?? '',
    orderItems,
    passengers,
    payments: [],
    status,
    ticketDocuments,
    createdAt: now,
    updatedAt: now,
    source: 'kyte',
  };
}
