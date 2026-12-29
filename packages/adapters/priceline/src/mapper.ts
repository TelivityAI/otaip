/**
 * Pure mappers between Priceline Partner Network Hotel Express Path and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  PricelineHotelAvailabilityEnvelope,
  PricelineHotelBookEnvelope,
  PricelineHotelContractEnvelope,
  PricelineHotelLookUpEnvelope,
  PricelinePriceDetails,
} from './types.js';

export const PRICELINE_SUPPLIER_ID = 'priceline';

function resolvePrice(
  price: PricelinePriceDetails | undefined,
  fallbackCurrency: string,
): { amount: string; currency: string } | undefined {
  const total =
    price?.display_all_in_total ?? price?.display_total ?? price?.baseline_total ?? price?.display_price;
  if (total === undefined || total === null) return undefined;
  const currency = price?.display_currency ?? price?.baseline_currency ?? fallbackCurrency;
  return {
    amount: new Decimal(String(total)).toFixed(2),
    currency,
  };
}

function mapRefundable(refundType: string | undefined): boolean | undefined {
  if (!refundType) return undefined;
  const upper = refundType.toUpperCase();
  if (upper.includes('NON')) return false;
  if (upper.includes('FULL') || upper.includes('FREE') || upper.includes('REFUND')) return true;
  return undefined;
}

export function applyDestinationQuery(params: URLSearchParams, destination: string): void {
  const trimmed = destination.trim();
  const coords = trimmed.split(',').map((s) => s.trim());
  if (coords.length === 2) {
    const lat = Number(coords[0]);
    const lng = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      params.set('latitude', String(lat));
      params.set('longitude', String(lng));
      return;
    }
  }
  if (/^[A-Za-z]{3}$/.test(trimmed)) {
    params.set('airport_code', trimmed.toUpperCase());
    return;
  }
  if (/^\d+(?:,\d+)*$/.test(trimmed)) {
    params.set(trimmed.includes(',') ? 'hotel_ids' : 'city_id', trimmed);
    return;
  }
  params.set('city_id', trimmed);
}

export function mapPricelineAvailability(
  envelope: PricelineHotelAvailabilityEnvelope,
  fallbackCurrency: string,
): LodgingPropertyOffer[] {
  const hotels = envelope['getHotelExpress.Availability']?.results?.hotel_data ?? [];
  const offers: LodgingPropertyOffer[] = [];

  for (const hotel of hotels) {
    const rates: LodgingRateSummary[] = [];
    for (const room of hotel.room_data ?? []) {
      for (const rate of room.rate_data ?? []) {
        if (!rate.ppn_bundle) continue;
        const price = resolvePrice(rate.price_details, fallbackCurrency);
        if (!price) continue;
        const refundable = mapRefundable(rate.refund_type);
        // TODO: DOMAIN_QUESTION: [Lodging] Confirm Priceline PPS baseline vs display_all_in_total pricing semantics and tax/resort-fee inclusion for agency billing.
        rates.push({
          rateKey: rate.ppn_bundle,
          roomCode: room.id ?? rate.rate_plan_code,
          roomName: room.title,
          totalPrice: price,
          ...(refundable !== undefined ? { refundable } : {}),
        });
      }
    }
    if (rates.length === 0) continue;
    offers.push({
      propertyId: hotel.id,
      supplierId: PRICELINE_SUPPLIER_ID,
      propertyName: hotel.name,
      ...(hotel.geo?.latitude !== undefined && hotel.geo?.longitude !== undefined
        ? { coordinates: { latitude: hotel.geo.latitude, longitude: hotel.geo.longitude } }
        : {}),
      rates,
    });
  }

  return offers;
}

export function mapPricelineContract(
  envelope: PricelineHotelContractEnvelope,
  fallbackRateKey: string,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const rate = envelope['getHotelExpress.Contract']?.results?.hotel_data?.[0]?.room_data?.[0]?.rate_data?.[0];
  const price = resolvePrice(rate?.price_details, fallbackCurrency);
  if (!rate || !price) {
    return {
      rateKey: fallbackRateKey,
      available: false,
      priceChanged: false,
      totalPrice: { amount: '0.00', currency: fallbackCurrency },
    };
  }
  const refundable = mapRefundable(rate.refund_type);
  return {
    rateKey: rate.ppn_bundle ?? fallbackRateKey,
    available: rate.available_rooms === undefined || rate.available_rooms > 0,
    priceChanged: false,
    totalPrice: price,
    ...(refundable !== undefined ? { refundable } : {}),
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
    case 'success':
      return 'confirmed';
    case 'pending':
      return 'pending';
    case 'cancelled':
    case 'canceled':
    case 'void':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapPricelineBookResult(
  envelope: PricelineHotelBookEnvelope,
  clientReference: string,
): LodgingBookResult {
  const itin = envelope['getHotelExpress.Book']?.results?.book_data?.itinerary;
  const bookingId = itin?.id ?? itin?.confirmation_number ?? '';
  return {
    bookingReference: bookingId,
    supplierId: PRICELINE_SUPPLIER_ID,
    status: mapStatus(itin?.status),
    clientReference,
    ...(itin?.confirmation_number ? { pmsConfirmation: itin.confirmation_number } : {}),
  };
}

export function mapPricelineLookUpResult(
  envelope: PricelineHotelLookUpEnvelope,
  fallbackCurrency: string,
): LodgingBookResult {
  const res = envelope['getHotelExpress.LookUp']?.results?.result;
  const itin = res?.itinerary;
  const price = resolvePrice(res?.price_details, fallbackCurrency);
  return {
    bookingReference: itin?.id ?? '',
    supplierId: PRICELINE_SUPPLIER_ID,
    status: mapStatus(itin?.status),
    clientReference: itin?.partner_tripid ?? '',
    ...(price ? { totalPrice: price } : {}),
  };
}
