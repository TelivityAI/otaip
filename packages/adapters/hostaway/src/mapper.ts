/**
 * Pure mappers between Hostaway REST API v1 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
} from '@otaip/core';
import type { HostawayCreateChannelId } from './config.js';
import type {
  HostawayBool,
  HostawayListing,
  HostawayPriceDetailsResponse,
  HostawayReservation,
  HostawayReservationWrite,
} from './types.js';

export const HOSTAWAY_SUPPLIER_ID = 'hostaway';

export function toHostawayBool(value: boolean): HostawayBool {
  return value ? 1 : 0;
}

export function fromHostawayBool(value: HostawayBool | boolean | null | undefined): boolean {
  return value === 1 || value === true;
}

export interface HostawayRateKeyParts {
  readonly listingId: number;
  readonly arrivalDate: string;
  readonly departureDate: string;
  readonly adults: number;
  readonly children: number;
  readonly price: string;
  readonly currency: string;
}

export function encodeHostawayRateKey(parts: HostawayRateKeyParts): string {
  return `hwy:${Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url')}`;
}

export function decodeHostawayRateKey(rateKey: string): HostawayRateKeyParts {
  if (!rateKey.startsWith('hwy:')) {
    throw new Error('Invalid Hostaway rateKey format');
  }
  const raw = Buffer.from(rateKey.slice(4), 'base64url').toString('utf8');
  let parsed: HostawayRateKeyParts;
  try {
    parsed = JSON.parse(raw) as HostawayRateKeyParts;
  } catch {
    throw new Error('Invalid Hostaway rateKey payload');
  }
  if (
    !Number.isInteger(parsed.listingId) ||
    !parsed.arrivalDate ||
    !parsed.departureDate ||
    !Number.isInteger(parsed.adults) ||
    parsed.adults <= 0
  ) {
    throw new Error('Invalid Hostaway rateKey: missing required fields');
  }
  return parsed;
}

export function countNights(checkIn: string, checkOut: string): number {
  const start = new Date(`${checkIn}T00:00:00Z`).getTime();
  const end = new Date(`${checkOut}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 1;
  return Math.max(1, Math.round((end - start) / 86_400_000));
}

export function mapHostawayListings(
  listings: readonly HostawayListing[],
  checkIn: string,
  checkOut: string,
  adults: number,
  children: number,
  fallbackCurrency: string,
): LodgingPropertyOffer[] {
  const nights = countNights(checkIn, checkOut);
  const offers: LodgingPropertyOffer[] = [];

  for (const listing of listings) {
    if (listing.price === undefined || listing.price === null) continue;
    const currency = listing.currencyCode || fallbackCurrency;
    const stayTotal = new Decimal(String(listing.price)).times(nights).toFixed(2);
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm Hostaway stay pricing source (base listing nightly rate × nights vs mandatory priceDetails v2 call including cleaning/taxes/fees) before presenting retail totals.
    offers.push({
      propertyId: String(listing.id),
      supplierId: HOSTAWAY_SUPPLIER_ID,
      propertyName: listing.name || listing.externalListingName || String(listing.id),
      ...(listing.lat !== undefined && listing.lng !== undefined
        ? { coordinates: { latitude: listing.lat, longitude: listing.lng } }
        : {}),
      rates: [
        {
          rateKey: encodeHostawayRateKey({
            listingId: listing.id,
            arrivalDate: checkIn,
            departureDate: checkOut,
            adults,
            children,
            price: stayTotal,
            currency,
          }),
          roomCode: String(listing.id),
          roomName: listing.name || listing.externalListingName,
          totalPrice: { amount: stayTotal, currency },
        },
      ],
    });
  }

  return offers;
}

export function mapHostawayPriceDetails(
  rateKey: string,
  parts: HostawayRateKeyParts,
  priceDetails: HostawayPriceDetailsResponse,
  currency: string,
): LodgingCheckRateResult {
  const totalStr = new Decimal(String(priceDetails.totalPrice)).toFixed(2);
  const original = new Decimal(parts.price);
  return {
    rateKey: encodeHostawayRateKey({ ...parts, price: totalStr, currency }),
    available: true,
    priceChanged: !original.eq(new Decimal(totalStr)),
    totalPrice: { amount: totalStr, currency },
  };
}

export function buildHostawayReservationWrite(
  parts: HostawayRateKeyParts,
  request: LodgingBookRequest,
  channelId: HostawayCreateChannelId,
): HostawayReservationWrite {
  return {
    channelId,
    listingMapId: parts.listingId,
    isManuallyChecked: toHostawayBool(false),
    isInitial: toHostawayBool(false),
    guestName: `${request.holder.firstName} ${request.holder.lastName}`.trim(),
    guestFirstName: request.holder.firstName,
    guestLastName: request.holder.lastName,
    ...(request.holder.email ? { guestEmail: request.holder.email } : {}),
    ...(request.holder.phone ? { phone: request.holder.phone } : {}),
    numberOfGuests: parts.adults + parts.children,
    adults: parts.adults,
    ...(parts.children > 0 ? { children: parts.children } : {}),
    arrivalDate: parts.arrivalDate,
    departureDate: parts.departureDate,
    totalPrice: new Decimal(parts.price).toNumber(),
    currency: parts.currency,
    externalReservationId: request.clientReference,
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'new':
    case 'modified':
    case 'confirmed':
      return 'confirmed';
    case 'awaitingpayment':
    case 'awaitingguestverification':
    case 'inquiry':
    case 'pending':
      return 'on_request';
    case 'cancelled':
    case 'canceled':
    case 'declined':
    case 'expired':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapHostawayReservation(
  reservation: HostawayReservation,
  fallbackCurrency: string,
  fallbackClientRef = '',
): LodgingBookResult {
  return {
    bookingReference: String(reservation.id),
    supplierId: HOSTAWAY_SUPPLIER_ID,
    status: mapStatus(reservation.status),
    clientReference: reservation.externalReservationId ?? fallbackClientRef,
    ...(reservation.channelReservationId
      ? { crsConfirmation: reservation.channelReservationId }
      : {}),
    ...(reservation.totalPrice !== undefined
      ? {
          totalPrice: {
            amount: new Decimal(String(reservation.totalPrice)).toFixed(2),
            currency: reservation.currency ?? fallbackCurrency,
          },
        }
      : {}),
  };
}
