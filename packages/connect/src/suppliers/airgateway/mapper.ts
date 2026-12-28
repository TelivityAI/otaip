/**
 * AirGateway NDC JSON API v1.2 mappers — pure functions translating between
 * OTAIP Connect / AIDM types and Swagger 2.0 wire payloads.
 *
 * Uses decimal.js for all monetary formatting and arithmetic.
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
import type {
  AirGatewayAirShoppingOffer,
  AirGatewayAirShoppingPayload,
  AirGatewayFlight,
  AirGatewayFlightSegment,
  AirGatewayOfferPriceMedia,
  AirGatewayOrderCreateMedia,
  AirGatewayPassenger,
  AirGatewayPassengerTitle,
  AirGatewayPrice,
  AirGatewayPriceDetail,
  AirGatewayPriceDetailBreakdown,
} from './types.js';

const CABIN_TO_PADIS: Record<CabinClass, string> = {
  economy: 'M',
  premium_economy: 'W',
  business: 'C',
  first: 'F',
};

function toDecimalString(value: number | string | undefined): string {
  if (value === undefined || value === null || value === '') return '0.00';
  return new Decimal(value).toFixed(2);
}

function selectPriceDetail(price?: AirGatewayPrice): AirGatewayPriceDetail | undefined {
  return price?.consumer ?? price?.provider;
}

function mapCabinFromWire(raw?: string): CabinClass {
  const value = (raw ?? '').toUpperCase();
  if (value === 'F' || value.includes('FIRST')) return 'first';
  if (value === 'C' || value === 'J' || value.includes('BUSINESS')) return 'business';
  if (value === 'W' || value.includes('PREMIUM')) return 'premium_economy';
  return 'economy';
}

function mapPassengerTypeToWire(type: PassengerDetail['type']): string {
  if (type === 'child') return 'CHD';
  if (type === 'infant') return 'INF';
  return 'ADT';
}

function mapPassengerTypeFromWire(ptc?: string): 'adult' | 'child' | 'infant' {
  const code = (ptc ?? 'ADT').toUpperCase();
  if (code === 'CHD' || code === 'VNN') return 'child';
  if (code === 'INF' || code === 'VNF') return 'infant';
  return 'adult';
}

function mapTitleToWire(detail: PassengerDetail): AirGatewayPassengerTitle {
  const explicit = detail.title?.toUpperCase();
  if (
    explicit === 'MR' ||
    explicit === 'MS' ||
    explicit === 'MRS' ||
    explicit === 'MSTR' ||
    explicit === 'MISS' ||
    explicit === 'DR' ||
    explicit === 'CHD' ||
    explicit === 'INF'
  ) {
    return explicit;
  }
  if (detail.type === 'infant') return 'INF';
  if (detail.type === 'child') return detail.gender === 'M' ? 'MSTR' : 'MISS';
  return detail.gender === 'M' ? 'MR' : 'MS';
}

function combineDateTime(date?: string, time?: string): string {
  if (!date) return '';
  if (!time) return date;
  return `${date}T${time}:00`;
}

function mapSegment(seg: AirGatewayFlightSegment): FlightSegment {
  const dep = seg.originDestination?.departure;
  const arr = seg.originDestination?.arrival;
  const cos = seg.detail?.classOfService;
  const stopsRaw = seg.detail?.stopQuantity;
  const stops = stopsRaw !== undefined && stopsRaw !== '' ? Number.parseInt(stopsRaw, 10) || 0 : 0;
  const stopLocations = seg.detail?.stopLocations
    ?.map((s) => s.airportCode)
    .filter((code): code is string => Boolean(code));

  return {
    origin: dep?.airportCode ?? '',
    destination: arr?.airportCode ?? '',
    marketingCarrier: seg.marketingCarrier.airlineID,
    ...(seg.operatingCarrier?.airlineID
      ? { operatingCarrier: seg.operatingCarrier.airlineID }
      : {}),
    flightNumber: seg.flightNumber ?? seg.marketingCarrier.flightNumber,
    departure: combineDateTime(dep?.date, dep?.time),
    arrival: combineDateTime(arr?.date, arr?.time),
    ...(seg.detail?.duration ? { duration: seg.detail.duration } : {}),
    cabinClass: cos?.fare?.cabin ?? cos?.cabinDesignator ?? 'economy',
    bookingClass: cos?.code ?? '',
    ...(cos?.fare?.basisCode ? { fareBasisCode: cos.fare.basisCode } : {}),
    ...(seg.equipment?.aircraftCode ? { equipment: seg.equipment.aircraftCode } : {}),
    stops,
    ...(stopLocations && stopLocations.length > 0 ? { stopLocations } : {}),
  };
}

function mapFlightsToSegments(flights?: AirGatewayFlight[]): FlightSegment[][] {
  if (!flights) return [];
  return flights.map((flight) => flight.segments.map(mapSegment));
}

function extractBaggageSummary(flights?: AirGatewayFlight[]): string | undefined {
  const checked = flights?.[0]?.baggageAllowance?.checked?.[0]?.options?.[0];
  if (!checked) return undefined;
  if (checked.description) return checked.description;
  if (checked.quantity !== undefined) return `${checked.quantity}PC`;
  if (checked.weight !== undefined) return `${checked.weight}${checked.unit ?? 'KG'}`;
  return undefined;
}

function mapBreakdown(
  item: AirGatewayPriceDetailBreakdown,
  currency: string,
): FareBreakdown {
  const base = toDecimalString(item.base);
  const tax = toDecimalString(item.tax?.total);
  const feeTotal =
    item.fee?.total !== undefined || item.surcharge !== undefined
      ? new Decimal(item.fee?.total ?? 0).plus(item.surcharge ?? 0).toFixed(2)
      : undefined;
  const total = toDecimalString(item.total);
  const refs = item.passengerRefs?.trim().split(/\s+/).filter(Boolean);

  return {
    passengerType: mapPassengerTypeFromWire(item.passengerType),
    baseFare: { amount: base, currency },
    taxes: { amount: tax, currency },
    ...(feeTotal !== undefined && new Decimal(feeTotal).gt(0)
      ? { fees: { amount: feeTotal, currency } }
      : {}),
    total: { amount: total, currency },
    count: refs && refs.length > 0 ? refs.length : 1,
  };
}

function mapFares(price: AirGatewayPrice | undefined, fallbackCurrency: string): FareBreakdown[] {
  const detail = selectPriceDetail(price);
  if (!detail) return [];
  const currency = detail.currency ?? fallbackCurrency;
  if (detail.breakdown && detail.breakdown.length > 0) {
    return detail.breakdown
      .filter((item) => !item.type)
      .map((item) => mapBreakdown(item, currency));
  }
  return [
    {
      passengerType: 'adult',
      baseFare: { amount: toDecimalString(detail.base), currency },
      taxes: { amount: toDecimalString(detail.tax?.total), currency },
      total: { amount: toDecimalString(detail.total), currency },
      count: 1,
    },
  ];
}

function mapTotalPrice(
  price: AirGatewayPrice | undefined,
  fallbackCurrency: string,
): MoneyAmount {
  const detail = selectPriceDetail(price);
  return {
    amount: toDecimalString(detail?.total),
    currency: detail?.currency ?? fallbackCurrency,
  };
}

function mapPassengersFromWire(passengers?: AirGatewayPassenger[]): PassengerDetail[] {
  if (!passengers) return [];
  return passengers.map((pax) => ({
    type: mapPassengerTypeFromWire(pax.passengerType),
    gender: pax.data?.gender === 'Female' ? 'F' : 'M',
    ...(pax.data?.title ? { title: pax.data.title } : {}),
    firstName: pax.data?.name ?? '',
    lastName: pax.data?.surname ?? '',
    dateOfBirth: pax.data?.birthdate ?? '',
  }));
}

export function buildAirShoppingRequest(input: SearchFlightsInput): AirGatewayAirShoppingPayload {
  const originDestinations: AirGatewayAirShoppingPayload['originDestinations'] = [
    {
      departure: { airportCode: input.origin, date: input.departureDate },
      arrival: { airportCode: input.destination },
    },
  ];

  if (input.returnDate) {
    originDestinations.push({
      departure: { airportCode: input.destination, date: input.returnDate },
      arrival: { airportCode: input.origin },
    });
  }

  const travelers: NonNullable<AirGatewayAirShoppingPayload['travelers']> = {
    ADT: input.passengers.adults,
    ...(input.passengers.children ? { CHD: input.passengers.children } : {}),
    ...(input.passengers.infants ? { INF: input.passengers.infants } : {}),
  };

  const preferences: NonNullable<AirGatewayAirShoppingPayload['preferences']> = {};
  if (input.cabinClass) {
    preferences.cabin = [CABIN_TO_PADIS[input.cabinClass]];
  }
  if (input.directOnly) {
    preferences.nonStop = true;
    preferences.maxStops = [0];
  }

  return {
    originDestinations,
    travelers,
    ...(Object.keys(preferences).length > 0 ? { preferences } : {}),
  };
}

export function buildAirGatewayPassengers(input: CreateBookingInput): AirGatewayPassenger[] {
  return input.passengers.map((pax, idx) => ({
    travelerReference: `T${idx + 1}`,
    passengerType: mapPassengerTypeToWire(pax.type),
    data: {
      name: pax.firstName,
      surname: pax.lastName,
      title: mapTitleToWire(pax),
      gender: pax.gender === 'F' ? 'Female' : 'Male',
      ...(pax.dateOfBirth ? { birthdate: pax.dateOfBirth } : {}),
      email: input.contact.email,
      phone: input.contact.phone,
    },
    ...(pax.passportNumber
      ? {
          documents: [
            {
              documentID: pax.passportNumber,
              documentType: 'PP',
              ...(pax.passportExpiry ? { expirationDate: pax.passportExpiry } : {}),
              ...(pax.passportCountry ? { issuingCountryCode: pax.passportCountry } : {}),
              ...(pax.nationality ? { citizenshipCountryCode: pax.nationality } : {}),
            },
          ],
        }
      : {}),
  }));
}

export function buildAirGatewayPassengerCounts(passengers: PassengerCount): AirGatewayPassenger[] {
  const list: AirGatewayPassenger[] = [];
  for (let i = 0; i < passengers.adults; i++) {
    list.push({ passengerType: 'ADT', travelerReference: `ADT${i + 1}` });
  }
  for (let i = 0; i < (passengers.children ?? 0); i++) {
    list.push({ passengerType: 'CHD', travelerReference: `CHD${i + 1}` });
  }
  for (let i = 0; i < (passengers.infants ?? 0); i++) {
    list.push({ passengerType: 'INF', travelerReference: `INF${i + 1}` });
  }
  return list;
}

export function mapAirShoppingOffer(
  offer: AirGatewayAirShoppingOffer,
  fallbackCurrency: string,
): FlightOffer | null {
  if (!offer.offerID || !offer.flights || offer.flights.length === 0) {
    return null;
  }
  const firstCos = offer.flights[0]?.segments[0]?.detail?.classOfService;
  const baggageAllowance = extractBaggageSummary(offer.flights);

  // TODO: DOMAIN_QUESTION: [NDC] AirGateway AirShoppingOffer exposes free-text `disclosures` rather than structured Cat 31/33 refund/change booleans; confirm carrier-specific disclosure rules before setting refundable/changeable true.
  return {
    offerId: offer.offerID,
    supplier: 'airgateway',
    validatingCarrier: offer.owner ?? offer.provider ?? '',
    segments: mapFlightsToSegments(offer.flights),
    fares: mapFares(offer.price, fallbackCurrency),
    totalPrice: mapTotalPrice(offer.price, fallbackCurrency),
    fareType: 'published',
    cabinClass: mapCabinFromWire(firstCos?.fare?.cabin ?? firstCos?.cabinDesignator),
    refundable: false,
    changeable: false,
    ...(baggageAllowance ? { baggageAllowance } : {}),
    ...(offer.offerExpiration ? { expiresAt: offer.offerExpiration } : {}),
    raw: offer,
  };
}

export function mapOfferPriceResponse(
  response: AirGatewayOfferPriceMedia,
  fallbackCurrency: string,
): PricedItinerary {
  // TODO: DOMAIN_QUESTION: [NDC] AirGateway OfferPrice returns free-text `disclosures` and does not expose structured Cat 31/33 penalty amounts on OfferPriceMedia; confirm whether fare rule lookup is required per carrier.
  return {
    offerId: response.offerID ?? response.shoppingResponseID ?? '',
    supplier: 'airgateway',
    totalPrice: mapTotalPrice(response.price, fallbackCurrency),
    fares: mapFares(response.price, fallbackCurrency),
    fareRules: {
      refundable: false,
      changeable: false,
    },
    priceChanged: false,
    available: !response.code,
    raw: response,
  };
}

export function mapAirGatewayStatus(status?: string): BookingStatus {
  const normalized = (status ?? '').toLowerCase();
  if (normalized === 'ticketed') return 'ticketed';
  if (normalized === 'cancelled' || normalized === 'canceled' || normalized === 'expired') {
    return 'cancelled';
  }
  if (normalized === 'pending' || normalized === 'started') return 'held';
  if (normalized === 'completed' || normalized === 'confirmed') return 'confirmed';
  if (normalized === 'failed' || normalized === 'error') return 'failed';
  return 'held';
}

export function mapOrderToBookingResult(
  order: AirGatewayOrderCreateMedia,
  fallbackCurrency: string,
  fallbackPassengers: PassengerDetail[] = [],
): BookingResult {
  const passengers = mapPassengersFromWire(order.passengers);
  const pnr = order.pnr ?? order.bookingReference?.id;

  return {
    bookingId: order.id ?? order.orderID ?? '',
    supplier: 'airgateway',
    status: mapAirGatewayStatus(order.status),
    ...(order.paymentTimeLimit ? { paymentDeadline: order.paymentTimeLimit } : {}),
    ...(pnr ? { pnr } : {}),
    segments: mapFlightsToSegments(order.flights),
    passengers: passengers.length > 0 ? passengers : fallbackPassengers,
    totalPrice: mapTotalPrice(order.price, fallbackCurrency),
    raw: order,
  };
}

export function mapOrderToBookingStatus(
  order: AirGatewayOrderCreateMedia,
  fallbackCurrency: string,
): BookingStatusResult {
  const tickets = order.tickets
    ?.map((t) => t.ticketNumber)
    .filter((n): n is string => Boolean(n));
  const pnr = order.pnr ?? order.bookingReference?.id;

  return {
    bookingId: order.id ?? order.orderID ?? '',
    supplier: 'airgateway',
    status: mapAirGatewayStatus(order.status),
    ...(pnr ? { pnr } : {}),
    ...(order.bookingReference?.id ? { airlinePnr: order.bookingReference.id } : {}),
    ...(tickets && tickets.length > 0 ? { ticketNumbers: tickets } : {}),
    segments: mapFlightsToSegments(order.flights),
    passengers: mapPassengersFromWire(order.passengers),
    totalPrice: mapTotalPrice(order.price, fallbackCurrency),
    raw: order,
  };
}

function mapAirGatewayOrderStatusToAidm(status?: string): OrderStatus {
  const normalized = (status ?? '').toLowerCase();
  if (normalized === 'ticketed') return 'ticketed';
  if (normalized === 'cancelled' || normalized === 'canceled' || normalized === 'expired') {
    return 'cancelled';
  }
  if (normalized === 'completed') return 'completed';
  if (normalized === 'confirmed') return 'confirmed';
  return 'pending';
}

export function mapOrderToAidmOrder(
  order: AirGatewayOrderCreateMedia,
  fallbackCurrency: string,
): Order {
  const detail = selectPriceDetail(order.price);
  const currency = detail?.currency ?? fallbackCurrency;
  const orderId = order.id ?? order.orderID ?? '';
  const status = mapAirGatewayOrderStatusToAidm(order.status);

  const services: Service[] = [];
  for (const flight of order.flights ?? []) {
    for (const seg of flight.segments) {
      services.push({
        serviceId: seg.segmentID ?? `${seg.marketingCarrier.airlineID}${seg.flightNumber ?? seg.marketingCarrier.flightNumber}`,
        type: 'flight',
        flight: {
          marketingCarrier: seg.marketingCarrier.airlineID,
          flightNumber: seg.flightNumber ?? seg.marketingCarrier.flightNumber,
          ...(seg.operatingCarrier?.airlineID
            ? { operatingCarrier: seg.operatingCarrier.airlineID }
            : {}),
          origin: seg.originDestination?.departure?.airportCode ?? '',
          destination: seg.originDestination?.arrival?.airportCode ?? '',
          departureDateTime: combineDateTime(
            seg.originDestination?.departure?.date,
            seg.originDestination?.departure?.time,
          ),
          arrivalDateTime: combineDateTime(
            seg.originDestination?.arrival?.date,
            seg.originDestination?.arrival?.time,
          ),
          durationMinutes: 0,
          cabinClass: mapCabinFromWire(
            seg.detail?.classOfService?.fare?.cabin ?? seg.detail?.classOfService?.cabinDesignator,
          ),
          ...(seg.detail?.classOfService?.code
            ? { bookingClass: seg.detail.classOfService.code }
            : {}),
          ...(seg.detail?.classOfService?.fare?.basisCode
            ? { fareBasis: seg.detail.classOfService.fare.basisCode }
            : {}),
        },
      });
    }
  }

  const orderItems: OrderItem[] = [
    {
      orderItemId: `${orderId}-item-1`,
      offerItemRef: detail?.breakdown?.[0]?.offerItemID ?? `${orderId}-offer-item-1`,
      services,
      status: status === 'ticketed' ? 'ticketed' : status === 'cancelled' ? 'cancelled' : 'confirmed',
      price: { amount: toDecimalString(detail?.total), currencyCode: currency },
    },
  ];

  const passengers: OrderPassenger[] = (order.passengers ?? []).map((pax, idx) => ({
    passengerId: pax.travelerReference ?? `PAX-${idx + 1}`,
    passengerType:
      pax.passengerType === 'CHD' ? 'CHD' : pax.passengerType === 'INF' ? 'INF' : 'ADT',
    givenName: pax.data?.name ?? '',
    surname: pax.data?.surname ?? '',
    ...(pax.data?.title ? { title: pax.data.title } : {}),
    ...(pax.data?.birthdate ? { dateOfBirth: pax.data.birthdate } : {}),
    ...(pax.data?.email ? { email: pax.data.email } : {}),
    ...(pax.data?.phone ? { phone: pax.data.phone } : {}),
  }));

  const ticketDocuments: TicketDocument[] = (order.tickets ?? [])
    .filter((t): t is AirGatewayTicketInfoWithNumber => Boolean(t.ticketNumber))
    .map((t) => ({
      ticketNumber: t.ticketNumber,
      documentType: t.typeCode === 'J' || t.typeCode === 'EMD' ? 'EMD_A' : 'ET',
      passengerRef: t.passengerRef ?? 'PAX-1',
      couponNumbers: (t.coupons ?? [])
        .map((c) => Number.parseInt(c.couponNumber ?? '0', 10))
        .filter((n) => n > 0),
      issueDate: t.dateOfIssue ?? '',
    }));

  const now = order.updatedAt ?? order.createdAt ?? new Date().toISOString();
  return {
    orderId,
    owner: order.owner ?? '',
    orderItems,
    passengers,
    payments: [],
    status,
    ticketDocuments,
    createdAt: order.createdAt ?? now,
    updatedAt: now,
    source: 'airgateway',
  };
}

interface AirGatewayTicketInfoWithNumber {
  ticketNumber: string;
  typeCode?: string;
  passengerRef?: string;
  coupons?: Array<{ couponNumber?: string }>;
  dateOfIssue?: string;
}
