/**
 * Pure mappers between SiteMinder Channels Plus Channel API and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingModifyRequest,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  SiteMinderCreatePendingReservationRequest,
  SiteMinderModifyReservationRequest,
  SiteMinderPendingReservationResponse,
  SiteMinderProperty,
  SiteMinderReservationSummary,
} from './types.js';

export const SITEMINDER_SUPPLIER_ID = 'siteminder';

export interface SiteMinderRateKeyParts {
  readonly propertyUuid: string;
  readonly roomRateUuid: string;
  readonly checkin: string;
  readonly checkout: string;
  readonly adults: number;
  readonly children: number;
  readonly dealCode?: string;
  readonly currency: string;
  readonly totalPrice: string;
}

export function encodeSiteMinderRateKey(parts: SiteMinderRateKeyParts): string {
  return `sm:${Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url')}`;
}

export function decodeSiteMinderRateKey(rateKey: string): SiteMinderRateKeyParts {
  if (!rateKey.startsWith('sm:')) {
    throw new Error('Invalid SiteMinder rateKey format');
  }
  const raw = Buffer.from(rateKey.slice(3), 'base64url').toString('utf8');
  let parsed: SiteMinderRateKeyParts;
  try {
    parsed = JSON.parse(raw) as SiteMinderRateKeyParts;
  } catch {
    throw new Error('Invalid SiteMinder rateKey payload');
  }
  if (
    !parsed.propertyUuid ||
    !parsed.roomRateUuid ||
    !parsed.checkin ||
    !parsed.checkout ||
    !Number.isInteger(parsed.adults) ||
    parsed.adults < 0
  ) {
    throw new Error('Invalid SiteMinder rateKey: missing required fields');
  }
  return parsed;
}

export function parseCoordinates(
  destination: string,
  defaultLatitude?: number,
  defaultLongitude?: number,
): { latitude: number; longitude: number } {
  const parts = destination.split(',').map((s) => s.trim());
  if (parts.length === 2) {
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { latitude: lat, longitude: lng };
    }
  }
  if (defaultLatitude !== undefined && defaultLongitude !== undefined) {
    return { latitude: defaultLatitude, longitude: defaultLongitude };
  }
  throw new Error(
    'SiteMinder GET /properties requires latitude,longitude destination or defaultLatitude/defaultLongitude config',
  );
}

export function mapSiteMinderProperties(
  properties: readonly SiteMinderProperty[],
  checkin: string,
  checkout: string,
  adults: number,
  children: number,
): LodgingPropertyOffer[] {
  const offers: LodgingPropertyOffer[] = [];
  for (const prop of properties) {
    const rates: LodgingRateSummary[] = [];
    for (const room of prop.rooms ?? []) {
      const price = room.prices?.[0];
      if (!price) continue;
      const totalStr = new Decimal(String(price.totalPrice)).toFixed(2);
      // TODO: DOMAIN_QUESTION: [Lodging] Confirm SiteMinder Channels Plus sell vs net rate handling, commission splits, and cancellationPolicy penalty evaluation before exposing retail totals.
      rates.push({
        rateKey: encodeSiteMinderRateKey({
          propertyUuid: prop.uuid,
          roomRateUuid: room.roomRateUuid,
          checkin,
          checkout,
          adults,
          children,
          ...(price.dealCode ? { dealCode: price.dealCode } : {}),
          currency: prop.currency,
          totalPrice: totalStr,
        }),
        roomCode: room.roomRateUuid,
        roomName: room.roomTypeName?.text ?? room.roomRateUuid,
        totalPrice: { amount: totalStr, currency: prop.currency },
        ...(room.breakfastIncluded ? { mealPlan: 'BB' } : {}),
      });
    }
    if (rates.length === 0) continue;
    offers.push({
      propertyId: prop.uuid,
      supplierId: SITEMINDER_SUPPLIER_ID,
      propertyName: prop.name,
      ...(prop.latitude !== undefined && prop.longitude !== undefined
        ? { coordinates: { latitude: prop.latitude, longitude: prop.longitude } }
        : {}),
      rates,
    });
  }
  return offers;
}

export function buildSiteMinderPendingReservation(
  parts: SiteMinderRateKeyParts,
): SiteMinderCreatePendingReservationRequest {
  return {
    checkin: parts.checkin,
    checkout: parts.checkout,
    ...(parts.dealCode ? { dealCode: parts.dealCode } : {}),
    rooms: [
      {
        roomRateUuid: parts.roomRateUuid,
        adults: parts.adults,
        children: parts.children,
        ...(parts.dealCode ? { applyDeal: true } : {}),
      },
    ],
  };
}

export function buildSiteMinderModifyReservation(
  request: LodgingModifyRequest,
): SiteMinderModifyReservationRequest {
  const primary = request.guests?.[0];
  return {
    ...(primary?.firstName ? { guestFirstName: primary.firstName } : {}),
    ...(primary?.lastName ? { guestLastName: primary.lastName } : {}),
    ...(primary?.email ? { guestEmail: primary.email } : {}),
    ...(primary?.phone ? { guestPhoneNumber: primary.phone } : {}),
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
      return 'confirmed';
    case 'pending':
      return 'pending';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapSiteMinderPendingReservation(
  res: SiteMinderPendingReservationResponse,
  clientReference: string,
): LodgingBookResult {
  return {
    bookingReference: res.bookingReferenceId,
    supplierId: SITEMINDER_SUPPLIER_ID,
    status: 'pending',
    clientReference,
    totalPrice: {
      amount: new Decimal(String(res.paymentTotal)).toFixed(2),
      currency: res.currencyCode,
    },
  };
}

export function mapSiteMinderReservationSummary(
  res: SiteMinderReservationSummary,
): LodgingBookResult {
  return {
    bookingReference: res.bookingReferenceId,
    supplierId: SITEMINDER_SUPPLIER_ID,
    status: mapStatus(res.status),
    clientReference: '',
    ...(res.paymentTotal !== undefined && res.currencyCode
      ? {
          totalPrice: {
            amount: new Decimal(String(res.paymentTotal)).toFixed(2),
            currency: res.currencyCode,
          },
        }
      : {}),
  };
}
