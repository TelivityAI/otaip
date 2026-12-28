/**
 * Pure mappers between Cloudbeds PMS API v1.3 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  CloudbedsAvailableProperty,
  CloudbedsGetRateResponse,
  CloudbedsGetReservationResponse,
  CloudbedsPostReservationResponse,
} from './types.js';

export const CLOUDBEDS_SUPPLIER_ID = 'cloudbeds';

export interface CloudbedsRateKeyParts {
  readonly propertyId: string;
  readonly roomTypeId: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly adults: number;
  readonly children: number;
  readonly roomRateId?: string;
}

export function encodeCloudbedsRateKey(parts: CloudbedsRateKeyParts): string {
  return [
    'cbd',
    encodeURIComponent(parts.propertyId),
    encodeURIComponent(parts.roomTypeId),
    parts.startDate,
    parts.endDate,
    String(parts.adults),
    String(parts.children),
    encodeURIComponent(parts.roomRateId ?? ''),
  ].join(':');
}

export function decodeCloudbedsRateKey(rateKey: string): CloudbedsRateKeyParts {
  const segs = rateKey.split(':');
  if (segs.length !== 8 || segs[0] !== 'cbd') {
    throw new Error(
      'Invalid Cloudbeds rateKey format (expected cbd:<propertyId>:<roomTypeId>:<startDate>:<endDate>:<adults>:<children>:<roomRateId>)',
    );
  }
  const propertyId = decodeURIComponent(segs[1] ?? '');
  const roomTypeId = decodeURIComponent(segs[2] ?? '');
  const startDate = segs[3] ?? '';
  const endDate = segs[4] ?? '';
  const adults = Number(segs[5]);
  const children = Number(segs[6]);
  const roomRateId = decodeURIComponent(segs[7] ?? '') || undefined;
  if (!propertyId || !roomTypeId || !startDate || !endDate || !Number.isInteger(adults) || adults <= 0) {
    throw new Error('Invalid Cloudbeds rateKey: malformed component');
  }
  return { propertyId, roomTypeId, startDate, endDate, adults, children, roomRateId };
}

export function mapAvailableProperty(
  prop: CloudbedsAvailableProperty,
  startDate: string,
  endDate: string,
  adults: number,
  children: number,
  fallbackCurrency: string,
): LodgingPropertyOffer | null {
  const currency = prop.propertyCurrency?.[0]?.currencyCode || fallbackCurrency;
  const rates: LodgingRateSummary[] = [];
  for (const room of prop.propertyRooms ?? []) {
    if (room.roomRate === undefined || room.roomRate === null) continue;
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Cloudbeds roomRate is tax-inclusive or pre-tax and how mandatory fees from /getRoomsFeesAndTaxes should be added.
    rates.push({
      rateKey: encodeCloudbedsRateKey({
        propertyId: prop.propertyID,
        roomTypeId: room.roomTypeID,
        startDate,
        endDate,
        adults,
        children,
        roomRateId: room.roomRateID,
      }),
      roomCode: room.roomTypeID,
      roomName: room.roomTypeName,
      totalPrice: {
        amount: new Decimal(String(room.roomRate)).toFixed(2),
        currency,
      },
    });
  }
  if (rates.length === 0) return null;
  return {
    propertyId: prop.propertyID,
    supplierId: CLOUDBEDS_SUPPLIER_ID,
    propertyName: prop.propertyID,
    rates,
  };
}

export function mapGetRateResponse(
  rateKey: string,
  response: CloudbedsGetRateResponse,
  currency: string,
): LodgingCheckRateResult {
  const raw = response.data?.totalRate ?? response.data?.roomRate;
  return {
    rateKey,
    available: (response.data?.roomsAvailable ?? 0) > 0,
    priceChanged: false,
    totalPrice: {
      amount: raw !== undefined && raw !== null ? new Decimal(String(raw)).toFixed(2) : '0.00',
      currency,
    },
  };
}

export function buildPostReservationForm(
  parts: CloudbedsRateKeyParts,
  request: LodgingBookRequest,
  sourceId?: string,
): URLSearchParams {
  const form = new URLSearchParams({
    propertyID: parts.propertyId,
    startDate: parts.startDate,
    endDate: parts.endDate,
    guestFirstName: request.holder.firstName,
    guestLastName: request.holder.lastName,
    guestEmail: request.holder.email ?? '',
    thirdPartyIdentifier: request.clientReference,
    'rooms[0][roomTypeID]': parts.roomTypeId,
    'rooms[0][quantity]': '1',
    'adults[0][roomTypeID]': parts.roomTypeId,
    'adults[0][quantity]': String(parts.adults),
    'children[0][roomTypeID]': parts.roomTypeId,
    'children[0][quantity]': String(parts.children),
  });
  if (request.holder.phone) {
    form.set('guestPhone', request.holder.phone);
  }
  if (sourceId) {
    form.set('sourceID', sourceId);
  }
  return form;
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
    case 'checked_in':
    case 'checked_out':
      return 'confirmed';
    case 'canceled':
    case 'cancelled':
      return 'cancelled';
    case 'not_confirmed':
      return 'pending';
    default:
      return 'pending';
  }
}

export function mapPostReservationResponse(
  response: CloudbedsPostReservationResponse,
  clientReference: string,
  currency: string,
): LodgingBookResult {
  const resId = response.reservationID ?? '';
  return {
    bookingReference: resId,
    supplierId: CLOUDBEDS_SUPPLIER_ID,
    status: mapStatus(response.status),
    clientReference,
    pmsConfirmation: resId,
    ...(response.grandTotal !== undefined && response.grandTotal !== null
      ? {
          totalPrice: {
            amount: new Decimal(String(response.grandTotal)).toFixed(2),
            currency,
          },
        }
      : {}),
  };
}

export function mapGetReservationResponse(
  response: CloudbedsGetReservationResponse,
  fallbackId: string,
  currency: string,
): LodgingBookResult {
  const data = response.data;
  const resId = data?.reservationID ?? fallbackId;
  return {
    bookingReference: resId,
    supplierId: CLOUDBEDS_SUPPLIER_ID,
    status: mapStatus(data?.status),
    clientReference: data?.thirdPartyIdentifier ?? '',
    pmsConfirmation: resId,
    ...(data?.total !== undefined && data.total !== null
      ? {
          totalPrice: {
            amount: new Decimal(String(data.total)).toFixed(2),
            currency,
          },
        }
      : {}),
  };
}
