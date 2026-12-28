/**
 * Pure mappers between Expedia Rapid v3 wire schemas and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
  LodgingSearchRequest,
  MoneyAmount,
} from '@otaip/core';
import type {
  ExpediaCreateItineraryRequest,
  ExpediaItinerary,
  ExpediaItineraryCreation,
  ExpediaPricingInformation,
  ExpediaPropertyAvailability,
  ExpediaRate,
  ExpediaRoomPriceCheck,
} from './types.js';

export const EXPEDIA_RAPID_SUPPLIER_ID = 'expedia-rapid';

export interface ExpediaRateKeyParts {
  readonly propertyId: string;
  readonly roomId: string;
  readonly rateId: string;
  readonly token: string;
}

export function encodeExpediaRateKey(parts: ExpediaRateKeyParts): string {
  return `ean:${encodeURIComponent(parts.propertyId)}:${encodeURIComponent(parts.roomId)}:${encodeURIComponent(parts.rateId)}:${encodeURIComponent(parts.token)}`;
}

export function decodeExpediaRateKey(rateKey: string): ExpediaRateKeyParts {
  const segs = rateKey.split(':');
  if (segs.length !== 5 || segs[0] !== 'ean') {
    throw new Error(
      `Invalid Expedia Rapid rateKey format (expected ean:<propertyId>:<roomId>:<rateId>:<token>)`,
    );
  }
  const propertyId = decodeURIComponent(segs[1] ?? '');
  const roomId = decodeURIComponent(segs[2] ?? '');
  const rateId = decodeURIComponent(segs[3] ?? '');
  const token = decodeURIComponent(segs[4] ?? '');
  if (!propertyId || !roomId || !rateId || !token) {
    throw new Error('Invalid Expedia Rapid rateKey: missing component');
  }
  return { propertyId, roomId, rateId, token };
}

export function extractTokenFromLink(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const idx = href.indexOf('?');
  if (idx < 0) return undefined;
  const params = new URLSearchParams(href.slice(idx + 1));
  const token = params.get('token');
  return token && token.length > 0 ? token : undefined;
}

/**
 * Format occupancy query parameter(s) per Expedia Rapid v3:
 * `<adults>` or `<adults>-<childAge1>,<childAge2>`.
 */
export function buildOccupancyParams(request: LodgingSearchRequest): string[] {
  const rooms = Math.max(1, request.rooms);
  const adultsPerRoom = Math.max(1, Math.floor(request.adults / rooms));
  const extraAdults = request.adults - adultsPerRoom * rooms;
  const ages = request.childrenAges ?? [];
  const results: string[] = [];
  for (let i = 0; i < rooms; i++) {
    const a = adultsPerRoom + (i < extraAdults ? 1 : 0);
    if (i === 0 && ages.length > 0) {
      results.push(`${a}-${ages.join(',')}`);
    } else {
      results.push(String(a));
    }
  }
  return results;
}

function selectPricingTotal(
  occupancyPricing: Readonly<Record<string, ExpediaPricingInformation>> | undefined,
  fallbackCurrency: string,
): MoneyAmount | undefined {
  if (!occupancyPricing) return undefined;
  const entries = Object.values(occupancyPricing);
  if (entries.length === 0) return undefined;

  // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Expedia Rapid total price should use totals.inclusive or totals.property_inclusive (which includes property-collected resort fees and mandatory local taxes).
  let total = new Decimal(0);
  let currency = fallbackCurrency;
  let found = false;

  for (const info of entries) {
    const charge = info.totals?.inclusive ?? info.totals?.property_inclusive ?? info.totals?.exclusive;
    const amount = charge?.request_currency ?? charge?.billable_currency;
    if (!amount?.value) continue;
    total = total.plus(new Decimal(amount.value));
    currency = amount.currency || currency;
    found = true;
  }

  if (!found) return undefined;
  return { amount: total.toFixed(2), currency };
}

function mapRate(
  propertyId: string,
  roomId: string,
  roomName: string | undefined,
  rate: ExpediaRate,
  fallbackCurrency: string,
): LodgingRateSummary | null {
  const totalPrice = selectPricingTotal(rate.occupancy_pricing, fallbackCurrency);
  if (!totalPrice) return null;
  const token = extractTokenFromLink(rate.links?.['price_check']?.href) ?? rate.id;
  return {
    rateKey: encodeExpediaRateKey({
      propertyId,
      roomId,
      rateId: rate.id,
      token,
    }),
    roomCode: roomId,
    roomName,
    totalPrice,
    refundable: rate.refundable,
  };
}

