/**
 * Travelport+ ↔ ConnectAdapter pure mappers.
 *
 * All money amounts are normalized via decimal.js strings.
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
  PassengerDetail,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import type { TravelportConfig } from './config.js';
import type {
  TravelportCancelResponse,
  TravelportFlight,
  TravelportPriceResponse,
  TravelportReservationResponse,
  TravelportSearchRequest,
  TravelportSearchResponse,
} from './types.js';

const CABIN_TO_TRAVELPORT: Record<CabinClass, string> = {
  economy: 'Economy',
  premium_economy: 'PremiumEconomy',
  business: 'Business',
  first: 'First',
};

const TRAVELPORT_TO_CABIN: Record<string, CabinClass> = {
  Economy: 'economy',
  PremiumEconomy: 'premium_economy',
  Business: 'business',
  First: 'first',
  Y: 'economy',
  W: 'premium_economy',
  S: 'premium_economy',
  C: 'business',
  J: 'business',
  F: 'first',
};

function toDecimalString(value: number | string | undefined): string {
  return new Decimal(value ?? 0).toFixed(2);
}

function toMoney(value: number | string | undefined, currency: string): MoneyAmount {
  return {
    amount: toDecimalString(value),
    currency: currency.toUpperCase(),
  };
}

function mapPaxType(code: string | undefined): 'adult' | 'child' | 'infant' {
  if (code === 'CHD' || code === 'CNN') return 'child';
  if (code === 'INF') return 'infant';
  return 'adult';
}

function reversePaxType(type: PassengerDetail['type']): 'ADT' | 'CHD' | 'INF' {
  if (type === 'child') return 'CHD';
  if (type === 'infant') return 'INF';
  return 'ADT';
}

export function mapSearchRequest(
  input: SearchFlightsInput,
  config: TravelportConfig,
): TravelportSearchRequest {
  const paxCriteria: Array<{ number: number; passengerTypeCode: 'ADT' | 'CHD' | 'INF' }> = [
    { number: input.passengers.adults, passengerTypeCode: 'ADT' },
  ];
  if (input.passengers.children) {
    paxCriteria.push({ number: input.passengers.children, passengerTypeCode: 'CHD' });
  }
  if (input.passengers.infants) {
    paxCriteria.push({ number: input.passengers.infants, passengerTypeCode: 'INF' });
  }

  const flights = [
    {
      departureDate: input.departureDate,
      From: { value: input.origin },
      To: { value: input.destination },
    },
  ];
  if (input.returnDate) {
    flights.push({
      departureDate: input.returnDate,
      From: { value: input.destination },
      To: { value: input.origin },
    });
  }

  const modifiers: TravelportSearchRequest['CatalogProductOfferingsQueryRequest']['CatalogProductOfferingsRequest']['SearchModifiersAir'] =
    {};
  if (input.cabinClass) {
    modifiers.CabinPreference = [{ cabins: [CABIN_TO_TRAVELPORT[input.cabinClass]] }];
  }
  if (input.preferredAirlines?.length) {
    modifiers.CarrierPreference = [
      { carriers: input.preferredAirlines, preferenceType: 'Preferred' },
    ];
  }
  if (input.directOnly) {
    modifiers.ConnectionPreferences = [{ maxConnections: 0 }];
  }

  return {
    CatalogProductOfferingsQueryRequest: {
      CatalogProductOfferingsRequest: {
        offersPerPage: 25,
        // TODO: DOMAIN_QUESTION: [GDS] Confirm whether Travelport+ contentSourceList should default to ['GDS'] or require caller selection per channel policy.
        contentSourceList: ['GDS'],
        PassengerCriteria: paxCriteria,
        SearchCriteriaFlight: flights,
        ...(Object.keys(modifiers).length > 0 ? { SearchModifiersAir: modifiers } : {}),
        CurrencyCode: input.currency ?? config.defaultCurrency,
      },
    },
  };
}

function buildFlightMap(response: TravelportSearchResponse): Map<string, TravelportFlight> {
  const map = new Map<string, TravelportFlight>();
  for (const refList of response.CatalogProductOfferingsResponse?.ReferenceList ?? []) {
    for (const flight of refList.Flight ?? []) {
      map.set(flight.id, flight);
    }
  }
  return map;
}

export function mapSearchResponse(
  response: TravelportSearchResponse,
  defaultCurrency: string,
): FlightOffer[] {
  const flightMap = buildFlightMap(response);
  const offerings =
    response.CatalogProductOfferingsResponse?.CatalogProductOfferings?.CatalogProductOffering ??
    [];
  const offers: FlightOffer[] = [];

  for (const offering of offerings) {
    for (const brandOption of offering.ProductBrandOptions ?? []) {
      const flightRefs = brandOption.flightRefs ?? [];
      for (const brandOffering of brandOption.ProductBrandOffering ?? []) {
        const price = brandOffering.BestCombinablePrice;
        const currency = price?.CurrencyCode?.value ?? defaultCurrency;
        const total = toMoney(price?.TotalPrice, currency);
        const terms = brandOffering.TermsAndConditions;
        const productSegments = brandOffering.Product?.[0]?.FlightSegment ?? [];

        const segments: FlightSegment[] = [];
        for (let i = 0; i < flightRefs.length; i++) {
          const ref = flightRefs[i];
          const flight = ref ? flightMap.get(ref) : undefined;
          if (!flight) continue;
          const prodSeg = productSegments.find((s) => s.flightRef === ref) ?? productSegments[i];
          segments.push({
            origin: flight.Departure.location,
            destination: flight.Arrival.location,
            marketingCarrier: flight.carrier,
            ...(flight.operatingCarrier ? { operatingCarrier: flight.operatingCarrier } : {}),
            flightNumber: flight.number,
            departure: `${flight.Departure.date}T${flight.Departure.time}`,
            arrival: `${flight.Arrival.date}T${flight.Arrival.time}`,
            ...(flight.duration ? { duration: flight.duration } : {}),
            cabinClass: prodSeg?.cabin ?? 'Economy',
            bookingClass: prodSeg?.classOfService ?? 'Y',
            ...(prodSeg?.fareBasisCode ? { fareBasisCode: prodSeg.fareBasisCode } : {}),
            ...(flight.equipment ? { equipment: flight.equipment } : {}),
            stops: flight.stops ?? 0,
          });
        }

        const fares: FareBreakdown[] = (price?.PriceBreakdown ?? []).map((bd) => {
          const bdCurr = bd.Amount?.CurrencyCode?.value ?? currency;
          return {
            passengerType: mapPaxType(bd.PassengerTypeCode),
            baseFare: toMoney(bd.Amount?.Base, bdCurr),
            taxes: toMoney(bd.Amount?.TotalTaxes, bdCurr),
            total: toMoney(bd.Amount?.Total, bdCurr),
            count: bd.quantity ?? 1,
          };
        });

        if (fares.length === 0) {
          fares.push({
            passengerType: 'adult',
            baseFare: toMoney(price?.Base, currency),
            taxes: toMoney(price?.TotalTaxes, currency),
            total,
            count: 1,
          });
        }

        const primaryCabin = productSegments[0]?.cabin ?? 'Economy';
        const validatingCarrier =
          terms?.validatingCarrier ?? segments[0]?.marketingCarrier ?? '';

        offers.push({
          offerId: brandOffering.Identifier?.value ?? offering.id,
          supplier: 'travelport',
          validatingCarrier,
          segments: segments.length > 0 ? [segments] : [],
          fares,
          totalPrice: total,
          fareType: 'published',
          cabinClass: TRAVELPORT_TO_CABIN[primaryCabin] ?? 'economy',
          refundable: terms?.refundable ?? false,
          changeable: terms?.changeable ?? false,
          ...(terms?.baggageAllowance ? { baggageAllowance: terms.baggageAllowance } : {}),
          ...(terms?.expiryDate ? { expiresAt: terms.expiryDate } : {}),
          raw: brandOffering,
        });
      }
    }
  }

  return offers;
}

export function mapPriceResponse(
  response: TravelportPriceResponse,
  offerId: string,
  defaultCurrency: string,
  passengers: PassengerCount,
): PricedItinerary {
  const offer = response.OfferListResponse?.OfferID?.[0];
  if (!offer) {
    return {
      offerId,
      supplier: 'travelport',
      totalPrice: toMoney(0, defaultCurrency),
      fares: [],
      fareRules: { refundable: false, changeable: false },
      priceChanged: false,
      available: false,
      raw: response,
    };
  }

  const currency = offer.Price?.CurrencyCode?.value ?? defaultCurrency;
  const total = toMoney(offer.Price?.TotalPrice, currency);
  const terms = offer.TermsAndConditionsFull?.[0];

  return {
    offerId: offer.id,
    supplier: 'travelport',
    totalPrice: total,
    fares: [
      {
        passengerType: 'adult',
        baseFare: toMoney(offer.Price?.Base, currency),
        taxes: toMoney(offer.Price?.TotalTaxes, currency),
        total,
        count: passengers.adults,
      },
    ],
    fareRules: {
      refundable: terms?.refundable ?? false,
      changeable: terms?.changeable ?? false,
    },
    priceChanged: offer.PriceChanged ?? false,
    available: true,
    raw: response,
  };
}

export function mapCreateBookingRequest(input: CreateBookingInput): Record<string, unknown> {
  return {
    OfferQueryBuildFromCatalogProductOfferings: {
      BuildFromCatalogProductOfferingsRequest: {
        offerIdentifier: { value: input.offerId },
      },
    },
    Traveler: input.passengers.map((pax, idx) => ({
      id: `traveler_${idx + 1}`,
      passengerTypeCode: reversePaxType(pax.type),
      gender: pax.gender === 'F' ? 'Female' : 'Male',
      birthDate: pax.dateOfBirth,
      PersonName: {
        Given: pax.firstName,
        ...(pax.middleName ? { Middle: pax.middleName } : {}),
        Surname: pax.lastName,
        ...(pax.title ? { Prefix: pax.title } : {}),
      },
      Email: [{ value: input.contact.email }],
      Telephone: [{ phoneNumber: input.contact.phone }],
      ...(pax.passportNumber
        ? {
            TravelDocument: [
              {
                docType: 'Passport',
                docNumber: pax.passportNumber,
                ...(pax.passportExpiry ? { expireDate: pax.passportExpiry } : {}),
                ...(pax.passportCountry ? { issueCountry: pax.passportCountry } : {}),
                ...(pax.nationality ? { birthCountry: pax.nationality } : {}),
              },
            ],
          }
        : {}),
    })),
  };
}

function mapReservationStatus(
  reservation?: NonNullable<TravelportReservationResponse['ReservationResponse']>['Reservation'],
  hasErrors?: boolean,
): BookingStatus {
  if (hasErrors) return 'failed';
  if (reservation?.Ticket && reservation.Ticket.length > 0) return 'ticketed';
  if (reservation?.status?.toLowerCase() === 'cancelled') return 'cancelled';
  if (reservation?.status?.toLowerCase() === 'confirmed') return 'confirmed';
  return 'held';
}

export function mapReservationToBookingResult(
  response: TravelportReservationResponse,
  defaultCurrency: string,
): BookingResult {
  const reservation = response.ReservationResponse?.Reservation;
  const locator =
    reservation?.Receipt?.[0]?.Confirmation?.Locator?.value ??
    reservation?.Identifier?.value ??
    '';
  const price = reservation?.Offer?.[0]?.Price;
  const currency = price?.CurrencyCode?.value ?? defaultCurrency;

  return {
    bookingId: locator,
    supplier: 'travelport',
    status: mapReservationStatus(reservation, (response.Result?.Error?.length ?? 0) > 0),
    ...(locator ? { pnr: locator } : {}),
    segments: [],
    passengers: (reservation?.Traveler ?? []).map((t) => ({
      type: mapPaxType(t.PassengerTypeCode),
      gender: t.gender === 'Female' ? 'F' : 'M',
      firstName: t.PersonName?.Given ?? '',
      lastName: t.PersonName?.Surname ?? '',
      dateOfBirth: t.birthDate ?? '',
    })),
    totalPrice: toMoney(price?.TotalPrice, currency),
    raw: response,
  };
}

export function mapReservationToStatusResult(
  response: TravelportReservationResponse,
  bookingId: string,
  defaultCurrency: string,
): BookingStatusResult {
  const reservation = response.ReservationResponse?.Reservation;
  const price = reservation?.Offer?.[0]?.Price;
  const currency = price?.CurrencyCode?.value ?? defaultCurrency;
  const ticketNumbers = (reservation?.Ticket ?? [])
    .map((t) => t.ticketNumber)
    .filter((n): n is string => Boolean(n));

  return {
    bookingId,
    supplier: 'travelport',
    status: mapReservationStatus(reservation, (response.Result?.Error?.length ?? 0) > 0),
    pnr: reservation?.Receipt?.[0]?.Confirmation?.Locator?.value ?? bookingId,
    ...(ticketNumbers.length > 0 ? { ticketNumbers } : {}),
    segments: [],
    passengers: (reservation?.Traveler ?? []).map((t) => ({
      type: mapPaxType(t.PassengerTypeCode),
      gender: t.gender === 'Female' ? 'F' : 'M',
      firstName: t.PersonName?.Given ?? '',
      lastName: t.PersonName?.Surname ?? '',
      dateOfBirth: t.birthDate ?? '',
    })),
    totalPrice: toMoney(price?.TotalPrice, currency),
    raw: response,
  };
}

export function mapCancelResponse(
  response: TravelportCancelResponse,
  bookingId: string,
): { success: boolean; message: string } {
  const errors = response.Result?.Error;
  if (errors && errors.length > 0) {
    return {
      success: false,
      message: errors.map((e) => e.Message ?? 'Unknown cancel error').join('; '),
    };
  }
  return {
    success: true,
    message: `Travelport reservation ${bookingId} cancelled`,
  };
}
