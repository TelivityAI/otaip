/**
 * Pure mappers for GetYourGuide Partner API v1.0.0.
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
  GygBookingCreateRequest,
  GygBookingDeleteResponse,
  GygBookingRecord,
  GygModalityKey,
  GygTour,
} from './types.js';

export const GYG_SUPPLIER_ID = 'getyourguide';

export function encodeGygModalityCode(key: GygModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeGygModalityCode(code: string): GygModalityKey {
  try {
    const parsed = JSON.parse(Buffer.from(code, 'base64url').toString('utf8')) as Partial<GygModalityKey>;
    if (typeof parsed.optionId !== 'number' || !Number.isFinite(parsed.optionId)) {
      throw new Error('missing numeric optionId');
    }
    if (typeof parsed.price !== 'string' || !parsed.price.trim()) {
      throw new Error('missing price');
    }
    return {
      optionId: parsed.optionId,
      price: parsed.price,
      ...(typeof parsed.adultCategoryId === 'number'
        ? { adultCategoryId: parsed.adultCategoryId }
        : {}),
      ...(typeof parsed.childCategoryId === 'number'
        ? { childCategoryId: parsed.childCategoryId }
        : {}),
      ...(typeof parsed.datetime === 'string' && parsed.datetime
        ? { datetime: parsed.datetime }
        : {}),
    };
  } catch (err) {
    throw new Error(
      `Invalid GetYourGuide modalityCode: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export function mapGygToursToOffers(
  tours: readonly GygTour[],
  currency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const tour of tours) {
    const rawAmount = tour.price?.values?.special?.amount ?? tour.price?.values?.amount;
    if (rawAmount === undefined) continue;
    const priceStr = new Decimal(rawAmount).toFixed(2);
    const dur = tour.durations?.[0];
    const duration =
      dur?.duration !== undefined
        ? `PT${dur.duration}${dur.unit?.toUpperCase().startsWith('H') ? 'H' : 'M'}`
        : '';
    const isFreeCancel = (tour.cancellation_policy ?? '').toLowerCase().includes('free');

    // TODO: DOMAIN_QUESTION: [Activities] Confirm GetYourGuide cancellation_policy mapping to NOR/NRF and category_id resolution across tour options.
    offers.push({
      activityCode: String(tour.tour_id),
      name: tour.title ?? String(tour.tour_id),
      description: tour.description ?? tour.abstract ?? tour.title ?? String(tour.tour_id),
      modalities: [
        {
          code: encodeGygModalityCode({
            optionId: tour.tour_id,
            price: priceStr,
          }),
          name: tour.title ?? String(tour.tour_id),
          price: { amount: priceStr, currency: currency.toUpperCase() },
          maxPax: 10,
        },
      ],
      duration,
      location: {
        latitude: tour.coordinates?.lat ?? 0,
        longitude: tour.coordinates?.long ?? 0,
      },
      images: (tour.pictures ?? []).map((p) => p.url).filter((u): u is string => Boolean(u)),
      cancellationPolicy: isFreeCancel ? 'NOR' : 'NRF',
    });
  }
  return offers;
}

export function buildGygBookingCreateRequest(
  request: ActivityBookRequest,
  key: GygModalityKey,
  language: string,
  currency: string,
): GygBookingCreateRequest {
  const adults = request.paxes.filter((p) => p.age >= 18).length;
  const children = request.paxes.filter((p) => p.age < 18).length;
  const categories: Array<{ category_id: number; number_of_participants: number }> = [];
  if (adults > 0) {
    categories.push({
      category_id: key.adultCategoryId ?? 1,
      number_of_participants: adults,
    });
  }
  if (children > 0) {
    categories.push({
      category_id: key.childCategoryId ?? 2,
      number_of_participants: children,
    });
  }
  if (categories.length === 0) {
    categories.push({ category_id: key.adultCategoryId ?? 1, number_of_participants: 1 });
  }

  return {
    base_data: {
      cnt_language: language,
      currency,
    },
    data: {
      booking: {
        bookable: {
          external_reference_id: request.clientReference,
          option_id: key.optionId,
          datetime: key.datetime ?? `${request.date}T10:00:00`,
          price: new Decimal(key.price).toNumber(),
          categories,
        },
      },
    },
  };
}

export function mapGygBookingStatus(status?: string): ActivityBookingStatus {
  switch ((status ?? '').toLowerCase()) {
    case 'confirmed':
    case 'active':
      return 'CONFIRMED';
    case 'temp':
    case 'pending':
    case 'open':
      return 'PRECONFIRMED';
    case 'cancelled':
    case 'canceled':
    case 'deleted':
      return 'CANCELLED';
    default:
      return (status ?? 'UNKNOWN').toUpperCase();
  }
}

export function mapGygBookingRecord(
  booking: GygBookingRecord,
  fallbackClientRef = '',
): ActivityBookResponse {
  return {
    bookingReference: booking.booking_hash,
    status: mapGygBookingStatus(booking.booking_status),
    clientReference: booking.bookable?.external_reference_id ?? fallbackClientRef,
    ...(booking.ticket?.ticket_url ? { voucherUrl: booking.ticket.ticket_url } : {}),
  };
}

export function mapGygDeleteResponse(res: GygBookingDeleteResponse): ActivityCancelResponse {
  const b = res.bookings;
  const mappedStatus = mapGygBookingStatus(b.booking_status);
  return {
    status: mappedStatus === 'CANCELLED' ? 'CANCELLED' : mappedStatus,
    cancellationReference: b.booking_hash,
  };
}
