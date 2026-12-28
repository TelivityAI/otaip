/**
 * Pure mappers between Booking.com Demand API v3.3 and OTAIP LodgingAdapter types.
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
import type { BookingDemandConfig } from './config.js';
import type {
  BookingDemandAccommodation,
  BookingDemandOrderCreateRequest,
  BookingDemandOrderCreateResponse,
  BookingDemandOrderDetail,
  BookingDemandOrderPreviewResponse,
  BookingDemandPrice,
  BookingDemandSearchRequest,
} from './types.js';

export const BOOKING_DEMAND_SUPPLIER_ID = 'booking-demand';

export interface BookingDemandRateKeyParts {
  readonly accommodationId: number;
  readonly productId: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly adults: number;
  readonly orderToken?: string;
}

export function encodeBookingDemandRateKey(parts: BookingDemandRateKeyParts): string {
  const base = `bkd:${parts.accommodationId}:${encodeURIComponent(parts.productId)}:${parts.checkIn}:${parts.checkOut}:${parts.adults}`;
  return parts.orderToken ? `${base}:${encodeURIComponent(parts.orderToken)}` : base;
}

export function decodeBookingDemandRateKey(rateKey: string): BookingDemandRateKeyParts {
  const segs = rateKey.split(':');
  if ((segs.length !== 6 && segs.length !== 7) || segs[0] !== 'bkd') {
    throw new Error(
      'Invalid Booking.com Demand rateKey format (expected bkd:<accommodationId>:<productId>:<checkIn>:<checkOut>:<adults>[:<orderToken>])',
    );
  }
  const accommodationId = Number(segs[1]);
  const productId = decodeURIComponent(segs[2] ?? '');
  const checkIn = segs[3] ?? '';
  const checkOut = segs[4] ?? '';
  const adults = Number(segs[5]);
  const orderToken = segs[6] ? decodeURIComponent(segs[6]) : undefined;
  if (!Number.isInteger(accommodationId) || accommodationId <= 0 || !productId || !checkIn || !checkOut || !Number.isInteger(adults) || adults <= 0) {
    throw new Error('Invalid Booking.com Demand rateKey: malformed component');
  }
  return { accommodationId, productId, checkIn, checkOut, adults, orderToken };
}

export function buildSearchRequest(
  request: LodgingSearchRequest,
  config: BookingDemandConfig,
): BookingDemandSearchRequest {
  const numericDest = /^\d+$/.test(request.destination.trim())
    ? Number(request.destination.trim())
    : undefined;
  // TODO: DOMAIN_QUESTION: [Lodging] Confirm destination resolution for Booking.com Demand /accommodations/search (city ID vs coordinates vs accommodation ID list).
  return {
    booker: {
      country: config.bookerCountry,
      platform: config.platform ?? 'desktop',
    },
    checkin: request.checkIn,
    checkout: request.checkOut,
    guests: {
      number_of_adults: request.adults,
      number_of_rooms: request.rooms,
      ...(request.childrenAges?.length ? { children: [...request.childrenAges] } : {}),
    },
    currency: request.currency ?? config.defaultCurrency ?? 'EUR',
    ...(numericDest !== undefined ? { city: numericDest } : {}),
  };
}

function selectMoney(
  price: BookingDemandPrice | undefined,
  bookerCurrency: string | null | undefined,
  accommodationCurrency: string | null | undefined,
  fallbackCurrency: string,
): MoneyAmount | undefined {
  // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Booking.com Demand should surface price.total vs price.display (tax/charge breakdown treatment).
  const preferred = price?.total ?? price?.display ?? price?.base;
  if (!preferred) return undefined;
  if (typeof preferred.booker_currency === 'number') {
    return {
      amount: new Decimal(preferred.booker_currency).toFixed(2),
      currency: bookerCurrency || fallbackCurrency,
    };
  }
  if (typeof preferred.accommodation_currency === 'number') {
    return {
      amount: new Decimal(preferred.accommodation_currency).toFixed(2),
      currency: accommodationCurrency || fallbackCurrency,
    };
  }
  return undefined;
}

export function mapAccommodation(
  acc: BookingDemandAccommodation,
  request: LodgingSearchRequest,
  fallbackCurrency: string,
): LodgingPropertyOffer | null {
  const rates: LodgingRateSummary[] = [];
  for (const product of acc.products ?? []) {
    const totalPrice = selectMoney(
      product.price ?? acc.price,
      acc.currency?.booker,
      acc.currency?.accommodation,
      fallbackCurrency,
    );
    if (!totalPrice) continue;
    const cancelType = product.policies?.cancellation?.type?.toLowerCase();
    rates.push({
      rateKey: encodeBookingDemandRateKey({
        accommodationId: acc.id,
        productId: product.id,
        checkIn: request.checkIn,
        checkOut: request.checkOut,
        adults: product.number_of_adults ?? request.adults,
      }),
      roomCode: product.room,
      totalPrice,
      ...(cancelType === 'free_cancellation'
        ? { refundable: true }
        : cancelType === 'non_refundable'
          ? { refundable: false }
          : {}),
      ...(product.policies?.meal_plan?.plan
        ? { mealPlan: product.policies.meal_plan.plan }
        : {}),
    });
  }
  if (rates.length === 0) return null;
  return {
    propertyId: String(acc.id),
    supplierId: BOOKING_DEMAND_SUPPLIER_ID,
    propertyName: String(acc.id),
    rates,
  };
}

export function mapOrderPreview(
  parts: BookingDemandRateKeyParts,
  preview: BookingDemandOrderPreviewResponse,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const totalPrice = selectMoney(
    preview.accommodation?.price,
    preview.accommodation?.currency?.booker,
    preview.accommodation?.currency?.accommodation,
    fallbackCurrency,
  ) ?? { amount: '0.00', currency: fallbackCurrency };
  return {
    rateKey: encodeBookingDemandRateKey({ ...parts, orderToken: preview.order_token }),
    available: Boolean(preview.order_token),
    priceChanged: false,
    totalPrice,
  };
}

export function buildOrderCreateRequest(
  orderToken: string,
  request: LodgingBookRequest,
): BookingDemandOrderCreateRequest {
  return {
    order_token: orderToken,
    booker: {
      name: {
        first: request.holder.firstName,
        last: request.holder.lastName,
      },
      email: request.holder.email ?? '',
      ...(request.holder.phone ? { telephone: request.holder.phone } : {}),
    },
    accommodation: {
      label: request.clientReference,
    },
  };
}

export function mapOrderCreateResponse(
  response: BookingDemandOrderCreateResponse,
  clientReference: string,
): LodgingBookResult {
  return {
    bookingReference: response.order,
    supplierId: BOOKING_DEMAND_SUPPLIER_ID,
    status: 'confirmed',
    clientReference,
    crsConfirmation: response.accommodation?.reservation,
  };
}

function mapStatus(raw: string | undefined): LodgingBookingStatus {
  switch (raw?.toLowerCase()) {
    case 'confirmed':
    case 'ok':
    case 'booked':
      return 'confirmed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'pending':
      return 'pending';
    default:
      return 'pending';
  }
}

export function mapOrderDetail(
  detail: BookingDemandOrderDetail,
  fallbackOrderId: string,
  fallbackCurrency: string,
): LodgingBookResult {
  const totalPrice = selectMoney(
    detail.price,
    detail.currency?.booker,
    detail.currency?.accommodation,
    fallbackCurrency,
  );
  return {
    bookingReference: detail.order ?? fallbackOrderId,
    supplierId: BOOKING_DEMAND_SUPPLIER_ID,
    status: mapStatus(detail.status),
    clientReference: '',
    ...(totalPrice ? { totalPrice } : {}),
    crsConfirmation: detail.reservation,
  };
}
