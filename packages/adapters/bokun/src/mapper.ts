/**
 * Pure mappers for Bókun REST API v1.
 */

import Decimal from 'decimal.js';
import type {
  ActivityBookRequest,
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityOffer,
} from '@otaip/core';
import type {
  BokunActivityAvailabilityDto,
  BokunBookingDetails,
  BokunModalityKey,
  BokunSearchResultItem,
  BokunSingleActivityBookingRequest,
} from './types.js';

export const BOKUN_SUPPLIER_ID = 'bokun';

export function encodeBokunModalityCode(key: BokunModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeBokunModalityCode(code: string): BokunModalityKey {
  try {
    const parsed = JSON.parse(
      Buffer.from(code, 'base64url').toString('utf8'),
    ) as Partial<BokunModalityKey>;
    return {
      ...(typeof parsed.startTimeId === 'number' ? { startTimeId: parsed.startTimeId } : {}),
      ...(typeof parsed.rateId === 'number' ? { rateId: parsed.rateId } : {}),
      ...(typeof parsed.adultPricingCategoryId === 'number'
        ? { adultPricingCategoryId: parsed.adultPricingCategoryId }
        : {}),
      ...(typeof parsed.childPricingCategoryId === 'number'
        ? { childPricingCategoryId: parsed.childPricingCategoryId }
        : {}),
    };
  } catch {
    return {};
  }
}

export function mapBokunSearchResults(
  items: readonly BokunSearchResultItem[],
  availByActivityId: ReadonlyMap<string, readonly BokunActivityAvailabilityDto[]>,
  currency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const item of items) {
    const avails = (availByActivityId.get(item.id) ?? []).filter(
      (a) => !a.soldOut && !a.unavailable,
    );
    const modalities = avails
      .filter((a) => (a.defaultPrice ?? item.price) !== undefined)
      .map((a) => ({
        code: encodeBokunModalityCode({
          ...(a.startTimeId !== undefined ? { startTimeId: a.startTimeId } : {}),
          ...(a.defaultRateId !== undefined ? { rateId: a.defaultRateId } : {}),
        }),
        name: a.startTime ?? item.title ?? item.id,
        price: {
          amount: new Decimal(a.defaultPrice ?? item.price ?? 0).toFixed(2),
          currency: currency.toUpperCase(),
        },
        maxPax: a.availabilityCount ?? 10,
        ...(a.startTime ? { schedule: [a.startTime] } : {}),
      }));

    if (modalities.length === 0 && item.price !== undefined) {
      modalities.push({
        code: encodeBokunModalityCode({}),
        name: item.title ?? item.id,
        price: {
          amount: new Decimal(item.price).toFixed(2),
          currency: currency.toUpperCase(),
        },
        maxPax: 10,
      });
    }
    if (modalities.length === 0) continue;

    // TODO: DOMAIN_QUESTION: [Activities] Confirm Bókun cancellation policy tier mapping (cancellationPolicies on activity detail) and pricing category ID selection rules.
    offers.push({
      activityCode: item.id,
      name: item.title ?? item.id,
      description: item.excerpt ?? item.summary ?? item.title ?? item.id,
      modalities,
      duration: '',
      location: {
        latitude: item.location?.latitude ?? 0,
        longitude: item.location?.longitude ?? 0,
      },
      images: item.keyPhoto?.originalUrl ? [item.keyPhoto.originalUrl] : [],
      cancellationPolicy: 'NOR',
    });
  }
  return offers;
}

export function buildBokunBookingRequest(
  request: ActivityBookRequest,
  key: BokunModalityKey,
  email: string,
): BokunSingleActivityBookingRequest {
  const activityId = Number(request.activityCode);
  if (!Number.isFinite(activityId)) {
    throw new Error(`Invalid Bokun numeric activityId: ${request.activityCode}`);
  }
  const pricingCategoryBookings = request.paxes.map((pax) => ({
    pricingCategoryId:
      pax.age < 18
        ? (key.childPricingCategoryId ?? key.adultPricingCategoryId ?? 1)
        : (key.adultPricingCategoryId ?? 1),
  }));
  return {
    activityRequest: {
      activityId,
      ...(key.rateId !== undefined ? { rateId: key.rateId } : {}),
      ...(key.startTimeId !== undefined ? { startTimeId: key.startTimeId } : {}),
      date: request.date,
      pricingCategoryBookings:
        pricingCategoryBookings.length > 0
          ? pricingCategoryBookings
          : [{ pricingCategoryId: key.adultPricingCategoryId ?? 1 }],
    },
    customer: {
      firstName: request.holder.name,
      lastName: request.holder.surname,
      email,
    },
    externalBookingReference: request.clientReference,
    paymentOption: 'ENTER_MANUALLY',
    sendCustomerNotification: false,
  };
}

export function mapBokunBookingStatus(status: string): ActivityBookingStatus {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
    case 'ARRIVED':
      return 'CONFIRMED';
    case 'CART':
    case 'REQUESTED':
    case 'RESERVED':
      return 'PRECONFIRMED';
    case 'CANCELLED':
    case 'ABORTED':
    case 'TIMEOUT':
      return 'CANCELLED';
    default:
      return status.toUpperCase();
  }
}

export function mapBokunBookingDetails(
  details: BokunBookingDetails,
  fallbackClientRef = '',
): ActivityBookResponse {
  return {
    bookingReference: details.confirmationCode,
    status: mapBokunBookingStatus(details.status),
    clientReference: details.externalBookingReference ?? fallbackClientRef,
  };
}

export function mapBokunCancelResponse(confirmationCode: string): ActivityCancelResponse {
  return {
    status: 'CANCELLED',
    cancellationReference: confirmationCode,
  };
}
