/**
 * PKFARE Flight Buyer API mappers — pure functions translating between
 * OTAIP Connect types and OpenAPI 3.0.1 wire payloads.
 *
 * Uses decimal.js for all monetary formatting and arithmetic.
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
  PassengerDetail,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type { PkfareConfig } from './config.js';
import type {
  PkfareOrderDetailV14Data,
  PkfareOrderJourneySegment,
  PkfarePreciseBookingV8Data,
  PkfarePreciseBookingV8Request,
  PkfarePrecisePricingV12Data,
  PkfarePrecisePricingV12Request,
  PkfareSearchAirLeg,
  PkfareShoppingFlight,
  PkfareShoppingSegment,
  PkfareShoppingV10Data,
  PkfareShoppingV10Request,
  PkfareSolution,
} from './types.js';

const CABIN_TO_WIRE: Record<CabinClass, NonNullable<PkfareSearchAirLeg['cabinClass']>> = {
  economy: 'Economy',
  premium_economy: 'PremiumEconomy',
  business: 'Business',
  first: 'First',
};

function toDecimalString(value: number | string | undefined): string {
  if (value === undefined || value === null || value === '') return '0.00';
  return new Decimal(value).toFixed(2);
}

function mapCabinFromWire(raw?: string): CabinClass {
  const value = (raw ?? '').toLowerCase();
  if (value.includes('first')) return 'first';
  if (value.includes('business')) return 'business';
  if (value.includes('premium')) return 'premium_economy';
  return 'economy';
}

function combineDateTime(date?: string, time?: string): string {
  if (!date) return '';
  if (!time) return date;
  return `${date}T${time}:00`;
}

function mapShoppingSegment(seg: PkfareShoppingSegment): FlightSegment {
  return {
    origin: seg.departure,
    destination: seg.arrival,
    marketingCarrier: seg.airline,
    ...(seg.opFltAirline ? { operatingCarrier: seg.opFltAirline } : {}),
    flightNumber: seg.flightNum,
    departure: combineDateTime(seg.strDepartureDate, seg.strDepartureTime),
    arrival: combineDateTime(seg.strArrivalDate, seg.strArrivalTime),
    ...(seg.flightTime !== undefined ? { duration: `PT${seg.flightTime}M` } : {}),
    cabinClass: seg.cabinClass ?? 'Economy',
    bookingClass: seg.bookingCode ?? '',
    ...(seg.fareBasis ? { fareBasisCode: seg.fareBasis } : {}),
    ...(seg.equipment ? { equipment: seg.equipment } : {}),
    stops: seg.stopover ? 1 : 0,
  };
}

function mapOrderJourneySegment(seg: PkfareOrderJourneySegment): FlightSegment {
  return {
    origin: seg.departure ?? '',
    destination: seg.arrival ?? '',
    marketingCarrier: seg.airline ?? '',
    ...(seg.opFltAirline ? { operatingCarrier: seg.opFltAirline } : {}),
    flightNumber: seg.flightNum ?? '',
    departure: combineDateTime(seg.departureDate, seg.departureTime),
    arrival: combineDateTime(seg.arrivalDate, seg.arrivalTime),
    cabinClass: seg.cabinClass ?? 'Economy',
    bookingClass: seg.bookingCode ?? '',
    ...(seg.equipment ? { equipment: seg.equipment } : {}),
    stops: 0,
  };
}

function buildFaresFromSolution(
  solution: PkfareSolution,
  passengers: PassengerCount,
  fallbackCurrency: string,
): { fares: FareBreakdown[]; total: Decimal; currency: string } {
  const currency = solution.currency ?? fallbackCurrency;
  const fares: FareBreakdown[] = [];
  let total = new Decimal(0);

  const pushPtc = (
    type: 'adult' | 'child' | 'infant',
    count: number,
    fareVal: number | undefined,
    taxVal: number | undefined,
  ): void => {
    if (count <= 0) return;
    const base = new Decimal(fareVal ?? 0);
    const tax = new Decimal(taxVal ?? 0);
    const perPaxTotal = base.plus(tax);
    total = total.plus(perPaxTotal.times(count));
    fares.push({
      passengerType: type,
      baseFare: { amount: base.toFixed(2), currency },
      taxes: { amount: tax.toFixed(2), currency },
      total: { amount: perPaxTotal.toFixed(2), currency },
      count,
    });
  };

  pushPtc('adult', passengers.adults, solution.adtFare, solution.adtTax);
  pushPtc('child', passengers.children ?? 0, solution.chdFare, solution.chdTax);
  pushPtc('infant', passengers.infants ?? 0, solution.infFare, solution.infTax);

  return { fares, total, currency };
}

export function buildPkfareSearchRequest(input: SearchFlightsInput): PkfareShoppingV10Request {
  const cabinClass = input.cabinClass ? CABIN_TO_WIRE[input.cabinClass] : '';
  const airline = input.preferredAirlines?.[0] ?? '';

  const legs: PkfareSearchAirLeg[] = [
    {
      origin: input.origin,
      destination: input.destination,
      departureDate: input.departureDate,
      cabinClass,
      ...(airline ? { airline } : {}),
    },
  ];
  if (input.returnDate) {
    legs.push({
      origin: input.destination,
      destination: input.origin,
      departureDate: input.returnDate,
      cabinClass,
      ...(airline ? { airline } : {}),
    });
  }

  return {
    search: {
      adults: input.passengers.adults,
      children: input.passengers.children ?? 0,
      infants: input.passengers.infants ?? 0,
      nonstop: input.directOnly ? 1 : 0,
      airline,
      searchAirLegs: legs,
    },
  };
}

export function buildPkfarePricingRequest(
  solutionId: string,
  passengers: PassengerCount,
): PkfarePrecisePricingV12Request {
  // TODO: DOMAIN_QUESTION: [AGGREGATOR] PKFARE PrecisePricing V12 accepts segment-level `journeys` alongside `solutionId`; confirm whether live pricing requires full journey arrays or accepts solutionId-only lookup.
  return {
    pricing: {
      solutionId,
      journeys: {},
      adults: passengers.adults,
      children: passengers.children ?? 0,
      infants: passengers.infants ?? 0,
    },
  };
}

export function buildPkfareBookingRequest(
  input: CreateBookingInput,
  config: PkfareConfig,
): PkfarePreciseBookingV8Request {
  const mobile = input.contact.phone.replace(/[^\d]/g, '') || input.contact.phone;
  const firstPax = input.passengers[0];
  const contactName = firstPax ? `${firstPax.firstName}${firstPax.lastName}` : 'Traveler';

  return {
    booking: {
      solution: { solutionId: input.offerId },
      contact: {
        name: contactName,
        email: input.contact.email,
        telCode: config.defaultTelCode,
        mobile,
      },
      passengers: input.passengers.map((pax, idx) => ({
        passengerIndex: idx + 1,
        birthday: pax.dateOfBirth,
        firstName: pax.firstName,
        lastName: pax.lastName,
        nationality: pax.nationality ?? 'US',
        psgType: pax.type === 'child' ? 'CHD' : pax.type === 'infant' ? 'INF' : 'ADT',
        sex: pax.gender,
        ...(pax.passportNumber
          ? {
              cardType: 'P',
              cardNum: pax.passportNumber,
              ...(pax.passportExpiry ? { cardExpiredDate: pax.passportExpiry } : {}),
            }
          : {}),
      })),
    },
  };
}

export function mapPkfareShoppingResponse(
  data: PkfareShoppingV10Data,
  passengers: PassengerCount,
  fallbackCurrency: string,
): FlightOffer[] {
  const flightMap = new Map<string, PkfareShoppingFlight>();
  for (const flight of data.flights ?? []) {
    flightMap.set(flight.flightId, flight);
  }
  const segMap = new Map<string, PkfareShoppingSegment>();
  for (const seg of data.segments ?? []) {
    segMap.set(seg.segmentId, seg);
  }

  const offers: FlightOffer[] = [];
  for (const solution of data.solutions ?? []) {
    const journeyEntries = Object.entries(solution.journeys).filter(
      (entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].length > 0,
    );
    const segments: FlightSegment[][] = [];
    for (const [, flightIds] of journeyEntries) {
      const boundSegs: FlightSegment[] = [];
      for (const flightId of flightIds) {
        const flight = flightMap.get(flightId);
        // Handle PKFARE's published OpenAPI typo `segmengtIds` as well as `segmentIds`.
        const segIds = flight?.segmengtIds ?? flight?.segmentIds ?? [];
        for (const segId of segIds) {
          const seg = segMap.get(segId);
          if (seg) boundSegs.push(mapShoppingSegment(seg));
        }
      }
      if (boundSegs.length > 0) segments.push(boundSegs);
    }
    if (segments.length === 0) continue;

    const { fares, total, currency } = buildFaresFromSolution(
      solution,
      passengers,
      fallbackCurrency,
    );
    const firstSeg = segments[0]?.[0];

    // TODO: DOMAIN_QUESTION: [AGGREGATOR] PKFARE Shopping V10 omits structured Cat 31/33 refund/change flags (separate Penalty V4 endpoint); confirm penalty policy mapping before marking refundable/changeable true.
    offers.push({
      offerId: solution.solutionId,
      supplier: 'pkfare',
      validatingCarrier: solution.platingCarrier ?? firstSeg?.marketingCarrier ?? '',
      segments,
      fares,
      totalPrice: { amount: total.toFixed(2), currency },
      fareType: solution.fareType?.toUpperCase() === 'PRIVATE' ? 'private' : 'published',
      cabinClass: mapCabinFromWire(firstSeg?.cabinClass),
      refundable: false,
      changeable: false,
      raw: solution,
    });
  }

  return offers;
}

export function mapPkfarePricingResponse(
  data: PkfarePrecisePricingV12Data,
  offerId: string,
  passengers: PassengerCount,
  fallbackCurrency: string,
): PricedItinerary {
  const solution = data.solution;
  if (!solution) {
    return {
      offerId,
      supplier: 'pkfare',
      totalPrice: { amount: '0.00', currency: fallbackCurrency },
      fares: [],
      fareRules: { refundable: false, changeable: false },
      priceChanged: false,
      available: false,
      raw: data,
    };
  }
  const { fares, total, currency } = buildFaresFromSolution(
    solution,
    passengers,
    fallbackCurrency,
  );
  return {
    offerId: solution.solutionId,
    supplier: 'pkfare',
    totalPrice: { amount: total.toFixed(2), currency },
    fares,
    fareRules: {
      refundable: false,
      changeable: false,
    },
    priceChanged: false,
    available: true,
    raw: data,
  };
}

/** Map PKFARE Order Status codes from `doc-338185.md`. */
export function mapPkfareOrderStatus(status?: string): BookingStatus {
  const code = (status ?? '').toUpperCase();
  if (code === 'ISSED') return 'ticketed';
  if (code === 'ISS_PRC') return 'confirmed';
  if (
    code === 'CNCL' ||
    code === 'CNCL_TO_BE_REIM' ||
    code === 'CNCL_REIMED' ||
    code === 'VOID' ||
    code === 'VOID_TO_BE_REIM' ||
    code === 'VOID_REIMED' ||
    code === 'CLOSED'
  ) {
    return 'cancelled';
  }
  if (code === 'RSV_FAIL') return 'failed';
  if (code === 'TO_BE_PAID' || code === 'TO_BE_RSV' || code === 'HOLD' || code === 'UNDER_REVIEW') {
    return 'held';
  }
  return 'held';
}

