/**
 * Pure mappers between Beds24 API v2 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  Beds24BookingRecord,
  Beds24NewBookingWrite,
  Beds24RoomOffers,
} from './types.js';

export const BEDS24_SUPPLIER_ID = 'beds24';

export interface Beds24RateKeyParts {
  readonly propertyId: number;
  readonly roomId: number;
  readonly offerId?: number;
  readonly arrival: string;
  readonly departure: string;
  readonly numAdult: number;
  readonly numChild: number;
  readonly price: string;
  readonly currency: string;
}

export function encodeBeds24RateKey(parts: Beds24RateKeyParts): string {
  return `b24:${Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url')}`;
}

export function decodeBeds24RateKey(rateKey: string): Beds24RateKeyParts {
  if (!rateKey.startsWith('b24:')) {
    throw new Error('Invalid Beds24 rateKey format');
  }
  const raw = Buffer.from(rateKey.slice(4), 'base64url').toString('utf8');
  let parsed: Beds24RateKeyParts;
  try {
    parsed = JSON.parse(raw) as Beds24RateKeyParts;
  } catch {
    throw new Error('Invalid Beds24 rateKey payload');
  }
  if (
    !Number.isInteger(parsed.propertyId) ||
    !Number.isInteger(parsed.roomId) ||
    !parsed.arrival ||
    !parsed.departure ||
    !Number.isInteger(parsed.numAdult) ||
    parsed.numAdult <= 0
  ) {
    throw new Error('Invalid Beds24 rateKey: missing required fields');
  }
  return parsed;
}

export function mapBeds24Offers(
  roomOffersList: readonly Beds24RoomOffers[],
  arrival: string,
  departure: string,
  numAdult: number,
  numChild: number,
  currency: string,
): LodgingPropertyOffer[] {
  const byProperty = new Map<number, LodgingRateSummary[]>();

  for (const room of roomOffersList) {
    for (const offer of room.offers ?? []) {
      if (offer.price === undefined || offer.price === null) continue;
      if (typeof offer.unitsAvailable === 'number' && offer.unitsAvailable <= 0) continue;

      const priceStr = new Decimal(String(offer.price)).toFixed(2);
      // TODO: DOMAIN_QUESTION: [Lodging] Confirm Beds24 property currency resolution and tax-inclusivity for /inventory/rooms/offers prices (offerResponse omits currency code).
      const list = byProperty.get(room.propertyId) ?? [];
      list.push({
        rateKey: encodeBeds24RateKey({
          propertyId: room.propertyId,
          roomId: room.roomId,
          ...(offer.offerId !== undefined ? { offerId: offer.offerId } : {}),
          arrival,
          departure,
          numAdult,
          numChild,
          price: priceStr,
          currency,
        }),
        roomCode: String(room.roomId),
        roomName: offer.offerName,
        totalPrice: { amount: priceStr, currency },
      });
      byProperty.set(room.propertyId, list);
    }
  }

  const offers: LodgingPropertyOffer[] = [];
  for (const [propertyId, rates] of byProperty) {
    offers.push({
      propertyId: String(propertyId),
      supplierId: BEDS24_SUPPLIER_ID,
      propertyName: String(propertyId),
      rates,
    });
  }
  return offers;
}

export function buildBeds24BookingWrite(
  parts: Beds24RateKeyParts,
  request: LodgingBookRequest,
): Beds24NewBookingWrite {
  return {
    roomId: parts.roomId,
    status: 'confirmed',
    arrival: parts.arrival,
    departure: parts.departure,
    numAdult: parts.numAdult,
    numChild: parts.numChild,
    firstName: request.holder.firstName,
    lastName: request.holder.lastName,
    ...(request.holder.email ? { email: request.holder.email } : {}),
    ...(request.holder.phone ? { mobile: request.holder.phone } : {}),
    price: new Decimal(parts.price).toNumber(),
    reference: request.clientReference,
    apiReference: request.clientReference,
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
    case 'new':
      return 'confirmed';
    case 'request':
    case 'inquiry':
      return 'on_request';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapBeds24BookingRecord(
  record: Beds24BookingRecord,
  currency: string,
): LodgingBookResult {
  return {
    bookingReference: String(record.id),
    supplierId: BEDS24_SUPPLIER_ID,
    status: mapStatus(record.status),
    clientReference: record.apiReference ?? record.reference ?? '',
    ...(record.price !== undefined
      ? {
          totalPrice: {
            amount: new Decimal(String(record.price)).toFixed(2),
            currency,
          },
        }
      : {}),
  };
}
