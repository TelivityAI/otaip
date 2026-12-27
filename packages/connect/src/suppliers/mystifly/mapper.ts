/**
 * Mystifly (MyFareBox) ↔ ConnectAdapter pure mappers.
 *
 * All monetary amounts are formatted via decimal.js strings.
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
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type {
  MystiflyAmount,
  MystiflyBookResponse,
  MystiflyCancelResponse,
  MystiflyRevalidateResponse,
  MystiflySearchResponse,
  MystiflySegment,
  MystiflyTripDetailsResponse,
} from './types.js';

const CABIN_TO_MF: Record<CabinClass, string> = {
  economy: 'Y',
  premium_economy: 'S',
  business: 'C',
  first: 'F',
};

const MF_CABIN_NORMALIZE: Record<string, CabinClass> = {
  Y: 'economy',
  S: 'premium_economy',
  W: 'premium_economy',
  C: 'business',
  J: 'business',
  F: 'first',
  economy: 'economy',
  premium_economy: 'premium_economy',
  business: 'business',
  first: 'first',
};

function toDecimalString(value: number | string | undefined): string {
  return new Decimal(value ?? 0).toFixed(2);
}

function toMoneyAmount(amount: MystiflyAmount | undefined, fallbackCurrency: string): MoneyAmount {
  return {
    amount: toDecimalString(amount?.Amount),
    currency: (amount?.CurrencyCode ?? fallbackCurrency).toUpperCase(),
  };
}

function mapPaxType(code: 'ADT' | 'CHD' | 'INF' | undefined): 'adult' | 'child' | 'infant' {
  if (code === 'CHD') return 'child';
  if (code === 'INF') return 'infant';
  return 'adult';
}

function mapFareType(
  raw: 'Public' | 'Private' | 'WebFare' | undefined,
): 'published' | 'private' | 'net' {
  if (raw === 'Private') return 'private';
  if (raw === 'WebFare') return 'net';
  return 'published';
}

function mapBookingStatus(raw: string | undefined): BookingStatus {
  const normalized = (raw ?? '').toLowerCase();
  if (normalized.includes('ticket')) return 'ticketed';
  if (normalized.includes('cancel')) return 'cancelled';
  if (normalized.includes('fail')) return 'failed';
  if (normalized.includes('confirm') || normalized.includes('booked')) return 'confirmed';
  if (normalized.includes('hold') || normalized.includes('pending')) return 'held';
  return 'confirmed';
}

function mapSegment(seg: MystiflySegment): FlightSegment {
  return {
    origin: seg.DepartureAirportLocationCode,
    destination: seg.ArrivalAirportLocationCode,
    marketingCarrier: seg.MarketingAirlineCode,
    ...(seg.OperatingAirlineCode ? { operatingCarrier: seg.OperatingAirlineCode } : {}),
    flightNumber: seg.FlightNumber,
    departure: seg.DepartureDateTime,
    arrival: seg.ArrivalDateTime,
    ...(seg.JourneyDuration !== undefined ? { duration: `PT${seg.JourneyDuration}M` } : {}),
    cabinClass: MF_CABIN_NORMALIZE[seg.CabinClassCode ?? 'Y'] ?? 'economy',
    bookingClass: seg.ResBookDesigCode ?? 'Y',
    ...(seg.FareBasisCode ? { fareBasisCode: seg.FareBasisCode } : {}),
    ...(seg.Equipment ? { equipment: seg.Equipment } : {}),
    stops: seg.StopQuantity ?? 0,
  };
}

export function mapSearchRequest(
  input: SearchFlightsInput,
  target: 'Test' | 'Production',
): Record<string, unknown> {
  const originDestinations = [
    {
      DepartureDateTime: input.departureDate,
      OriginLocationCode: input.origin,
      DestinationLocationCode: input.destination,
    },
    ...(input.returnDate
      ? [
          {
            DepartureDateTime: input.returnDate,
            OriginLocationCode: input.destination,
            DestinationLocationCode: input.origin,
          },
        ]
      : []),
  ];

  const passengerTypeQuantities = [
    { Code: 'ADT', Quantity: input.passengers.adults },
    ...(input.passengers.children ? [{ Code: 'CHD', Quantity: input.passengers.children }] : []),
    ...(input.passengers.infants ? [{ Code: 'INF', Quantity: input.passengers.infants }] : []),
  ];

  return {
    Target: target,
    OriginDestinationInformations: originDestinations,
    PassengerTypeQuantities: passengerTypeQuantities,
    TravelPreferences: {
      CabinPreference: input.cabinClass ? CABIN_TO_MF[input.cabinClass] : 'Y',
      ...(input.directOnly ? { MaxStopsQuantity: 'Direct' } : {}),
      ...(input.preferredAirlines?.length ? { VendorExcludeCodes: [], VendorPreferenceCodes: input.preferredAirlines } : {}),
    },
    RequestOptions: input.directOnly ? 'Fifty' : 'TwoHundred',
    ...(input.currency ? { CurrencyCode: input.currency } : {}),
  };
}

export function mapSearchResponse(
  response: MystiflySearchResponse,
  defaultCurrency: string,
): FlightOffer[] {
  return (response.Data?.PricedItineraries ?? []).map((itin) => {
    const segments = itin.OriginDestinationOptions.map((opt) => opt.FlightSegments.map(mapSegment));
    const firstCabin = itin.OriginDestinationOptions[0]?.FlightSegments[0]?.CabinClassCode ?? 'Y';
    const pricing = itin.AirItineraryPricingInfo;
    const fares: FareBreakdown[] = (pricing.PTC_FareBreakdowns ?? []).map((pf) => ({
      passengerType: mapPaxType(pf.PassengerType),
      baseFare: toMoneyAmount(pf.BaseFare, defaultCurrency),
      taxes: toMoneyAmount(pf.TotalTax, defaultCurrency),
      total: toMoneyAmount(pf.TotalFare, defaultCurrency),
      count: pf.Quantity,
    }));

    return {
      offerId: itin.FareSourceCode,
      supplier: 'mystifly',
      validatingCarrier: itin.ValidatingAirlineCode,
      segments,
      fares,
      totalPrice: toMoneyAmount(pricing.ItinTotalFare.TotalFare, defaultCurrency),
      fareType: mapFareType(pricing.FareType),
      cabinClass: MF_CABIN_NORMALIZE[firstCabin] ?? 'economy',
      refundable: pricing.IsRefundable ?? false,
      changeable: pricing.IsChangeable ?? false,
      ...(itin.BaggageAllowance ? { baggageAllowance: itin.BaggageAllowance } : {}),
      ...(itin.TicketTimeLimit ? { expiresAt: itin.TicketTimeLimit } : {}),
      raw: itin,
    };
  });
}

export function mapRevalidateResponse(
  response: MystiflyRevalidateResponse,
  offerId: string,
  defaultCurrency: string,
  passengers: PassengerCount,
): PricedItinerary {
  const pricing = response.Data?.AirItineraryPricingInfo;
  const totalPrice = toMoneyAmount(pricing?.ItinTotalFare.TotalFare, defaultCurrency);
  const fares: FareBreakdown[] = (pricing?.PTC_FareBreakdowns ?? []).map((pf) => ({
    passengerType: mapPaxType(pf.PassengerType),
    baseFare: toMoneyAmount(pf.BaseFare, defaultCurrency),
    taxes: toMoneyAmount(pf.TotalTax, defaultCurrency),
    total: toMoneyAmount(pf.TotalFare, defaultCurrency),
    count: pf.Quantity,
  }));

  if (fares.length === 0) {
    fares.push({
      passengerType: 'adult',
      baseFare: toMoneyAmount(pricing?.ItinTotalFare.BaseFare ?? pricing?.ItinTotalFare.TotalFare, defaultCurrency),
      taxes: toMoneyAmount(pricing?.ItinTotalFare.TotalTax, defaultCurrency),
      total: totalPrice,
      count: passengers.adults,
    });
  }

  return {
    offerId: response.Data?.FareSourceCode ?? offerId,
    supplier: 'mystifly',
    totalPrice,
    fares,
    fareRules: {
      refundable: pricing?.IsRefundable ?? false,
      changeable: pricing?.IsChangeable ?? false,
    },
    priceChanged: response.Data?.PriceChanged ?? false,
    available: response.Data?.IsValid ?? true,
    raw: response,
  };
}

export function mapBookRequest(
  input: CreateBookingInput,
  target: 'Test' | 'Production',
): Record<string, unknown> {
  return {
    Target: target,
    FareSourceCode: input.offerId,
    TravelerInfo: {
      AirTravelers: input.passengers.map((p) => ({
        PassengerType: p.type === 'child' ? 'CHD' : p.type === 'infant' ? 'INF' : 'ADT',
        Gender: p.gender,
        PassengerName: {
          PassengerTitle: p.title ?? (p.gender === 'F' ? 'MS' : 'MR'),
          PassengerFirstName: p.firstName,
          ...(p.middleName ? { PassengerMiddleName: p.middleName } : {}),
          PassengerLastName: p.lastName,
        },
        DateOfBirth: p.dateOfBirth,
        ...(p.passportNumber
          ? {
              Passport: {
                PassportNumber: p.passportNumber,
                ...(p.passportExpiry ? { ExpiryDate: p.passportExpiry } : {}),
                ...(p.passportCountry ? { Country: p.passportCountry } : {}),
              },
            }
          : {}),
        ...(p.nationality ? { PassengerNationality: p.nationality } : {}),
      })),
      Email: input.contact.email,
      PhoneNumber: input.contact.phone,
    },
  };
}

export function mapBookResponse(
  response: MystiflyBookResponse,
  input: CreateBookingInput,
  defaultCurrency: string,
): BookingResult {
  const data = response.Data;
  const bookingId = data?.UniqueID ?? '';
  return {
    bookingId,
    supplier: 'mystifly',
    status: mapBookingStatus(data?.Status),
    pnr: bookingId,
    ...(data?.TktTimeLimit ? { paymentDeadline: data.TktTimeLimit } : {}),
    segments: (data?.FlightItinerary?.OriginDestinationOptions ?? []).map((opt) =>
      opt.FlightSegments.map(mapSegment),
    ),
    passengers: input.passengers,
    totalPrice: toMoneyAmount(
      data?.TotalFare ?? data?.FlightItinerary?.AirItineraryPricingInfo.ItinTotalFare.TotalFare,
      defaultCurrency,
    ),
    raw: response,
  };
}

export function mapTripDetailsResponse(
  response: MystiflyTripDetailsResponse,
  bookingId: string,
  defaultCurrency: string,
): BookingStatusResult {
  const itin = response.Data?.TravelItinerary;
  return {
    bookingId: itin?.UniqueID ?? bookingId,
    supplier: 'mystifly',
    status: mapBookingStatus(itin?.BookingStatus),
    ...(itin?.MFRef ? { pnr: itin.MFRef } : itin?.UniqueID ? { pnr: itin.UniqueID } : {}),
    ...(itin?.AirlinePNR ? { airlinePnr: itin.AirlinePNR } : {}),
    ...(itin?.TicketNumbers?.length ? { ticketNumbers: itin.TicketNumbers } : {}),
    segments: (itin?.OriginDestinationOptions ?? []).map((opt) => opt.FlightSegments.map(mapSegment)),
    passengers: (itin?.PassengerInfos ?? []).map((p) => ({
      type: mapPaxType(p.PassengerType),
      gender: p.Gender ?? 'M',
      firstName: p.GivenName ?? '',
      lastName: p.Surname ?? '',
      dateOfBirth: p.DateOfBirth ?? '',
    })),
    totalPrice: toMoneyAmount(itin?.TotalFare, defaultCurrency),
    raw: response,
  };
}

export function mapCancelResponse(
  response: MystiflyCancelResponse,
  bookingId: string,
): { success: boolean; message: string } {
  const success = response.Success === true || (response.Data?.Status ?? '').toLowerCase().includes('cancel');
  return {
    success,
    message:
      response.Data?.Message ??
      (success
        ? `Mystifly booking ${bookingId} cancelled`
        : `Mystifly booking ${bookingId} cancellation returned status ${response.Data?.Status ?? 'unknown'}`),
  };
}