export function mapPkfareBookingResponse(
  data: PkfarePreciseBookingV8Data,
  input: CreateBookingInput,
  fallbackCurrency: string,
): BookingResult {
  const currency = data.solution?.currency ?? fallbackCurrency;
  const total = data.solution
    ? buildFaresFromSolution(
        data.solution,
        {
          adults: input.passengers.filter((p) => p.type === 'adult').length,
          children: input.passengers.filter((p) => p.type === 'child').length,
          infants: input.passengers.filter((p) => p.type === 'infant').length,
        },
        currency,
      ).total.toFixed(2)
    : '0.00';

  return {
    bookingId: data.orderNum,
    supplier: 'pkfare',
    status: 'held',
    ...(data.pnr ? { pnr: data.pnr } : {}),
    segments: [],
    passengers: input.passengers,
    totalPrice: { amount: total, currency },
    raw: data,
  };
}

export function mapPkfareOrderDetail(
  data: PkfareOrderDetailV14Data,
  fallbackBookingId: string,
  fallbackCurrency: string,
): BookingStatusResult {
  const order = data.originOrder;
  const segments = Object.values(order?.journeys ?? {})
    .filter((segs) => segs.length > 0)
    .map((segs) => segs.map(mapOrderJourneySegment));

  const passengers: PassengerDetail[] = (order?.passengers ?? []).map((pax) => ({
    type: pax.psgType === 'CHD' ? 'child' : pax.psgType === 'INF' ? 'infant' : 'adult',
    gender: pax.sex === 'F' ? 'F' : 'M',
    firstName: pax.firstName ?? '',
    lastName: pax.lastName ?? '',
    dateOfBirth: pax.birthday ?? '',
  }));

  const ticketNumbers = (order?.passengers ?? [])
    .map((pax) => pax.ticketNum ?? pax.tktNum)
    .filter((num): num is string => Boolean(num));

  return {
    bookingId: order?.orderNum ?? data.curOrderNum ?? fallbackBookingId,
    supplier: 'pkfare',
    status: mapPkfareOrderStatus(order?.orderStatus),
    ...(order?.pnr ? { pnr: order.pnr } : {}),
    ...(order?.airlinePnr ? { airlinePnr: order.airlinePnr } : {}),
    ...(ticketNumbers.length > 0 ? { ticketNumbers } : {}),
    segments,
    passengers,
    totalPrice: {
      amount: toDecimalString(order?.payAmount),
      currency: order?.currency ?? fallbackCurrency,
    },
    raw: data,
  };
}
