/**
 * Mystifly OnePoint REST API v1 mappers — pure functions translating between
 * OTAIP Connect types and OAS 3.0.1 / WSDL wire payloads.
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
  MoneyAmount,
  PassengerDetail,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type { MystiflyConfig } from './config.js';
import type {
  MystiflyAirBookRQ,
  MystiflyAirBookRS,
  MystiflyAirLowFareSearchRQ,
  MystiflyAirRevalidateRS,
  MystiflyAirTripDetailsRS,
  MystiflyCabinType,
  MystiflyFare,
  MystiflyFlightSegment,
  MystiflyPassengerTitle,
  MystiflyPassengerType,
  MystiflyPricedItinerary,
  MystiflyReservationItem,
} from './types.js';

const CABIN_TO_WIRE: Record<CabinClass, MystiflyCabinType> = {
  economy: 'Y',
  premium_economy: 'S',
  business: 'C',
  first: 'F',
};

function toDecimalString(value: string | number | undefined): string {
  if (value === undefined || value === null || value === '') return '0.00';
  return new Decimal(value).toFixed(2);
}

function fareToMoney(fare: MystiflyFare | undefined, fallbackCurrency: string): MoneyAmount {
  return {
    amount: toDecimalString(fare?.Amount),
    currency: fare?.CurrencyCode ?? fallbackCurrency,
  };
}

function mapCabinFromWire(raw?: string): CabinClass {
  const value = (raw ?? '').toUpperCase();
  if (value === 'F' || value.includes('FIRST')) return 'first';
  if (value === 'C' || value === 'J' || value.includes('BUSINESS')) return 'business';
  if (value === 'S' || value === 'P' || value === 'W' || value.includes('PREMIUM')) {
    return 'premium_economy';
  }
  return 'economy';
}

function mapPassengerTypeToWire(type: PassengerDetail['type']): MystiflyPassengerType {
  if (type === 'child') return 'CHD';
  if (type === 'infant') return 'INF';
  return 'ADT';
}

function mapPassengerTypeFromWire(ptc?: string): 'adult' | 'child' | 'infant' {
  if (ptc === 'CHD') return 'child';
  if (ptc === 'INF') return 'infant';
  return 'adult';
}

function mapTitleToWire(detail: PassengerDetail): MystiflyPassengerTitle {
  const explicit = detail.title?.toUpperCase();
  if (
    explicit === 'MR' ||
    explicit === 'MS' ||
    explicit === 'MRS' ||
    explicit === 'MSTR' ||
    explicit === 'MISS' ||
    explicit === 'INF' ||
    explicit === 'SIR' ||
    explicit === 'LORD' ||
    explicit === 'LADY'
  ) {
    return explicit;
  }
  if (detail.type === 'infant') return 'INF';
  if (detail.type === 'child') return detail.gender === 'M' ? 'MSTR' : 'MISS';
  return detail.gender === 'M' ? 'MR' : 'MS';
}

function mapFareType(raw?: string): FlightOffer['fareType'] {
  if (raw === 'Private') return 'private';
  return 'published';
}

function mapIsRefundable(raw?: string): boolean {
  return raw === 'Yes';
}

function mapFlightSegment(seg: MystiflyFlightSegment): FlightSegment {
  const fareBasisEntry = seg.FareBasisCodes?.[0];
  const fareBasisCode =
    typeof fareBasisEntry === 'string' ? fareBasisEntry : fareBasisEntry?.Value;
  const stopLocations = seg.StopQuantityInfo?.LocationCode
    ? [seg.StopQuantityInfo.LocationCode]
    : undefined;

  return {
    origin: seg.DepartureAirportLocationCode ?? '',
    destination: seg.ArrivalAirportLocationCode ?? '',
    marketingCarrier: seg.MarketingAirlineCode ?? '',
    ...(seg.OperatingAirline?.Code ? { operatingCarrier: seg.OperatingAirline.Code } : {}),
    flightNumber: seg.FlightNumber ?? '',
    departure: seg.DepartureDateTime ?? '',
    arrival: seg.ArrivalDateTime ?? '',
    ...(seg.JourneyDuration !== undefined ? { duration: `PT${seg.JourneyDuration}M` } : {}),
    cabinClass: seg.CabinClassText ?? seg.CabinClassCode ?? 'economy',
    bookingClass: seg.ResBookDesigCode ?? '',
    ...(fareBasisCode ? { fareBasisCode } : {}),
    ...(seg.OperatingAirline?.Equipment ? { equipment: seg.OperatingAirline.Equipment } : {}),
    stops: seg.StopQuantity ?? 0,
    ...(stopLocations ? { stopLocations } : {}),
  };
}

function mapReservationItem(item: MystiflyReservationItem): FlightSegment {
  return {
    origin: item.DepartureAirportLocationCode ?? '',
    destination: item.ArrivalAirportLocationCode ?? '',
    marketingCarrier: item.MarketingAirlineCode ?? '',
    ...(item.OperatingAirlineCode ? { operatingCarrier: item.OperatingAirlineCode } : {}),
    flightNumber: item.FlightNumber ?? '',
    departure: item.DepartureDateTime ?? '',
    arrival: item.ArrivalDateTime ?? '',
    ...(item.JourneyDuration ? { duration: item.JourneyDuration } : {}),
    cabinClass: item.CabinClassText ?? 'economy',
    bookingClass: item.ResBookDesigCode ?? '',
    ...(item.AirEquipmentType ? { equipment: item.AirEquipmentType } : {}),
    stops: item.StopQuantity ?? 0,
  };
}

function mapFareBreakdowns(
  itin: MystiflyPricedItinerary,
  fallbackCurrency: string,
): FareBreakdown[] {
  const pricing = itin.AirItineraryPricingInfo;
  const breakdowns = pricing?.PTC_FareBreakdowns ?? [];
  if (breakdowns.length > 0) {
    return breakdowns.map((bd) => {
      const pf = bd.PassengerFare;
      const currency =
        pf?.TotalFare?.CurrencyCode ??
        pf?.BaseFare?.CurrencyCode ??
        pricing?.ItinTotalFare?.TotalFare?.CurrencyCode ??
        fallbackCurrency;
      const taxSum = (pf?.Taxes ?? []).reduce(
        (acc, t) => acc.plus(t.Amount ?? 0),
        new Decimal(0),
      );
      return {
        passengerType: mapPassengerTypeFromWire(bd.PassengerTypeQuantity?.Code),
        baseFare: fareToMoney(pf?.BaseFare, currency),
        taxes: { amount: taxSum.toFixed(2), currency },
        ...(pf?.ServiceTax?.Amount
          ? { fees: fareToMoney(pf.ServiceTax, currency) }
          : {}),
        total: fareToMoney(pf?.TotalFare, currency),
        count: bd.PassengerTypeQuantity?.Quantity ?? 1,
      };
    });
  }

  const total = pricing?.ItinTotalFare;
  if (!total) return [];
  const currency = total.TotalFare?.CurrencyCode ?? fallbackCurrency;
  return [
    {
      passengerType: 'adult',
      baseFare: fareToMoney(total.BaseFare, currency),
      taxes: fareToMoney(total.TotalTax, currency),
      total: fareToMoney(total.TotalFare, currency),
      count: 1,
    },
  ];
}

export function buildMystiflySearchRequest(
  input: SearchFlightsInput,
  config: MystiflyConfig,
): MystiflyAirLowFareSearchRQ {
  const ods: MystiflyAirLowFareSearchRQ['OriginDestinationInformations'] = [
    {
      DepartureDateTime: `${input.departureDate}T00:00:00`,
      OriginLocationCode: input.origin,
      DestinationLocationCode: input.destination,
    },
  ];
  if (input.returnDate) {
    ods.push({
      DepartureDateTime: `${input.returnDate}T00:00:00`,
      OriginLocationCode: input.destination,
      DestinationLocationCode: input.origin,
    });
  }

  const pax: MystiflyAirLowFareSearchRQ['PassengerTypeQuantities'] = [
    { Code: 'ADT', Quantity: input.passengers.adults },
  ];
  if (input.passengers.children) {
    pax.push({ Code: 'CHD', Quantity: input.passengers.children });
  }
  if (input.passengers.infants) {
    pax.push({ Code: 'INF', Quantity: input.passengers.infants });
  }

  const preferences: NonNullable<MystiflyAirLowFareSearchRQ['TravelPreferences']> = {
    AirTripType: input.returnDate ? 'Return' : 'OneWay',
  };
  if (input.cabinClass) {
    preferences.CabinPreference = CABIN_TO_WIRE[input.cabinClass];
  }
  if (input.directOnly) {
    preferences.MaxStopsQuantity = 'Direct';
  }
  if (input.preferredAirlines && input.preferredAirlines.length > 0) {
    preferences.VendorPreferenceCodes = input.preferredAirlines;
  }

  return {
    OriginDestinationInformations: ods,
    PassengerTypeQuantities: pax,
    TravelPreferences: preferences,
    PricingSourceType: 'All',
    RequestOptions: 'Fifty',
    Target: config.target,
  };
}

export function buildMystiflyBookRequest(
  input: CreateBookingInput,
  config: MystiflyConfig,
): MystiflyAirBookRQ {
  const phoneDigits = input.contact.phone.replace(/[^\d]/g, '');
  return {
    FareSourceCode: input.offerId,
    Target: config.target,
    ...(input.idempotencyKey ? { ClientReferenceNo: input.idempotencyKey } : {}),
    TravelerInfo: {
      AirTravelers: input.passengers.map((pax) => ({
        PassengerType: mapPassengerTypeToWire(pax.type),
        Gender: pax.gender,
        PassengerName: {
          PassengerTitle: mapTitleToWire(pax),
          PassengerFirstName: pax.firstName,
          PassengerLastName: pax.lastName,
        },
        ...(pax.dateOfBirth ? { DateOfBirth: `${pax.dateOfBirth}T00:00:00` } : {}),
        ...(pax.nationality ? { PassengerNationality: pax.nationality } : {}),
        ...(pax.passportNumber
          ? {
              Passport: {
                PassportNumber: pax.passportNumber,
                ...(pax.passportExpiry ? { ExpiryDate: `${pax.passportExpiry}T00:00:00` } : {}),
                ...(pax.passportCountry ? { Country: pax.passportCountry } : {}),
              },
            }
          : {}),
      })),
      CountryCode: config.defaultCountryCode,
      AreaCode: config.defaultAreaCode,
      PhoneNumber: phoneDigits || input.contact.phone,
      Email: input.contact.email,
    },
  };
}

export function mapMystiflyItineraryToOffer(
  itin: MystiflyPricedItinerary,
  fallbackCurrency: string,
): FlightOffer | null {
  const pricing = itin.AirItineraryPricingInfo;
  const offerId = pricing?.FareSourceCode;
  const options = itin.OriginDestinationOptions ?? [];
  if (!offerId || options.length === 0) return null;

  const firstSeg = options[0]?.FlightSegments?.[0];
  const baggageInfo = pricing?.PTC_FareBreakdowns?.[0]?.BaggageInfo;
  const baggageAllowance = Array.isArray(baggageInfo)
    ? baggageInfo[0]
    : baggageInfo?.Baggage?.[0];

  // TODO: DOMAIN_QUESTION: [AGGREGATOR] Mystifly `PenaltiesInfo` varies by source/GDS; confirm whether changeability can be inferred from PenaltyType='Exchange' or requires /api/v1/StructuredFareRule.
  return {
    offerId,
    supplier: 'mystifly',
    validatingCarrier: itin.ValidatingAirlineCode ?? firstSeg?.MarketingAirlineCode ?? '',
    segments: options.map((od) => (od.FlightSegments ?? []).map(mapFlightSegment)),
    fares: mapFareBreakdowns(itin, fallbackCurrency),
    totalPrice: fareToMoney(pricing?.ItinTotalFare?.TotalFare, fallbackCurrency),
    fareType: mapFareType(pricing?.FareType),
    cabinClass: mapCabinFromWire(firstSeg?.CabinClassCode ?? firstSeg?.CabinClassText),
    refundable: mapIsRefundable(pricing?.IsRefundable),
    changeable: false,
    ...(baggageAllowance ? { baggageAllowance } : {}),
    raw: itin,
  };
}

export function mapMystiflyRevalidateResponse(
  res: MystiflyAirRevalidateRS,
  offerId: string,
  fallbackCurrency: string,
): PricedItinerary {
  const itin = res.PricedItineraries?.[0];
  const pricing = itin?.AirItineraryPricingInfo;
  const total = pricing?.ItinTotalFare?.TotalFare;
  const penalties = pricing?.PTC_FareBreakdowns?.[0]?.PenaltiesInfo ?? [];
  const refundPenaltyEntry = penalties.find((p) => p.PenaltyType?.toLowerCase().includes('refund'));
  const changePenaltyEntry = penalties.find((p) => p.PenaltyType?.toLowerCase().includes('change') || p.PenaltyType?.toLowerCase().includes('exchange'));

  return {
    offerId: pricing?.FareSourceCode ?? offerId,
    supplier: 'mystifly',
    totalPrice: fareToMoney(total, fallbackCurrency),
    fares: itin ? mapFareBreakdowns(itin, fallbackCurrency) : [],
    fareRules: {
      refundable: mapIsRefundable(pricing?.IsRefundable),
      changeable: changePenaltyEntry?.Allowed ?? false,
      ...(refundPenaltyEntry?.Amount
        ? {
            refundPenalty: {
              amount: toDecimalString(refundPenaltyEntry.Amount),
              currency: refundPenaltyEntry.CurrencyCode ?? fallbackCurrency,
            },
          }
        : {}),
      ...(changePenaltyEntry?.Amount
        ? {
            changePenalty: {
              amount: toDecimalString(changePenaltyEntry.Amount),
              currency: changePenaltyEntry.CurrencyCode ?? fallbackCurrency,
            },
          }
        : {}),
    },
    priceChanged: false,
    available: res.IsValid !== false && res.Success !== false,
    raw: res,
  };
}

export function mapMystiflyStatus(status?: string, ticketStatus?: string): BookingStatus {
  const tkt = (ticketStatus ?? '').toLowerCase();
  const st = (status ?? '').toLowerCase();
  if (tkt === 'ticketed' || st === 'ticketed' || st === 'tkt') return 'ticketed';
  if (st.includes('cancel') || tkt.includes('cancel') || st.includes('void')) return 'cancelled';
  if (st.includes('fail') || st.includes('reject')) return 'failed';
  if (st.includes('confirm') || st === 'booked' || st === 'ok') return 'confirmed';
  if (st.includes('pending') || st.includes('hold')) return 'held';
  return 'held';
}

export function mapMystiflyBookResponse(
  res: MystiflyAirBookRS,
  input: CreateBookingInput,
  fallbackCurrency: string,
): BookingResult {
  return {
    bookingId: res.UniqueID ?? '',
    supplier: 'mystifly',
    status: mapMystiflyStatus(res.Status),
    ...(res.TktTimeLimit ? { paymentDeadline: res.TktTimeLimit } : {}),
    ...(res.UniqueID ? { pnr: res.UniqueID } : {}),
    segments: [],
    passengers: input.passengers,
    totalPrice: { amount: '0.00', currency: fallbackCurrency },
    raw: res,
  };
}

export function mapMystiflyTripDetails(
  res: MystiflyAirTripDetailsRS,
  fallbackBookingId: string,
  fallbackCurrency: string,
): BookingStatusResult {
  const travel = res.TravelItinerary;
  const info = travel?.ItineraryInfo;
  const items = info?.ReservationItems ?? [];
  const airlinePnr = items.find((item) => item.AirlinePNR)?.AirlinePNR;
  const ticketNumbers = (info?.CustomerInfos ?? [])
    .flatMap((ci) => ci.ETickets ?? [])
    .map((et) => et.eTicketNumber)
    .filter((num): num is string => Boolean(num));

  const passengers: PassengerDetail[] = (info?.CustomerInfos ?? [])
    .map((ci) => ci.Customer)
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => ({
      type: mapPassengerTypeFromWire(c.PassengerType),
      gender: c.Gender === 'F' ? 'F' : 'M',
      ...(c.PaxName?.PassengerTitle ? { title: c.PaxName.PassengerTitle } : {}),
      firstName: c.PaxName?.PassengerFirstName ?? '',
      lastName: c.PaxName?.PassengerLastName ?? '',
      dateOfBirth: c.DateOfBirth ? c.DateOfBirth.slice(0, 10) : '',
    }));

  const firstFare = info?.TripDetailsPTC_FareBreakdowns?.[0]?.TripDetailsPassengerFare?.TotalFare;
  const totalAmount = (info?.TripDetailsPTC_FareBreakdowns ?? []).reduce((sum, bd) => {
    const qty = bd.PassengerTypeQuantity?.Quantity ?? 1;
    const amt = bd.TripDetailsPassengerFare?.TotalFare?.Amount ?? '0';
    return sum.plus(new Decimal(amt).times(qty));
  }, new Decimal(0));

  return {
    bookingId: travel?.UniqueID ?? fallbackBookingId,
    supplier: 'mystifly',
    status: mapMystiflyStatus(travel?.BookingStatus, travel?.TicketStatus),
    ...(travel?.UniqueID ? { pnr: travel.UniqueID } : {}),
    ...(airlinePnr ? { airlinePnr } : {}),
    ...(ticketNumbers.length > 0 ? { ticketNumbers } : {}),
    segments: items.length > 0 ? [items.map(mapReservationItem)] : [],
    passengers,
    totalPrice: {
      amount: totalAmount.toFixed(2),
      currency: firstFare?.CurrencyCode ?? fallbackCurrency,
    },
    raw: res,
  };
}