export function mapPropertyAvailability(
  property: ExpediaPropertyAvailability,
  fallbackCurrency: string,
): LodgingPropertyOffer | null {
  if (property.status !== 'available' && !property.rooms?.length) return null;
  const rates: LodgingRateSummary[] = [];
  for (const room of property.rooms ?? []) {
    for (const rate of room.rates ?? []) {
      const mapped = mapRate(property.property_id, room.id, room.room_name, rate, fallbackCurrency);
      if (mapped) rates.push(mapped);
    }
  }
  if (rates.length === 0) return null;
  return {
    propertyId: property.property_id,
    supplierId: EXPEDIA_RAPID_SUPPLIER_ID,
    propertyName: property.property_id,
    rates,
  };
}

export function mapPriceCheckResponse(
  rateKey: string,
  response: ExpediaRoomPriceCheck,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const totalPrice =
    selectPricingTotal(response.occupancy_pricing, fallbackCurrency) ?? {
      amount: '0.00',
      currency: fallbackCurrency,
    };
  return {
    rateKey: extractTokenFromLink(response.links?.['book']?.href)
      ? encodeExpediaRateKey({
          ...decodeExpediaRateKey(rateKey),
          token: extractTokenFromLink(response.links?.['book']?.href) ?? '',
        })
      : rateKey,
    available: response.status === 'available' || response.status === 'price_changed',
    priceChanged: response.status === 'price_changed',
    totalPrice,
  };
}

function splitPhone(raw: string | undefined, defaultCountryCode: string): { country_code: string; number: string } {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) {
    return { country_code: defaultCountryCode, number: '0000000000' };
  }
  if (raw?.trim().startsWith('+') && digits.length > 7) {
    return {
      country_code: digits.slice(0, 1),
      number: digits.slice(1),
    };
  }
  return { country_code: defaultCountryCode, number: digits };
}

export function buildCreateItineraryRequest(
  request: LodgingBookRequest,
  defaultPhoneCountryCode = '1',
): ExpediaCreateItineraryRequest {
  const roomGuests = request.guests && request.guests.length > 0 ? request.guests : [request.holder];
  return {
    affiliate_reference_id: request.clientReference.slice(0, 28),
    email: request.holder.email ?? '',
    phone: splitPhone(request.holder.phone, defaultPhoneCountryCode),
    rooms: roomGuests.map((guest) => ({
      given_name: guest.firstName,
      family_name: guest.lastName,
    })),
  };
}

export function mapItineraryCreation(
  response: ExpediaItineraryCreation,
  clientReference: string,
): LodgingBookResult {
  return {
    bookingReference: response.itinerary_id,
    supplierId: EXPEDIA_RAPID_SUPPLIER_ID,
    status: 'confirmed',
    clientReference,
  };
}

function mapItineraryStatus(status: string | undefined): LodgingBookingStatus {
  switch (status) {
    case 'booked':
      return 'confirmed';
    case 'canceled':
      return 'cancelled';
    case 'pending':
      return 'pending';
    default:
      return 'pending';
  }
}

export function mapItinerary(
  itinerary: ExpediaItinerary,
  fallbackCurrency: string,
): LodgingBookResult {
  const firstRoom = itinerary.rooms?.[0];
  let total = new Decimal(0);
  let currency = fallbackCurrency;
  let hasPrice = false;
  for (const room of itinerary.rooms ?? []) {
    const charge = room.rate?.pricing?.totals?.inclusive ?? room.rate?.pricing?.totals?.exclusive;
    const amt = charge?.request_currency ?? charge?.billable_currency;
    if (amt?.value) {
      total = total.plus(new Decimal(amt.value));
      currency = amt.currency || currency;
      hasPrice = true;
    }
  }
  return {
    bookingReference: itinerary.itinerary_id,
    supplierId: EXPEDIA_RAPID_SUPPLIER_ID,
    status: mapItineraryStatus(firstRoom?.status),
    clientReference: itinerary.affiliate_reference_id ?? '',
    ...(hasPrice ? { totalPrice: { amount: total.toFixed(2), currency } } : {}),
    pmsConfirmation: firstRoom?.confirmation_id?.property,
    crsConfirmation: firstRoom?.confirmation_id?.expedia,
  };
}
